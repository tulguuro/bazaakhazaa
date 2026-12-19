"""Accounts by e-mail and payment by QPay through Wire (wire.mn), for deploy/booking/server.py (standard library only).

Sign-up: the reader gives surname, name, birth date, e-mail and a password; a six-digit code
goes to that address and, typed back on the site, confirms the address and gives a session
token. Later the reader signs in with e-mail and password (owner, 2026-12-19). A forgotten
password: a code goes to the address, and the code with a new password signs the reader in.
Passwords are kept only as PBKDF2-SHA256 hashes.

Payment (docs.wire.mn): a signed-in reader asks for a tier for one birth date; the server
makes a Wire PaymentIntent and a hosted checkout session, whose page (pay.wire.mn) shows
QPay's QR and the bank apps; the site polls, and the server asks Wire whether the intent
has succeeded (Wire's signed webhook only makes that question come sooner). A paid tier
opens for that birth date on any device the reader signs in on.

Settings from the environment (kept out of git, on the server in /etc/bazaakhazaa-booking.env):
  MAIL_USER, MAIL_PASS   the Private Email mailbox that sends the codes
  MAIL_HOST, MAIL_PORT   default mail.privateemail.com, 465 (SSL)
  MAIL_FROM_NAME         the sender's name in the From line
  MAIL_MODE=print        for testing on one's own computer: print the code instead of sending
  WIRE_KEY               the project's secret key (sk_live_...); Wire has no test keys
  WIRE_WEBHOOK_SECRET    whsec_... from the project's webhook (optional; polling works without)
  WIRE_BASE              default https://api.wire.mn/v1
  WIRE_MOCK=1            for testing on one's own computer: a pretend payment, paid after 8 s
  SITE_URL               https://mergen-ard.com, where Wire's page sends the reader back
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
WIRE_KEY = os.environ.get('WIRE_KEY', '')
WIRE_WEBHOOK_SECRET = os.environ.get('WIRE_WEBHOOK_SECRET', '')
WIRE_BASE = os.environ.get('WIRE_BASE', 'https://api.wire.mn/v1').rstrip('/')
WIRE_MOCK = os.environ.get('WIRE_MOCK', '') == '1'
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


def pay_ready():
    return WIRE_MOCK or WIRE_KEY.startswith('sk_live_')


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
    have = [r[1] for r in con.execute('PRAGMA table_info(accounts)')]
    for column in ('pass', 'gender'):
        if column not in have:
            con.execute(f"ALTER TABLE accounts ADD COLUMN {column} TEXT DEFAULT ''")
    con.commit()


ROUNDS = 200_000


def hash_pass(password):
    salt = secrets.token_bytes(16)
    return f'pbkdf2${ROUNDS}${salt.hex()}${hashlib.pbkdf2_hmac("sha256", password.encode(), salt, ROUNDS).hex()}'


def pass_ok(stored, password):
    try:
        _, rounds, salt, want = (stored or '').split('$')
        got = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), int(rounds)).hex()
    except ValueError:
        return False
    return hmac.compare_digest(got, want)


def pass_of(data):
    """The password as sent, or None when it is too short or too long."""
    password = str(data.get('password') or '')
    return password if 8 <= len(password) <= 200 else None


def session(con, email):
    token = secrets.token_urlsafe(32)
    con.execute('INSERT INTO sessions VALUES (?,?,?)', (digest(token), email, stamp()))
    con.commit()
    acct = con.execute('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
    return 200, {'token': token, 'me': me(con, acct)}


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


# ── Wire (https://docs.wire.mn): amounts are whole tögrög; every POST carries an Idempotency-Key
def wire(method, path, body=None, key=None):
    headers = {'Authorization': f'Bearer {WIRE_KEY}', 'Content-Type': 'application/json'}
    if key:
        headers['Idempotency-Key'] = key
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(WIRE_BASE + path, data=data, method=method, headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read() or b'{}')


def make_payment(pid, amount, tier):
    if WIRE_MOCK:
        return {'intent': f'pi_mock_{pid}', 'url': f'{SITE_URL}/#mock-pay-{pid}'}
    intent = wire('POST', '/payment_intents', {
        'amount': amount, 'currency': 'MNT', 'description': f'Хувь тавилангийн матриц: тайлал {tier} ({pid})',
        'metadata': {'purchase': pid}, 'expires_at': int(time.time()) + 3600}, key=f'pi-{pid}')
    # Wire's own page shows the QR and the bank apps; the reader comes back to the site
    session = wire('POST', '/checkout/sessions', {'payment_intent': intent['id'], 'success_url': f'{SITE_URL}/',
                                                  'cancel_url': f'{SITE_URL}/'}, key=f'cs-{pid}')
    return {'intent': intent['id'], 'url': session['url']}


def is_paid(row):
    if WIRE_MOCK:
        return datetime.fromisoformat(row['created']) < now() - timedelta(seconds=8)
    intent = wire('GET', f'/payment_intents/{row["invoice"]}')
    return intent.get('status') == 'succeeded' and int(intent.get('amount') or 0) >= row['amount']


def webhook(con, raw, headers):
    """Wire's event: WirePayment-Signature t=<unix>,v1=hex(HMAC_SHA256(secret, t + '.' + body))."""
    if not WIRE_WEBHOOK_SECRET:
        return 503, {'error': 'webhook'}
    parts = dict(p.split('=', 1) for p in (headers.get('WirePayment-Signature') or '').split(',') if '=' in p)
    try:
        sent = int(parts.get('t', '0'))
    except ValueError:
        sent = 0
    good = hmac.new(WIRE_WEBHOOK_SECRET.encode(), f'{sent}.'.encode() + raw, hashlib.sha256).hexdigest()
    if abs(time.time() - sent) > 300 or not hmac.compare_digest(good, parts.get('v1', '')):
        return 400, {'error': 'signature'}
    try:
        event = json.loads(raw)
    except ValueError:
        return 400, {'error': 'body'}
    intent = str((event.get('data') or {}).get('id', ''))
    row = con.execute('SELECT * FROM purchases WHERE invoice=?', (intent,)).fetchone()
    if row:
        settle(con, row)
    return 200, {}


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
            'gender': acct['gender'] or '', 'paid': [dict(r) for r in rows]}


def get(con, path, headers):
    if path == '/api/config':
        return 200, {'signup': mail_ready(), 'qpay': pay_ready(), 'prices': PRICES}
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
        except (OSError, ValueError, KeyError):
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
        # one account to an address: a second sign-up with it is sent to sign in (owner, 2026-12-19)
        if data.get('signup') and acct and acct['verified']:
            return 409, {'error': 'taken', 'taken': True}
        if not acct or not acct['verified']:
            surname, name, birth = clean(data.get('surname'), 60), clean(data.get('name'), 60), birth_of(data.get('birth'))
            gender = data.get('gender')
            if not name or not surname or not birth or gender not in ('male', 'female'):
                return 400, {'error': 'new', 'new': True}
            password = pass_of(data)
            if not password:
                return 400, {'error': 'password'}
            con.execute('INSERT OR REPLACE INTO accounts (email, surname, name, birth, created, verified, pass, gender) VALUES (?,?,?,?,?,?,?,?)',
                        (email, surname, name, birth.isoformat(), stamp(), '', hash_pass(password), gender))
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
        # a new password comes with the code when the reader has forgotten the old one
        password = pass_of(data) if data.get('password') else ''
        if password is None:
            return 400, {'error': 'password'}
        if not hmac.compare_digest(row['hash'], digest(email + code)):
            con.execute('UPDATE codes SET tries=tries+1 WHERE email=?', (email,))
            con.commit()
            time.sleep(1)
            return 400, {'error': 'code'}
        con.execute('DELETE FROM codes WHERE email=?', (email,))
        con.execute("UPDATE accounts SET verified=? WHERE email=? AND verified=''", (stamp(), email))
        if password:
            con.execute('UPDATE accounts SET pass=? WHERE email=?', (hash_pass(password), email))
            # a changed password signs out every other device
            con.execute('DELETE FROM sessions WHERE email=?', (email,))
        return session(con, email)
    if path == '/api/login':
        email = clean(data.get('email'), 254).lower()
        password = str(data.get('password') or '')[:200]
        if flood(f'login {email}', 10, 900) or flood(f'login {ip}', 40, 900):
            return 429, {'error': 'too many'}
        acct = con.execute('SELECT * FROM accounts WHERE email=?', (email,)).fetchone()
        if acct and acct['verified'] and not acct['pass']:
            return 400, {'error': 'nopass'}
        if not acct or not acct['verified'] or not pass_ok(acct['pass'], password):
            time.sleep(1)
            return 400, {'error': 'login'}
        return session(con, email)
    # the sex, once, for an account made before it was asked (2026-12-19)
    if path == '/api/profile':
        acct = account_of(con, headers)
        if not acct:
            return 401, {'error': 'session'}
        if data.get('gender') in ('male', 'female') and not acct['gender']:
            con.execute('UPDATE accounts SET gender=? WHERE email=?', (data['gender'], acct['email']))
            con.commit()
        return 200, me(con, con.execute('SELECT * FROM accounts WHERE email=?', (acct['email'],)).fetchone())
    if path == '/api/logout':
        token = (headers.get('Authorization') or '').removeprefix('Bearer ').strip()
        con.execute('DELETE FROM sessions WHERE hash=?', (digest(token),))
        con.commit()
        return 200, {}
    if path == '/api/pay':
        if not pay_ready():
            return 503, {'error': 'pay'}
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
            made = make_payment(pid, PRICES[tier], tier)
        except (OSError, ValueError, KeyError):
            return 502, {'error': 'pay'}
        if not str(made['url']).startswith(('https://pay.wire.mn/', SITE_URL)):
            return 502, {'error': 'pay'}
        con.execute('INSERT INTO purchases VALUES (?,?,?,?,?,?,?,?,?,?)', (
            pid, acct['email'], birth.isoformat(), data['gender'], tier, PRICES[tier],
            made['intent'], 'new', stamp(), ''))
        con.commit()
        return 201, {'id': pid, 'amount': PRICES[tier], 'url': made['url']}
    return None


# ── the admin's view (server.py checks the admin password before calling these)
def admin_accounts(con):
    rows = con.execute('''SELECT a.email, a.surname, a.name, a.birth, a.gender, a.created, a.verified,
            (SELECT COUNT(*) FROM purchases p WHERE p.email = a.email AND p.status = 'paid') AS paid
        FROM accounts a ORDER BY a.created DESC LIMIT 2000''').fetchall()
    return [dict(r) for r in rows]


def admin_purchases(con):
    rows = con.execute('''SELECT p.*, a.surname, a.name FROM purchases p LEFT JOIN accounts a ON a.email = p.email
        ORDER BY p.created DESC LIMIT 2000''').fetchall()
    return [dict(r) for r in rows]


def admin_check(con, pid):
    row = con.execute('SELECT * FROM purchases WHERE id=?', (pid,)).fetchone()
    if not row:
        return 404, {'error': 'not found'}
    return 200, {'status': settle(con, row)}


def admin_grant(con, data):
    """Opens a tier by hand (paid in cash, by transfer, or a payment that went wrong)."""
    email = clean(data.get('email'), 254).lower()
    tier, birth = data.get('tier'), birth_of(data.get('birth'))
    if not con.execute('SELECT 1 FROM accounts WHERE email=?', (email,)).fetchone():
        return 404, {'error': 'account'}
    if tier not in PRICES or not birth or data.get('gender') not in ('male', 'female'):
        return 400, {'error': 'fields'}
    pid = ''.join(secrets.choice('ABCDEFGHJKMNPQRSTUVWXYZ23456789') for _ in range(12))
    con.execute('INSERT INTO purchases VALUES (?,?,?,?,?,?,?,?,?,?)', (
        pid, email, birth.isoformat(), data['gender'], tier, 0, 'manual', 'paid', stamp(), stamp()))
    con.commit()
    return 201, {'id': pid}
