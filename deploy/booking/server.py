#!/usr/bin/env python3
"""VIP bookings for bazaakhazaa.world: the standard library only (no packages).

A VIP reader books a day and time on the site and gets a code. The admin sees
the booking in admin.html, confirms it, offers another time or writes a reply,
which the reader sees on the site under the same code. When the reader comes
in person and shows the code, the admin types it in admin.html and opens that
person's whole matrix reading.

nginx passes /api/ here (127.0.0.1:8090). Settings come from the environment:
  BOOKING_DB         sqlite file (default /var/lib/bazaakhazaa/booking.db)
  BOOKING_ADMIN_KEY  the admin password (required; kept out of git)
  BOOKING_PORT       default 8090
  BOOKING_STATIC     for testing on one's own computer only: also serve the site
                     from this folder, so the pages and /api share one address
"""
import hmac, json, os, re, secrets, sqlite3, threading, time
import accounts
from datetime import date, datetime, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

DB = os.environ.get('BOOKING_DB', '/var/lib/bazaakhazaa/booking.db')
KEY = os.environ.get('BOOKING_ADMIN_KEY', '')
PORT = int(os.environ.get('BOOKING_PORT', '8090'))
STATIC = os.environ.get('BOOKING_STATIC', '')
# codes are read aloud and typed by hand: no 0/O, 1/I/L
ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
STATUSES = ('new', 'confirmed', 'moved', 'declined', 'done', 'cancelled')
OPEN = ('new', 'confirmed', 'moved')  # a booking that holds its time
HOURS = [f'{h}:00' for h in range(10, 19)]
LOCK = threading.Lock()
SEEN = {}  # ip -> recent booking times, a small guard against floods
FAILS = {}  # ip -> recent wrong admin keys


def db():
    con = sqlite3.connect(DB)
    con.row_factory = sqlite3.Row
    return con


def setup():
    os.makedirs(os.path.dirname(DB) or '.', exist_ok=True)
    with db() as con:
        con.execute('''CREATE TABLE IF NOT EXISTS bookings (
            code TEXT PRIMARY KEY, created TEXT, name TEXT, birth TEXT, gender TEXT,
            day TEXT, time TEXT, note TEXT, status TEXT, reply TEXT, updated TEXT)''')
        # a booking belongs to the account that made it (2026-12-19); older ones have none
        if 'email' not in [r[1] for r in con.execute('PRAGMA table_info(bookings)')]:
            con.execute("ALTER TABLE bookings ADD COLUMN email TEXT DEFAULT ''")
        accounts.setup(con)


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def clean(value, size):
    return re.sub(r'[\x00-\x1f\x7f]', ' ', str(value or '')).strip()[:size]


def valid_day(text):
    try:
        return date.fromisoformat(text)
    except (TypeError, ValueError):
        return None


def public(row):
    return {'code': row['code'], 'status': row['status'], 'day': row['day'], 'time': row['time'], 'reply': row['reply'],
            'note': row['note']}


def taken(con, day):
    """The times of a day that another booking already holds."""
    return [r['time'] for r in con.execute(f"SELECT time FROM bookings WHERE day=? AND status IN {OPEN}", (day,))]


class Handler(SimpleHTTPRequestHandler):
    server_version = 'booking'

    def log_message(self, fmt, *args):  # no personal data in the logs
        pass

    def ip(self):
        return self.headers.get('X-Real-IP') or self.client_address[0]

    def send(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self):
        size = int(self.headers.get('Content-Length') or 0)
        if size > 4000:
            return None
        try:
            return json.loads(self.rfile.read(size) or b'{}')
        except ValueError:
            return None

    def admin(self):
        ip = self.ip()
        recent = [t for t in FAILS.get(ip, []) if t > time.time() - 600]
        if len(recent) >= 10:
            return False
        given = self.headers.get('X-Admin-Key', '')
        if KEY and hmac.compare_digest(given.encode(), KEY.encode()):
            return True
        FAILS[ip] = recent + [time.time()]
        time.sleep(1)
        return False

    def do_GET(self):
        path = self.path.split('?')[0]
        if STATIC and not path.startswith('/api/'):
            return super().do_GET()
        m = re.fullmatch(r'/api/bookings/([A-Za-z0-9]{6})', path)
        if m:
            with db() as con:
                row = con.execute('SELECT * FROM bookings WHERE code=?', (m[1].upper(),)).fetchone()
            return self.send(200, public(row)) if row else self.send(404, {'error': 'not found'})
        # the signed-in reader's own bookings, and the times still free on a day
        if path == '/api/my/bookings':
            with db() as con:
                acct = accounts.account_of(con, self.headers)
                if not acct:
                    return self.send(401, {'error': 'session'})
                rows = con.execute('SELECT * FROM bookings WHERE email=? ORDER BY created DESC LIMIT 50', (acct['email'],)).fetchall()
            return self.send(200, [public(r) for r in rows])
        if path == '/api/slots':
            day = valid_day((parse_qs(urlsplit(self.path).query).get('day') or [''])[0])
            if not day:
                return self.send(400, {'error': 'day'})
            with db() as con:
                return self.send(200, {'day': day.isoformat(), 'hours': HOURS, 'taken': taken(con, day.isoformat())})
        if path == '/api/admin/bookings':
            if not self.admin():
                return self.send(401, {'error': 'key'})
            with db() as con:
                rows = con.execute('SELECT * FROM bookings ORDER BY created DESC LIMIT 500').fetchall()
            return self.send(200, [dict(r) for r in rows])
        m = re.fullmatch(r'/api/admin/bookings/([A-Za-z0-9]{6})', path)
        if m:
            if not self.admin():
                return self.send(401, {'error': 'key'})
            with db() as con:
                row = con.execute('SELECT * FROM bookings WHERE code=?', (m[1].upper(),)).fetchone()
            return self.send(200, dict(row)) if row else self.send(404, {'error': 'not found'})
        if path in ('/api/admin/accounts', '/api/admin/purchases'):
            if not self.admin():
                return self.send(401, {'error': 'key'})
            with db() as con:
                rows = accounts.admin_accounts(con) if path.endswith('accounts') else accounts.admin_purchases(con)
            return self.send(200, rows)
        with db() as con:
            answer = accounts.get(con, path, self.headers)
        if answer:
            return self.send(*answer)
        self.send(404, {'error': 'not found'})

    def do_POST(self):
        path = self.path.split('?')[0]
        if path == '/api/wire/webhook':  # signed over the raw body, so it is read as it came
            raw = self.rfile.read(min(int(self.headers.get('Content-Length') or 0), 20000))
            with db() as con:
                return self.send(*accounts.webhook(con, raw, self.headers))
        data = self.body()
        if data is None:
            return self.send(400, {'error': 'body'})
        if path == '/api/bookings':
            ip = self.ip()
            recent = [t for t in SEEN.get(ip, []) if t > time.time() - 3600]
            if len(recent) >= 10:
                return self.send(429, {'error': 'too many'})
            with LOCK, db() as con:
                # once accounts are on, a booking is made by a signed-in reader, with the
                # name, birth date and sex of the account
                acct = accounts.account_of(con, self.headers)
                if accounts.mail_ready() and not acct:
                    return self.send(401, {'error': 'session'})
                name = f"{acct['surname']} {acct['name']}".strip() if acct else clean(data.get('name'), 80)
                birth = valid_day(acct['birth'] if acct else data.get('birth'))
                gender = (acct['gender'] if acct and acct['gender'] else data.get('gender'))
                day = valid_day(data.get('day'))
                slot = clean(data.get('time'), 5)
                if not birth or not day or day <= date.today() or gender not in ('male', 'female') or slot not in HOURS:
                    return self.send(400, {'error': 'fields'})
                if slot in taken(con, day.isoformat()):
                    return self.send(409, {'error': 'taken'})
                if acct and con.execute(f"SELECT 1 FROM bookings WHERE email=? AND status IN {OPEN}", (acct['email'],)).fetchone():
                    return self.send(409, {'error': 'open'})
                code = ''.join(secrets.choice(ALPHABET) for _ in range(6))
                while con.execute('SELECT 1 FROM bookings WHERE code=?', (code,)).fetchone():
                    code = ''.join(secrets.choice(ALPHABET) for _ in range(6))
                con.execute('INSERT INTO bookings (code, created, name, birth, gender, day, time, note, status, reply, updated, email) '
                            'VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', (
                                code, now(), name, birth.isoformat(), gender, day.isoformat(), slot,
                                clean(data.get('note'), 500), 'new', '', now(), acct['email'] if acct else ''))
                row = con.execute('SELECT * FROM bookings WHERE code=?', (code,)).fetchone()
            SEEN[ip] = recent + [time.time()]
            return self.send(201, public(row))
        # the reader calls off their own booking
        m = re.fullmatch(r'/api/my/bookings/([A-Za-z0-9]{6})/cancel', path)
        if m:
            with db() as con:
                acct = accounts.account_of(con, self.headers)
                if not acct:
                    return self.send(401, {'error': 'session'})
                row = con.execute('SELECT * FROM bookings WHERE code=? AND email=?', (m[1].upper(), acct['email'])).fetchone()
                if not row:
                    return self.send(404, {'error': 'not found'})
                if row['status'] in OPEN:
                    con.execute("UPDATE bookings SET status='cancelled', updated=? WHERE code=?", (now(), row['code']))
                row = con.execute('SELECT * FROM bookings WHERE code=?', (row['code'],)).fetchone()
            return self.send(200, public(row))
        m = re.fullmatch(r'/api/admin/purchases/([A-Z0-9]{12})/check', path)
        if m or path == '/api/admin/grant':
            if not self.admin():
                return self.send(401, {'error': 'key'})
            with db() as con:
                return self.send(*(accounts.admin_check(con, m[1]) if m else accounts.admin_grant(con, data)))
        m = re.fullmatch(r'/api/admin/bookings/([A-Za-z0-9]{6})', path)
        if m:
            if not self.admin():
                return self.send(401, {'error': 'key'})
            status = data.get('status')
            if status not in STATUSES:
                return self.send(400, {'error': 'status'})
            day = valid_day(data.get('day')) if data.get('day') else None
            slot = clean(data.get('time'), 5)
            with db() as con:
                row = con.execute('SELECT * FROM bookings WHERE code=?', (m[1].upper(),)).fetchone()
                if not row:
                    return self.send(404, {'error': 'not found'})
                con.execute('UPDATE bookings SET status=?, day=?, time=?, reply=?, updated=? WHERE code=?', (
                    status, day.isoformat() if day else row['day'],
                    slot if re.fullmatch(r'\d\d:\d\d', slot) else row['time'],
                    clean(data.get('reply'), 500) if 'reply' in data else row['reply'], now(), row['code']))
                row = con.execute('SELECT * FROM bookings WHERE code=?', (row['code'],)).fetchone()
            return self.send(200, dict(row))
        with db() as con:
            answer = accounts.post(con, path, data, self.headers, self.ip())
        if answer:
            return self.send(*answer)
        self.send(404, {'error': 'not found'})


if __name__ == '__main__':
    if not KEY:
        raise SystemExit('BOOKING_ADMIN_KEY is not set')
    setup()
    ThreadingHTTPServer(('127.0.0.1', PORT), partial(Handler, directory=STATIC or None)).serve_forever()
