// Accounts by e-mail and payment by QPay through Wire (owner, 2026-12-18), talking to
// deploy/booking/accounts.py behind /api/. The reader signs up with surname, name, birth
// date and e-mail, types back the code sent there, and pays a tier by QR. A paid tier is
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
// what config() found, without waiting (null until it has answered)
export const ready = () => settings ?? { signup: false, qpay: false };
export const email = () => mine?.email ?? '';
// the highest tier paid for this birth date
export const paidTier = (birth) => Math.max(0, ...(mine?.paid ?? []).filter((p) => p.birth === birth).map((p) => p.tier));
export async function signOut() { await api('logout', {}); keep(''); mine = null; }

const ERRORS = {
  email: 'И-мэйл хаягаа зөв оруулна уу.', new: 'Овог, нэр, төрсөн он, сар, өдрөө бөглөнө үү.',
  code: 'Код буруу байна.', expired: 'Кодын хугацаа дууссан. Код дахин илгээнэ үү.',
  'too many': 'Хэт олон удаа оролдлоо. Түр хүлээгээд дахин оролдоно уу.', send: 'Код илгээгдсэнгүй. Дахин оролдоно уу.',
};
const say = (data) => ERRORS[data?.error] ?? 'Холбогдож чадсангүй. Дахин оролдоно уу.';
const field = (label, input) => { const w = el('label', 'book-field'); w.append(el('span', '', label), input); return w; };
const input = (props) => Object.assign(document.createElement('input'), { autocomplete: 'off', ...props });
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };

// Sign up or sign in inside `box`; resolves true once the reader is signed in, false
// when they leave. `known` fills the fields from the birth form: { surname, name, birth }.
// `plain`: the box has its own heading (the start form), so the form shows none, and
// when the name and birth date are already known only the e-mail is asked.
export function signIn(box, known = {}, startNew = true, plain = false) {
  return new Promise((done) => {
    let fresh = startNew;
    const all = Boolean(known.surname && known.name && /^\d{4}-\d\d-\d\d$/.test(known.birth ?? ''));
    const form = () => {
      const wrap = el('section', 'gate acct');
      if (!plain) wrap.append(el('p', 'tag', 'Бүртгэл'));
      wrap.append(el('p', 'gate__lead', fresh ? 'И-мэйлээр бүртгүүлэх' : 'И-мэйлээр нэвтрэх'));
      const body = el('div', 'acct__form');
      const mail = input({ type: 'email', inputMode: 'email', autocomplete: 'email', maxLength: 254 });
      const surname = input({ maxLength: 60, value: known.surname ?? '' });
      const name = input({ maxLength: 60, value: known.name ?? '' });
      const [y, m, d] = (known.birth ?? '').split('-');
      const year = input({ inputMode: 'numeric', maxLength: 4, placeholder: '0000', value: y ?? '' });
      const month = input({ inputMode: 'numeric', maxLength: 2, placeholder: '00', value: m ?? '' });
      const day = input({ inputMode: 'numeric', maxLength: 2, placeholder: '00', value: d ?? '' });
      if (fresh && !(plain && all)) {
        const date = el('div', 'acct__date');
        date.append(field('Он', year), field('Сар', month), field('Өдөр', day));
        body.append(field('Овог', surname), field('Нэр', name), el('p', 'acct__label', 'Төрсөн он, сар, өдөр'), date);
      }
      body.append(field('И-мэйл хаяг', mail));
      const error = el('p', 'birth__error');
      const send = button('cta', 'Код илгээх');
      const other = button('textbtn acct__switch', fresh ? 'Бүртгэлтэй бол нэвтрэх' : 'Шинээр бүртгүүлэх');
      other.addEventListener('click', () => { fresh = !fresh; box.replaceChildren(form()); });
      mail.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send.click(); } });
      send.addEventListener('click', async () => {
        const birth = `${year.value.trim()}-${month.value.trim().padStart(2, '0')}-${day.value.trim().padStart(2, '0')}`;
        const asked = { email: mail.value.trim(), ...(fresh ? { signup: true, surname: surname.value.trim(), name: name.value.trim(), birth } : {}) };
        if (!/^\S+@\S+\.\S{2,}$/.test(asked.email)) { error.textContent = ERRORS.email; return; }
        if (fresh && (!asked.surname || !asked.name || !/^\d{4}-\d\d-\d\d$/.test(birth))) { error.textContent = ERRORS.new; return; }
        send.disabled = true; error.textContent = '';
        const { status, data } = await api('code', asked);
        send.disabled = false;
        if (status === 400 && data.new) { fresh = true; box.replaceChildren(form()); box.querySelector('.birth__error').textContent = 'Энэ хаягаар бүртгэл алга. Шинээр бүртгүүлнэ үү.'; box.querySelector('input[type=email]').value = asked.email; return; }
        // the address already has an account: one account to an address, so the reader signs in to it
        if (status === 409 && data.taken) { fresh = false; box.replaceChildren(form()); box.querySelector('.birth__error').textContent = 'Энэ и-мэйл хаягаар бүртгэл үүссэн байна. Нэвтэрнэ үү.'; box.querySelector('input[type=email]').value = asked.email; return; }
        if (status !== 200) { error.textContent = say(data); return; }
        box.replaceChildren(codeForm(asked));
      });
      body.append(error, send, other);
      wrap.append(body);
      return wrap;
    };
    const codeForm = (asked) => {
      const wrap = el('section', 'gate acct');
      if (!plain) wrap.append(el('p', 'tag', 'Бүртгэл'));
      wrap.append(el('p', 'gate__lead', `${asked.email} хаяг руу 6 оронтой код илгээлээ. Ирээгүй бол Spam хавтсаа шалгана уу.`));
      const body = el('div', 'acct__form');
      const code = input({ inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, placeholder: '000000' });
      const error = el('p', 'birth__error');
      const ok = button('cta', 'Батлах');
      const again = button('textbtn acct__switch', 'Код дахин илгээх');
      ok.addEventListener('click', async () => {
        if (!/^\d{6}$/.test(code.value.trim())) { error.textContent = ERRORS.code; return; }
        ok.disabled = true; error.textContent = '';
        const { status, data } = await api('verify', { email: asked.email, code: code.value.trim() });
        ok.disabled = false;
        if (status !== 200) { error.textContent = say(data); return; }
        keep(data.token); mine = data.me;
        done(true);
      });
      code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ok.click(); } });
      again.addEventListener('click', async () => {
        const { status, data } = await api('code', asked);
        error.textContent = status === 200 ? 'Код дахин илгээлээ.' : say(data);
      });
      body.append(field('Код', code), error, ok, again);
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
