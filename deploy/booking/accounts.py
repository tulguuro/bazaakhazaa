"""Accounts by e-mail and payment by QPay QR, for deploy/booking/server.py (standard library only).

Sign-up: the reader gives surname, name, birth date and e-mail; a six-digit code goes to
that address; the code typed back on the site gives a session token (no passwords are kept).
Sign-in later is the same: e-mail, then the code.

Payment: a signed-in reader asks for a tier for one birth date; the server asks QPay for an
invoice and passes its QR on; the site polls, and the server asks QPay whether it is paid
(the callback only makes that question come sooner). A paid tier opens for that birth date
on any device the reader signs in on.

Settings from the environment (kept out of git, on the server in /etc/bazaakhazaa-booking.env):
  MAIL_USER, MAIL_PASS   the Private Email mailbox that sends the codes
  MAIL_HOST, MAIL_PORT   default mail.privateemail.com, 465 (SSL)
  MAIL_FROM_NAME         the sender's name in the From line
  MAIL_MODE=print        for testing on one's own computer: print the code instead of sending
  QPAY_BASE              https://merchant.qpay.mn (sandbox: https://merchant-sandbox.qpay.mn)
  QPAY_USER, QPAY_PASS   the merchant login QPay issues
  QPAY_INVOICE_CODE      the invoice code QPay issues
  QPAY_MOCK=1            for testing on one's own computer: a pretend QR that is paid after 8 s
  SITE_URL               https://mergen-ard.com, for the callback address
"""
import base64, hashlib, hmac, json, os, re, secrets, smtplib, ssl, threading, time, urllib.error, urllib.request
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr

MAIL_USER = os.environ.get('MAIL_USER', '')
MAIL_PASS = os.environ.get('MAIL_PASS', '')
MAIL_HOST = os.environ.get('MAIL_HOST', 'mail.privateemail.com')
MAIL_PORT = int(os.environ.get('MAIL_PORT', '465'))
MAIL_FROM_NAME = os.environ.get('MAIL_FROM_NAME', 'Мэргэн ард')
MAIL_MODE = os.environ.get('MAIL_MODE', '')
QPAY_BASE = os.environ.get('QPAY_BASE', 'https://merchant.qpay.mn').rstrip('/')
QPAY_USER = os.environ.get('QPAY_USER', '')
QPAY_PASS = os.environ.get('QPAY_PASS', '')
QPAY_INVOICE_CODE = os.environ.get('QPAY_INVOICE_CODE', '')
QPAY_MOCK = os.environ.get('QPAY_MOCK', '') == '1'
SITE_URL = os.environ.get('SITE_URL', 'https://mergen-ard.com').rstrip('/')
# what each tier costs, in tögrög; the site shows the same price (PRICE in app.js)
PRICES = {1: 49999}
CODE_MINUTES = 15
SESSION_DAYS = 180
EMAIL = re.compile(r'[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s.]{2,24}')
SENT = {}  # e-mail or ip -> recent code times, a guard against sending floods
LOCK = threading.Lock()


def mail_ready():
    return MAIL_MODE == 'print' or bool(MAIL_USER and MAIL_PASS)


def qpay_ready():
    return QPAY_MOCK or bool(QPAY_USER and QPAY_PASS and QPAY_INVOICE_CODE)


def now():
    return datetime.now(timezone.utc)


def stamp(t=None):
    return (t or now()).isoformat(timespec='seconds')


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def setup(con):
    con.executescript('''
        CREATE TABLE IF NOT EXISTS accounts (
            email TEXT PRIMARY KEY, surname TEXT, name TEXT, birth TEXT, created TEXT, verified TEXT);
        CREATE TABLE IF NOT EXISTS codes (
            email TEXT PRIMARY KEY, hash TEXT, expires TEXT, tries INTEGER);
        CREATE TABLE IF NOT EXISTS sessions (
            hash TEXT PRIMARY KEY, email TEXT, created TEXT);
        CREATE TABLE IF NOT EXISTS purchases (
            id TEXT PRIMARY KEY, email TEXT, birth TEXT, gender TEXT, tier INTEGER, amount INTEGER,
            invoice TEXT, status TEXT, created TEXT, paid TEXT);''')


def clean(value, size):
    return re.sub(r'[\x00-\x1f\x7f<>]', ' ', str(value or '')).strip()[:size]


def birth_of(text):
    try:
        day = date.fromisoformat(str(text))
    except ValueError:
        return None
    return day if date(1900, 1, 1) <= day <= date.today() else None


def flood(key, most, seconds):
    with LOCK:
        recent = [t for t in SENT.get(key, []) if t > time.time() - seconds]
        if len(recent) >= most:
            return True
        SENT[key] = recent + [time.time()]
    return False


# ── mail
def send_code(email, name, code):
    text = (f'Сайн байна уу{", " + name if name else ""}.\n\n'
            f'Таны баталгаажуулах код: {code}\n\n'
            f'Код {CODE_MINUTES} минутын дараа хүчингүй болно. Та энэ кодыг хүсээгүй бол энэ захидлыг устгаарай.\n\n'
            f'{SITE_URL.split("//")[-1]}\n')
    if MAIL_MODE == 'print':
        print(f'[mail] {email}: {code}', flush=True)
        return True
    msg = EmailMessage()
    msg['Subject'] = f'Таны код: {code}'
    msg['From'] = formataddr((MAIL_FROM_NAME, MAIL_USER))
    msg['To'] = email
    msg.set_content(text)
    try:
        with smtplib.SMTP_SSL(MAIL_HOST, MAIL_PORT, context=ssl.create_default_context(), timeout=20) as smtp:
            smtp.login(MAIL_USER, MAIL_PASS)
            smtp.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException):
        return False


# ── QPay (Merchant API v2): one token kept in memory, renewed before it runs out
TOKEN = {'value': '', 'until': 0.0}


def qpay(method, path, body=None, retry=True):
    if not TOKEN['value'] or TOKEN['until'] < time.time() + 60:
        basic = base64.b64encode(f'{QPAY_USER}:{QPAY_PASS}'.encode()).decode()
        got = call('POST', '/v2/auth/token', None, f'Basic {basic}')
        expires = float(got.get('expires_in') or 0)
        # some write expires_in as seconds left, QPay's own page as a Unix time
        TOKEN.update(value=got['access_token'], until=expires if expires > 1e9 else time.time() + (expires or 600))
    try:
        return call(method, path, body, f'Bearer {TOKEN["value"]}')
    except PermissionError:
        TOKEN['value'] = ''
        if retry:
            return qpay(method, path, body, retry=False)
        raise


def call(method, path, body, auth):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(QPAY_BASE + path, data=data, method=method,
                                 headers={'Authorization': auth, 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
    except urllib.error.HTTPError as e:
        if e.code in (401, 403):
            raise PermissionError(e.code) from e
        raise
    return json.loads(raw or b'{}')


def make_invoice(pid, amount, email, tier):
    if QPAY_MOCK:
        return {'invoice_id': f'mock-{pid}', 'qr_text': f'MOCK {pid}', 'qr_image': '', 'qPay_shortUrl': '', 'urls': []}
    return qpay('POST', '/v2/invoice', {
        'invoice_code': QPAY_INVOICE_CODE, 'sender_invoice_no': pid, 'invoice_receiver_code': email,
        'invoice_description': f'Хувь тавилангийн матриц: тайлал {tier}', 'amount': amount,
        'callback_url': f'{SITE_URL}/api/qpay/callback/{pid}'})


def is_paid(row):
    if QPAY_MOCK:
        return datetime.fromisoformat(row['created']) < now() - timedelta(seconds=8)
    got = qpay('POST', '/v2/payment/check', {'object_type': 'INVOICE', 'object_id': row['invoice'],
                                             'offset': {'page_number': 1, 'page_limit': 100}})
    paid = sum(float(r.get('payment_amount') or 0) for r in got.get('rows', []) if r.get('payment_status') == 'PAID')
    return paid >= row['amount']


# ── the requests; each returns (status, data) or None when the path is not ours
def account_of(con, headers):
    token = (headers.get('Authorization') or '').removeprefix('Bearer ').strip()
    if not re.fullmatch(r'[A-Za-z0-9_-]{30,60}', token):
        return None
    row = con.execute('SELECT email, created FROM sessions WHERE hash=?', (digest(token),)).fetchone()
    if not row or datetime.fromisoformat(row['created']) < now() - timedelta(days=SESSION_DAYS):
        return None
    return con.execute('SELECT * FROM accounts WHERE email=?', (row['email'],)).fetchone()


def me(con, acct):
    rows = con.execute("SELECT birth, gender, tier FROM purchases WHERE email=? AND status='paid'", (acct['email'],)).fetchall()
    return {'email': acct['email'], 'surname': acct['surname'], 'name': acct['name'], 'birth': acct['birth'],
            'paid': [dict(r) for r in rows]}


def get(con, path, headers):
    if path == '/api/config':
        return 200, {'signup': mail_ready(), 'qpay': qpay_ready(), 'prices': PRICES}
    if path == '/api/me':
        acct = account_of(con, headers)
        return (200, me(con, acct)) if acct else (401, {'error': 'session'})
    m = re.fullmatch(r'/api/pay/([A-Z0-9]{12})', path)
    if m:
        acct = account_of(con, headers)
        if not acct:
            return 401, {'error': 'session'}
        row = con.execute('SELECT * FROM purchases WHERE id=? AND email=?', (m[1], acct['email'])).fetchone()
        if not row:
            return 404, {'error': 'not found'}
        return 200, {'status': settle(con, row)}
    return None


def settle(con, row):
    if row['status'] != 'paid':
        try:
            if is_paid(row):
                con.execute("UPDATE purchases SET status='paid', paid=? WHERE id=?", (stamp(), row['id']))
                con.commit()
                return 'paid'
        except (OSError, ValueError, KeyError, PermissionError):
            return 'unknown'
    return row['status']


def post(con, path, data, headers, ip):
    if path == '/api/code':
        if not mail_ready():
            return 503, {'error': 'mail'}
        email = clean(data.get('email'), 254).lower()
        if not EMAIL.fullmatch(email):
            return 400, {'error': 'email'}
        acct = con.execute('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
        if not acct or not acct['verified']:
            surname, name, birth = clean(data.get('surname'), 60), clean(data.get('name'), 60), birth_of(data.get('birth'))
            if not name or not surname or not birth:
                return 400, {'error': 'new', 'new': True}
            con.execute('INSERT OR REPLACE INTO accounts VALUES (?,?,?,?,?,?)',
                        (email, surname, name, birth.isoformat(), stamp(), ''))
            acct = con.execute('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
        if flood(email, 5, 3600) or flood(ip, 20, 3600):
            return 429, {'error': 'too many'}
        code = f'{secrets.randbelow(10 ** 6):06d}'
        con.execute('INSERT OR REPLACE INTO codes VALUES (?,?,?,?)',
                    (email, digest(email + code), stamp(now() + timedelta(minutes=CODE_MINUTES)), 0))
        con.commit()
        if not send_code(email, acct['name'], code):
            return 502, {'error': 'send'}
        return 200, {'sent': True}
    if path == '/api/verify':
        email = clean(data.get('email'), 254).lower()
        code = clean(data.get('code'), 6)
        row = con.execute('SELECT * FROM codes WHERE email=?', (email,)).fetchone()
        if not row or row['tries'] >= 5 or datetime.fromisoformat(row['expires']) < now():
            return 400, {'error': 'expired'}
        if not hmac.compare_digest(row['hash'], digest(email + code)):
            con.execute('UPDATE codes SET tries=tries+1 WHERE email=?', (email,))
            con.commit()
            time.sleep(1)
            return 400, {'error': 'code'}
        con.execute('DELETE FROM codes WHERE email=?', (email,))
        con.execute("UPDATE accounts SET verified=? WHERE email=? AND verified=''", (stamp(), email))
        token = secrets.token_urlsafe(32)
        con.execute('INSERT INTO sessions VALUES (?,?,?)', (digest(token), email, stamp()))
        con.commit()
        acct = con.execute('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
        return 200, {'token': token, 'me': me(con, acct)}
    if path == '/api/logout':
        token = (headers.get('Authorization') or '').removeprefix('Bearer ').strip()
        con.execute('DELETE FROM sessions WHERE hash=?', (digest(token),))
        con.commit()
        return 200, {}
    if path == '/api/pay':
        if not qpay_ready():
            return 503, {'error': 'qpay'}
        acct = account_of(con, headers)
        if not acct:
            return 401, {'error': 'session'}
        tier, birth = data.get('tier'), birth_of(data.get('birth'))
        if tier not in PRICES or not birth or data.get('gender') not in ('male', 'female'):
            return 400, {'error': 'fields'}
        if flood(f'pay {acct["email"]}', 10, 3600):
            return 429, {'error': 'too many'}
        pid = ''.join(secrets.choice('ABCDEFGHJKMNPQRSTUVWXYZ23456789') for _ in range(12))
        try:
            inv = make_invoice(pid, PRICES[tier], acct['email'], tier)
        except (OSError, ValueError, KeyError, PermissionError):
            return 502, {'error': 'qpay'}
        con.execute('INSERT INTO purchases VALUES (?,?,?,?,?,?,?,?,?,?)', (
            pid, acct['email'], birth.isoformat(), data['gender'], tier, PRICES[tier],
            inv.get('invoice_id', ''), 'new', stamp(), ''))
        con.commit()
        # bank links are passed on exactly as QPay gives them
        urls = [{'name': clean(u.get('name') or u.get('description'), 60), 'logo': u.get('logo', ''), 'link': u.get('link', '')}
                for u in inv.get('urls') or [] if str(u.get('link', '')).split(':')[0].isalnum()]
        return 201, {'id': pid, 'amount': PRICES[tier], 'qr_image': inv.get('qr_image', ''),
                     'qr_text': inv.get('qr_text', ''), 'short_url': inv.get('qPay_shortUrl', ''), 'urls': urls}
    m = re.fullmatch(r'/api/qpay/callback/([A-Z0-9]{12})', path)
    if m:
        row = con.execute('SELECT * FROM purchases WHERE id=?', (m[1],)).fetchone()
        if row:
            settle(con, row)
        return 200, {}
    return None
