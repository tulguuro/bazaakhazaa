// Accounts by e-mail and payment by QPay through Wire (owner, 2026-12-18), talking to
// deploy/booking/accounts.py behind /api/. The reader signs up with surname, name, birth
// date, e-mail and password, types back the code sent there, and pays a tier by QR. A paid tier is
// kept with the account, so it opens again on any device the reader signs in on.
// While the server has no mail or QPay settings, config() says so and the site keeps
// the old way (the button opens the tier at once).

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const KEY = 'session';
let token = (() => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } })();
let mine = null;     // { email, surname, name, birth, paid: [{ birth, gender, tier }] }
let settings = null; // { signup, qpay, prices }

const api = async (path, body) => {
  const r = await fetch(`/api/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  if (!r) return { status: 0, data: {} };
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
// the same call for the booking part of the page (app.js), with the session
export const call = (path, body) => api(path, body);
const keep = (value) => { token = value; try { if (value) localStorage.setItem(KEY, value); else localStorage.removeItem(KEY); } catch { /* private window */ } };

export async function config() {
  if (!settings) { const { status, data } = await api('config'); settings = status === 200 ? data : { signup: false, qpay: false }; }
  return settings;
}
export async function me() {
  if (!token) return null;
  if (mine) return mine;
  const { status, data } = await api('me');
  if (status === 401) keep('');
  mine = status === 200 ? data : null;
  return mine;
}
export const signedIn = () => Boolean(token && mine);
// the signed-in reader: { email, surname, name, birth, gender, paid } or null; the page
// hears of every change by the window event 'account'
export const profile = () => (token ? mine : null);
const changed = () => dispatchEvent(new Event('account'));
// the sex, once, for an account made before it was asked
export async function setGender(gender) {
  const { status, data } = await api('profile', { gender });
  if (status === 200) mine = data;
}
// what config() found, without waiting (null until it has answered)
export const ready = () => settings ?? { signup: false, qpay: false };
export const email = () => mine?.email ?? '';
// the highest tier paid for this birth date
export const paidTier = (birth) => Math.max(0, ...(mine?.paid ?? []).filter((p) => p.birth === birth).map((p) => p.tier));
export async function signOut() { await api('logout', {}); keep(''); mine = null; changed(); }

const ERRORS = {
  email: 'И-мэйл хаягаа зөв оруулна уу.', new: 'Овог, нэр, төрсөн он, сар, өдрөө бөглөнө үү.',
  code: 'Код буруу байна.', expired: 'Кодын хугацаа дууссан. Код дахин илгээнэ үү.',
  'too many': 'Хэт олон удаа оролдлоо. Түр хүлээгээд дахин оролдоно уу.', send: 'Код илгээгдсэнгүй. Дахин оролдоно уу.',
  password: 'Нууц үг дор хаяж 8 тэмдэгттэй байна.', same: 'Хоёр нууц үг таарахгүй байна.',
  login: 'И-мэйл эсвэл нууц үг буруу байна.',
  nopass: 'Энэ бүртгэлд нууц үг тогтоогоогүй байна. «Нууц үгээ мартсан» дарж шинээр тогтооно уу.',
};
const say = (data) => ERRORS[data?.error] ?? 'Холбогдож чадсангүй. Дахин оролдоно уу.';
const field = (label, input) => { const w = el('label', 'book-field'); w.append(el('span', '', label), input); return w; };
const input = (props) => Object.assign(document.createElement('input'), { autocomplete: 'off', ...props });
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const secret = (autocomplete) => input({ type: 'password', autocomplete, maxLength: 200 });

// Sign up or sign in inside `box`; resolves true once the reader is signed in, false
// when they leave. `known` fills the fields from the birth form: { surname, name, birth }.
// `plain`: the box has its own heading (the start form), so the form shows none, and
// when the name and birth date are already known they are not asked again.
// The usual way (owner, 2026-12-19): sign up with a password, the e-mail confirmed once by
// a code; then sign in with e-mail and password; a forgotten password is set anew by a code.
export function signIn(box, known = {}, startNew = true, plain = false) {
  return new Promise((done) => {
    let mode = startNew ? 'new' : 'login';
    const all = Boolean(known.surname && known.name && /^\d{4}-\d\d-\d\d$/.test(known.birth ?? ''));
    const LEAD = { new: 'Бүртгүүлэх', login: 'Нэвтрэх', reset: 'Нууц үгээ сэргээх' };
    const head = (wrap, lead) => { if (!plain) wrap.append(el('p', 'tag', 'Бүртгэл')); wrap.append(el('p', 'gate__lead', lead)); };
    const signedIn = (data) => { keep(data.token); mine = data.me; changed(); done(true); };
    const onEnter = (inputs, go) => inputs.forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } }));
    const to = (next, email, message) => {
      mode = next; box.replaceChildren(form());
      if (email) box.querySelector('input[type=email]').value = email;
      if (message) box.querySelector('.birth__error').textContent = message;
    };
    const form = () => {
      const wrap = el('section', 'gate acct');
      head(wrap, LEAD[mode]);
      const body = el('div', 'acct__form');
      const mail = input({ type: 'email', inputMode: 'email', autocomplete: 'email', maxLength: 254 });
      const surname = input({ maxLength: 60, value: known.surname ?? '' });
      const name = input({ maxLength: 60, value: known.name ?? '' });
      const [y, m, d] = (known.birth ?? '').split('-');
      const year = input({ inputMode: 'numeric', maxLength: 4, placeholder: '0000', value: y ?? '' });
      const month = input({ inputMode: 'numeric', maxLength: 2, placeholder: '00', value: m ?? '' });
      const day = input({ inputMode: 'numeric', maxLength: 2, placeholder: '00', value: d ?? '' });
      const pass = secret(mode === 'new' ? 'new-password' : 'current-password');
      const pass2 = secret('new-password');
      if (mode === 'new' && !(plain && all)) {
        const date = el('div', 'acct__date');
        date.append(field('Он', year), field('Сар', month), field('Өдөр', day));
        body.append(field('Овог', surname), field('Нэр', name), el('p', 'acct__label', 'Төрсөн он, сар, өдөр'), date);
      }
      body.append(field('И-мэйл хаяг', mail));
      if (mode === 'new') body.append(field('Нууц үг (8-аас дээш тэмдэгт)', pass), field('Нууц үгээ давтах', pass2));
      if (mode === 'login') body.append(field('Нууц үг', pass));
      const error = el('p', 'birth__error');
      const go = button('cta', mode === 'new' ? 'Бүртгүүлэх' : mode === 'login' ? 'Нэвтрэх' : 'Код илгээх');
      onEnter([mail, pass, pass2], go);
      go.addEventListener('click', async () => {
        const email = mail.value.trim();
        if (!/^\S+@\S+\.\S{2,}$/.test(email)) { error.textContent = ERRORS.email; return; }
        let asked = { email };
        if (mode === 'new') {
          const birth = `${year.value.trim()}-${month.value.trim().padStart(2, '0')}-${day.value.trim().padStart(2, '0')}`;
          asked = { email, signup: true, surname: surname.value.trim(), name: name.value.trim(), birth, gender: known.gender, password: pass.value };
          if (!asked.surname || !asked.name || !/^\d{4}-\d\d-\d\d$/.test(birth)) { error.textContent = ERRORS.new; return; }
          if (pass.value.length < 8) { error.textContent = ERRORS.password; return; }
          if (pass.value !== pass2.value) { error.textContent = ERRORS.same; return; }
        }
        if (mode === 'login' && !pass.value) { error.textContent = ERRORS.login; return; }
        go.disabled = true; error.textContent = '';
        const { status, data } = await api(mode === 'login' ? 'login' : 'code', mode === 'login' ? { email, password: pass.value } : asked);
        go.disabled = false;
        if (mode === 'login') { if (status === 200) signedIn(data); else error.textContent = say(data); return; }
        if (status === 400 && data.new) { to('new', email, mode === 'reset' ? 'Энэ хаягаар бүртгэл алга. Шинээр бүртгүүлнэ үү.' : ''); return; }
        // one account to an address: the reader signs in to the one there is
        if (status === 409 && data.taken) { to('login', email, 'Энэ и-мэйл хаягаар бүртгэл үүссэн байна. Нэвтэрнэ үү.'); return; }
        if (status !== 200) { error.textContent = say(data); return; }
        box.replaceChildren(codeForm(asked, mode === 'reset'));
      });
      body.append(error, go);
      const link = (text, next) => { const b = button('textbtn acct__switch', text); b.addEventListener('click', () => to(next, mail.value.trim())); body.append(b); };
      if (mode === 'login') link('Нууц үгээ мартсан уу?', 'reset');
      if (mode !== 'new') link('Шинээр бүртгүүлэх', 'new');
      if (mode !== 'login') link('Бүртгэлтэй бол нэвтрэх', 'login');
      wrap.append(body);
      return wrap;
    };
    // the code that confirms the address; on a reset it comes with the new password
    const codeForm = (asked, reset) => {
      const wrap = el('section', 'gate acct');
      head(wrap, `${asked.email} хаяг руу 6 оронтой код илгээлээ. Ирээгүй бол Spam хавтсаа шалгана уу.`);
      const body = el('div', 'acct__form');
      const code = input({ inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, placeholder: '000000' });
      const pass = secret('new-password');
      const pass2 = secret('new-password');
      const error = el('p', 'birth__error');
      const ok = button('cta', reset ? 'Нууц үгээ солих' : 'Батлах');
      const again = button('textbtn acct__switch', 'Код дахин илгээх');
      body.append(field('Код', code));
      if (reset) body.append(field('Шинэ нууц үг (8-аас дээш тэмдэгт)', pass), field('Шинэ нууц үгээ давтах', pass2));
      onEnter([code, pass, pass2], ok);
      ok.addEventListener('click', async () => {
        if (!/^\d{6}$/.test(code.value.trim())) { error.textContent = ERRORS.code; return; }
        if (reset && pass.value.length < 8) { error.textContent = ERRORS.password; return; }
        if (reset && pass.value !== pass2.value) { error.textContent = ERRORS.same; return; }
        ok.disabled = true; error.textContent = '';
        const { status, data } = await api('verify', { email: asked.email, code: code.value.trim(), ...(reset ? { password: pass.value } : {}) });
        ok.disabled = false;
        if (status !== 200) { error.textContent = say(data); return; }
        signedIn(data);
      });
      again.addEventListener('click', async () => {
        const { status, data } = await api('code', asked);
        error.textContent = status === 200 ? 'Код дахин илгээлээ.' : say(data);
      });
      body.append(error, ok, again);
      wrap.append(body);
      setTimeout(() => code.focus(), 50);
      return wrap;
    };
    box.replaceChildren(form());
    box.addEventListener('acct-leave', () => done(false), { once: true });
  });
}

// Pay `tier` for this reading inside `box`: Wire's page (pay.wire.mn) shows QPay's QR and
// the bank apps in a new tab, while this one waits; resolves true once Wire says paid.
export function payByQR(box, { birth, gender, tier, title, price }) {
  return new Promise(async (done) => {
    const wrap = el('section', 'gate acct');
    wrap.append(el('p', 'tag', 'QPay'), el('p', 'gate__lead', `${title} · ${price}`));
    const status = el('p', 'acct__status', 'Бэлдэж байна…');
    wrap.append(status);
    box.replaceChildren(wrap);
    const { status: code, data } = await api('pay', { birth, gender, tier });
    if (code !== 201) { status.textContent = code === 401 ? 'Дахин нэвтэрнэ үү.' : 'Төлбөрийн хуудас нээгдсэнгүй. Дахин оролдоно уу.'; return; }
    const go = el('a', 'cta acct__go', 'QR кодоор төлөх');
    go.href = data.url; go.target = '_blank'; go.rel = 'noopener';
    wrap.insertBefore(go, status);
    wrap.insertBefore(el('p', 'acct__hint', 'Төлбөрийн хуудас шинэ цонхонд нээгдэнэ.'), status);
    status.textContent = '';
    go.addEventListener('click', () => { status.textContent = 'Төлбөр хүлээж байна…'; });
    let waiting = true;
    box.addEventListener('acct-leave', () => { waiting = false; done(false); }, { once: true });
    const t0 = Date.now();
    while (waiting && Date.now() - t0 < 70 * 60 * 1000) {
      await new Promise((r) => setTimeout(r, 3000));
      if (!waiting) return;
      const { status: s, data: d } = await api(`pay/${data.id}`);
      if (s === 200 && d.status === 'paid') {
        status.textContent = 'Төлбөр орлоо.';
        mine = null; await me();
        setTimeout(() => done(true), 700);
        return;
      }
    }
    if (waiting) status.textContent = 'Хугацаа дууслаа. Дахин оролдоно уу.';
  });
}
