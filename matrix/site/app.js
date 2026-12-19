// The site after the redesign of 2026-12-06: one page, no WebGL. The matrix is an SVG
// that draws itself, the reading is one document beside it, and the seat being read
// lights up on the matrix. What a reading says (the stops, their texts, what each
// package opens, the couple's reading, the booking) is the same as before: that part
// was carried over from main.js as it stood.
import { AROUND, computeCouple, computeMatrix, isValidDate, reduce } from '../matrix.js';
import { POINT_AGES, POINT_MEANINGS } from '../draw.js';
import { CHAPTERS } from '../chapters.js';
import {
  FIELDS, LINKS, LINK_FIELDS, LINK_POINTS, PAIR_ROWS, PAIR_ROWS_BY_CONTEXT, POINT_NAMES, POINT_PAIRS, TAIL_FIELDS,
  currentAge, nextAge, pairContextFile, pairName,
} from '../report.js';
import { TALENTS } from '../talents.js';
import { FIGURES } from './figures.js?v=229';
import {
  COUPLE_PARTS, COUPLE_TAIL_FILES, COUPLE_ZONE_IDS, FIELDS as COUPLE_FIELDS, TAIL_FIELDS as COUPLE_TAIL_FIELDS, WHERE as COUPLE_WHERE,
} from '../couple.js';
import { createSound } from './sound.js';
import { createLiving } from './living.js?v=221';
import * as account from './account.js?v=241';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
// the account and what it has paid, asked once at the start (account.js)
const accountReady = account.config().then((set) => (set.signup ? account.me() : null));
const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
const textUrl = (path) => new URL(`../texts/${path}.json`, import.meta.url).href;

let person = null;      // { birth, m, n, portrait, keywords, character, gender, texts }
const who = { father: '', name: '' };
let current = null;     // the part of the reading that is being read
let wanted = null;      // the part the reader was going to when the packages came up
let afterPay = null;    // or what the reader was about to do (the couple's reading)

// ── the reading: every stop is one chapter (or the amin too's portrait, a link, a pair
// of points), so a part of the document is wholly open or wholly closed. The stops
// stand in the order of what a reader asks about, in three stages (owner, 2026-12-08):
// the amin too is free, «Таны тайлал» is the reader themself, VIP is their lineage and
// destiny with a meeting. A stage holds topics, a topic holds stops.
const CORNERS = ['tl', 'tr', 'br', 'bl'];
const TAIL_SEATS = ['bottom.inner', 'bottom.mid', 'bottom'];
const ALL_CHAPTERS = CHAPTERS.flatMap((part) => part.chapters);
const chapterOf = (id) => ALL_CHAPTERS.find((c) => c.id === id);
const partOf = (id) => CHAPTERS.find((part) => part.chapters.some((c) => c.id === id)).title;
// the seats that light up for a number worked out from several places
const SEATS_OF = {
  familyCentre: CORNERS, 'purposes.personal': ['left', 'top', 'right', 'bottom'], 'purposes.social': CORNERS,
  'purposes.spiritual': AROUND, 'purposes.planetary': AROUND,
};
// a chapter read from one number; a chapter that reads several places and the
// combinations of their numbers
const one = (id) => { const [key] = chapterOf(id).at; return { kind: 'one', id, key, seats: SEATS_OF[key] ?? [key] }; };
const many = (id, seats) => ({ kind: 'many', id, seats });
const PRICE = { 1: '49 999₮' };
const STAGES = [
  { tier: 0, name: 'Амин тоо', topics: [
    { name: 'Амин тоо', stops: [{ kind: 'portrait', id: 'portrait', seats: ['centre'] }, { kind: 'famous', id: 'famous', seats: ['centre'] }] },
  ] },
  { tier: 1, name: 'Таны тайлал', sub: 'Таны өөрийн тухай: зан чанар, хайр, мөнгө, авьяас, эрүүл мэнд, амьдралын зам.', topics: [
    { name: 'Та ямар хүн бэ', stops: ['personality', 'inner', 'core', 'comfort'].map(one) },
    { name: 'Хайр, харилцаа', stops: [one('partner'), one('relationship-channel'), many('sexuality', ['centre', 'bottom.inner', 'bottom'])] },
    { name: 'Мөнгө, ажил', stops: [{ kind: 'career', id: 'career', seats: ['top', 'loveMoney.money'] },
      ...['money', 'money-start', 'money-energy', 'money-people', 'money-stone'].map(one)] },
    { name: 'Авьяас', stops: ['talents', 'talents-mind', 'talents-social'].map(one) },
    { name: 'Бие, эрүүл мэнд', stops: [one('body-karma')] },
    { name: 'Амьдралын зам', stops: [one('soul-mission'), one('soul-challenge'), { kind: 'age', id: 'age-now', seats: [] }] },
    // the couple's reading is part of the paid reading (owner, 2026-12-03): its door
    { name: 'Хосын зурхай', stops: [{ kind: 'door', id: 'couple', seats: [] }] },
  ] },
  { tier: 2, name: 'VIP', sub: 'Таны удам, хувь тавилангийн тухай. Мэргэжлийн хүн таны матрицыг бүтнээр нь уншиж, биечлэн зөвлөгөө өгнө.', topics: [
    { name: 'Эцэг, эхийн удам', stops: [...['father-karma', 'talents-father', 'mother-karma', 'talents-mother', 'spiritual-karma', 'family-comfort'].map(one),
      many('family-programmes', CORNERS)] },
    { name: 'Удмын үйлийн үр', stops: [{ kind: 'tail', id: 'karmic-tails', seats: TAIL_SEATS }, ...['wound', 'echo', 'key'].map(one)] },
    { name: 'Эцэг эх, хүүхэд', stops: [many('parents', ['left', 'left.mid', 'left.inner']), many('children', ['left', 'left.mid', 'left.inner'])] },
    // the eight outer points in the order of their ages, then the task that waits ahead
    { name: 'Арван жилийн найман үе', stops: [...Object.keys(POINT_AGES).map((key) => ({ kind: 'decade', id: `decade-${key}`, key, seats: [key] })),
      { kind: 'agenext', id: 'age-next', seats: [] }] },
    { name: 'Хувь тавилангийн дөрвөн зорилго', stops: ['destiny-personal', 'destiny-social', 'destiny-spiritual', 'destiny-planetary'].map(one) },
    { name: 'Зургаан холбоос', stops: LINKS.map(([id, prop]) => ({ kind: 'link', id, prop, seats: LINK_POINTS[id] })) },
    { name: 'Гол цэгүүдийн хослол', stops: POINT_PAIRS.map(([p, q]) => ({ kind: 'pair', id: `${p}+${q}`, seats: [p, q] })) },
    { name: 'VIP уулзалт', say: 'Мэргэжлийн хүнтэй уулзах цаг', stops: [{ kind: 'booking', id: 'booking', seats: ['centre'] }] },
  ] },
];
// `seats` light up on the matrix while a stop is read; `need` is the stage that opens it
const ROUTE = STAGES.flatMap((stage) => stage.topics.flatMap((topic) => topic.stops.map((stop) => Object.assign(stop, { need: stage.tier, group: topic.name }))));
const MANY = ROUTE.filter((stop) => stop.kind === 'many').map((stop) => stop.id);
const PLACE = {
  centre: 'Төв цэг · Амин тоо', familyCentre: 'Удмын төв',
  'left.mid': 'Зүүн дунд тоо', 'left.inner': 'Зүүн дотор тоо',
  'top.mid': 'Дээд дунд тоо', 'top.inner': 'Дээд дотор тоо',
  'right.mid': 'Баруун дунд тоо', 'right.inner': 'Баруун дотор тоо',
  'bottom.mid': 'Доод дунд тоо', 'bottom.inner': 'Доод дотор тоо',
  'loveMoney.love': 'Хайрын цэг', 'loveMoney.mid': 'Хайр, мөнгөний уулзвар', 'loveMoney.money': 'Мөнгөний цэг',
};
const valueAt = (m, key) => {
  if (key in m.points) return m.points[key];
  if (key === 'familyCentre') return reduce(CORNERS.reduce((sum, corner) => sum + m.points[corner], 0));
  const [group, part] = key.split('.');
  if (group === 'purposes') return m.purposes[part];
  return group === 'loveMoney' ? m.loveMoney[part] : m.lines[group][part];
};
const numberName = (n) => `${n} · ${TALENTS[n].name}`;
// a place is named by what is read there, not by its age (owner, 2026-12-05)
const placeName = (key) => PLACE[key] ?? POINT_MEANINGS[key].word;
// every text the journey shows: the chapters in the person's gender, the six
// links, and the combinations (written for a pair of places, or the general one)
const personTexts = () => (person.texts ??= loadTexts(person.gender, person.m));
// Only the entries of this reader's own numbers are fetched, from the split files
// (tools/split_texts.py): some 300 KB, where the whole files came to about 10 MB and
// stalled a phone while they were read. The shape handed on is the same as before.
function neededKeys(m) {
  const need = new Map();
  const add = (id, key) => { if (key == null) return; if (!need.has(id)) need.set(id, new Set()); need.get(id).add(String(key)); };
  for (const stop of ROUTE) {
    if (stop.kind === 'one') add(stop.id, valueAt(m, stop.key));
    if (stop.kind === 'decade') add('decades', valueAt(m, stop.key));
    if (stop.kind === 'many') for (const key of chapterOf(stop.id).at) add(stop.id, valueAt(m, key));
  }
  const now = currentAge(m);
  const next = nextAge(m);
  if (now) add('age-now', now.value);
  if (next) add('age-next', next.value);
  add('karmic-tails', TAIL_SEATS.map((key) => valueAt(m, key)).join('-'));
  add('amin', m.points.centre);
  return need;
}
function loadTexts(g, m) {
  const get = (path) => fetch(textUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const table = (list) => Promise.all(list).then(Object.fromEntries);
  return (async () => {
    const need = neededKeys(m);
    const career = `${valueAt(m, 'top')}-${valueAt(m, 'loveMoney.money')}`;
    // the combinations: per context, the file of every first number that can occur there
    const contexts = [...POINT_PAIRS.map(([p, q]) => [`${p}+${q}`, [valueAt(m, p)]]),
      ...MANY.map((id) => [id, [...new Set(chapterOf(id).at.map((key) => valueAt(m, key)))]])];
    const [index, rwEntries, chapters, links, own, generic, tails, careerPair, accents, famous, tailFamous, photos] = await Promise.all([
      get('rw-split/index'),
      Promise.all([...need].flatMap(([id, keys]) => [...keys].map((key) => get(`rw-split/${g}/${id}/${key}`).then((t) => [id, key, t])))),
      table([['decades-age', get(`by-gender/${g}/decades-age`).then((d) => d?.texts ?? {})]].map(([id, p]) => p.then((d) => [id, d]))),
      table(LINKS.map(([id]) => get(`links/${id}`).then((d) => [id, d]))),
      table(contexts.map(([context, firsts]) => Promise.all(firsts.map((a) => get(`pairs-ctx-split/${pairContextFile(context)}/${a}`)))
        .then((parts) => [context, Object.assign({}, ...parts.filter(Boolean))]))),
      table(Array.from({ length: 22 }, (_, k) => get(`pairs/${k + 1}`).then((d) => [k + 1, d?.pairs ?? {}]))),
      get('karmic-tails'), get(`rw-split/${g}/career/${career}`), get(`rw-split/${g}/career-accents`), get('famous-by-amin'),
      get(`famous-tail-split/${TAIL_SEATS.map((key) => valueAt(m, key)).join('-')}`), get('famous-photos'),
    ]);
    const rw = {};
    for (const [id, key, text] of rwEntries) {
      if (text == null) continue;
      rw[id] ??= { name: index?.names?.[id] ?? '', texts: {}, names: id === 'karmic-tails' ? index?.tailNames ?? {} : undefined };
      rw[id].texts[key] = text;
    }
    for (const id of Object.keys(index?.names ?? {})) rw[id] ??= { name: index.names[id], texts: {} };
    rw.career = { pairs: careerPair ? { [career]: careerPair } : {}, accents: accents ?? {} };
    return { rw, chapters, links, own, generic, tails, famous, tailFamous, photos };
  })();
}
const make = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  return node;
};
// a titled block: heading, an optional line under it, then label and text rows;
// `seats`, where given, are the places on the matrix the block reads: they light up
// while the block is being read (see followReading)
function block(title, lead, rows, seats = null) {
  const section = make('section', 'chapter', '');
  if (seats) section.dataset.seats = seats.join(' ');
  section.append(make('h3', '', title));
  if (lead) section.append(make('p', 'chapter__asks', lead));
  for (const [label, text] of rows) {
    if (!text) continue;
    if (label) section.append(make('h4', '', label));
    section.append(make('p', '', text));
  }
  return section;
}
const para = (text, cls = 'reading__p') => make('p', cls, text);
const paragraphs = (text) => String(text ?? '').split(/\n\n+/).filter(Boolean).map((line) => ['', line]);
// A rewritten text (texts/rw/<gender>/, from the reviewed rewrite): short
// paragraphs, «*Товчхондоо:* …», bold subheadings and «**Асуудал:** …» lines.
function mdBlock(title, lead, md, seats = null) {
  const section = block(title, lead, [], seats);
  section.classList.add('md');
  for (const line of String(md ?? '').split('\n')) {
    const text = line.trim();
    if (!text) continue;
    const sum = text.match(/^\*([^*]+):\* (.+)$/);
    const head = text.match(/^\*\*([^*]+)\*\*$/);
    const label = text.match(/^\*\*([^*]+:)\*\* (.+)$/);
    if (head) { section.append(make('h4', '', head[1])); continue; }
    const p = make('p', sum ? 'md__sum' : '', '');
    if (sum || label) p.append(make('b', '', `${(sum ?? label)[1]}${sum ? ':' : ''} `), (sum ?? label)[2]);
    else p.textContent = text;
    section.append(p);
  }
  return section;
}
// the rewritten text of a chapter for number n, and the chapter's new name
const rwText = (texts, id, n) => texts.rw?.[id]?.texts?.[n];
const nameOf = (c, texts) => texts?.rw?.[c.id]?.name || c.name;
// a titled block that holds a list
// famous people: a round portrait where a free picture exists, then the name and the story
function peopleBlock(title, people, texts) {
  const section = block(title, '', []);
  const photo = (p) => texts.photos?.[p.name];
  const told = people.some((p) => p.story);
  const list = make('div', told ? 'lives' : 'faces', '');
  // with stories everyone is a row of the same column; without, portraits first and names after
  for (const p of told ? people : people.filter(photo)) {
    const face = make('figure', told ? 'life' : 'face', '');
    if (photo(p)) {
      const img = new Image();
      img.src = asset(`famous/${photo(p)}.webp`); img.alt = p.name; img.loading = 'lazy'; img.decoding = 'async';
      face.append(img);
    }
    face.append(make('b', '', p.name), make('small', '', told ? `${p.who} · ${p.born.split('-').reverse().join('.')}` : p.who));
    if (p.story) face.append(make('p', '', p.story));
    list.append(face);
  }
  if (list.children.length) section.append(list);
  const rest = told ? [] : people.filter((p) => !photo(p));
  if (rest.length) {
    const ul = make('ul', 'famous', '');
    for (const p of rest) {
      const li = make('li', '', '');
      li.append(make('b', '', p.name), make('span', '', p.born.split('-').reverse().join('.')), make('small', '', p.who));
      ul.append(li);
    }
    section.append(ul);
  }
  return section;
}
function listBlock(title, items, cls = 'reading__list') {
  const section = block(title, '', []);
  const ul = make('ul', cls, '');
  ul.append(...items);
  section.append(ul);
  return section;
}
const bullets = (title, items) => listBlock(title, (items ?? []).map((text) => make('li', '', text)));
const fieldRows = (entry, fields = FIELDS) => fields.map(([field, label]) => [label, entry[field]]);
const pairBlock = (x, y, pair, rows = PAIR_ROWS, lead = '', seats = null) => block(
  `${x} + ${y} · ${pairName(TALENTS[x].name, TALENTS[y].name)}`, lead,
  [['', pair.together], ...rows.map(([field, label]) => [label, pair[field]])], seats);

// The karmic tail, the three numbers of the bottom line from the centre outwards,
// written as it is known (9-9-18); its name, and a short reading of it.
const tailCode = (m) => TAIL_SEATS.map((key) => valueAt(m, key)).join('-');
function tailBlock(m, texts) {
  const code = tailCode(m);
  const tail = texts.tails?.tails?.[code];
  if (!tail) return null;
  // the rewritten tail gives its short summary here; the full text is in its own stop
  const shown = code.split('-').reverse().join('-');
  const name = texts.rw?.['karmic-tails']?.names?.[code] ?? tail.name;
  const summary = rwText(texts, 'karmic-tails', code)?.match(/^\*Товчхондоо:\* (.+)$/m)?.[1];
  const section = block(`Үйлийн үрийн гурван тоо ${shown} · ${name}`, 'Доод шугамын гурван тоо хамтдаа',
    summary ? [['', summary]] : [['', tail.present], ['Зөвлөгөө', tail.step]], TAIL_SEATS);
  const open = make('button', 'chapter__open', 'Бүтнээр нь унших');
  open.type = 'button';
  open.addEventListener('click', () => goTo(ROUTE.find((stop) => stop.kind === 'tail')));
  section.append(open);
  return section;
}

// ── what a reading opens (owner, 2026-12-02 and 2026-12-08): 0 the amin too (its
// portrait and the famous people with it), 1 «Таны тайлал», the reader themself, 2 VIP,
// their lineage and destiny with a day and time booked through the admin. A stop is
// opened by the stage it stands in, so nothing is half open. Until QPay's QR is
// connected the «Төлбөр төлөх» button simply opens the stage; the real payment check
// replaces pay() then.
let tier = 0;
let vipTier = 0;
// the couple's reading is part of the paid reading (owner, 2026-12-03)
const stopNeed = (stop) => (mode === 'couple' ? 1 : stop.need ?? 0);
let gateTexts = null;
// the stops this reader has: the two ages are read only where the ring gives them
const has = (stop, texts) => {
  if (stop.kind === 'age') return Boolean(currentAge(person.m));
  if (stop.kind === 'agenext') { const next = nextAge(person.m); return Boolean(next && rwText(texts, 'age-next', next.value)); }
  return true;
};
const topicsOf = (stage, texts) => stage.topics.map((topic) => ({ ...topic, stops: topic.stops.filter((stop) => has(stop, texts)) }))
  .filter((topic) => topic.stops.length);
// the reader's own figures behind a topic: every number its stops read, once
function topicCards(topic, texts, most, big = false) {
  const seen = [];
  for (const stop of topic.stops) for (const n of numbersOf(stopLabel(stop, texts)[1])) if (!seen.includes(n)) seen.push(n);
  return cards(seen.join(' '), most, big);
}
const LOCK = '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.2"/><path d="M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2"/></svg>';
const lockIcon = () => { const i = make('i', 'lockmark', ''); i.innerHTML = LOCK; return i; };
// The way into the closed stages (owner, 2026-12-02): what each stage opens for this
// reader, topic by topic with their own figures, so nothing about it is left to guess.
// The upper stage holds the lower one whole, and says so in its first line.
function gate(level) {
  const el = make('section', 'gate', '');
  el.append(make('p', 'tag', 'Тайллын багцууд'),
    make('p', 'gate__lead', 'Амин тоо үнэгүй. Таны тайлал таны өөрийн тухай, VIP таны удам, хувь тавилангийн тухай.'));
  if (account.ready().signup) el.append(accountLine());
  const packs = make('div', 'gate__packs', '');
  for (const stage of STAGES.filter((s) => s.tier > tier)) {
    const pack = make('div', `pack${stage.tier === level ? ' pack--here' : ''}`, '');
    pack.append(make('h3', '', stage.name), make('b', 'pack__price', PRICE[stage.tier] ?? 'Цаг авна'));
    const list = make('ul', 'pack__topics', '');
    if (stage.tier === 2 && tier < 1) list.append(make('li', 'all', 'Таны тайлал бүхэлдээ'));
    for (const topic of topicsOf(stage, gateTexts)) {
      const li = make('li', '', '');
      li.append(topicCards(topic, gateTexts, 3), make('span', '', topic.say ?? topic.name));
      if (topic.stops.length > 1) li.append(make('small', '', `${topic.stops.length} бүлэг`));
      list.append(li);
    }
    pack.append(list);
    const button = make('button', 'cta cta--small', stage.tier === 2 ? 'Цаг авах' : 'Төлбөр төлөх');
    button.type = 'button';
    // FOR NOW (owner, 2026-12-03, while the texts are being checked): «Цаг авах» opens
    // the VIP reading at once. It is to lead to the booking instead:
    //   closeOffer(); goTo(ROUTE.find((stop) => stop.kind === 'booking'));
    button.addEventListener('click', () => pay(stage.tier));
    pack.append(button);
    packs.append(pack);
  }
  el.append(packs);
  return el;
}

// ── VIP booking (deploy/booking/server.py behind /api/). Since the accounts (owner,
// 2026-12-19) a booking belongs to the signed-in reader: no code to keep, the name and
// birth date come from the account, and the reader sees it from any device. The reader
// picks a day from the next two weeks and a free hour; one open booking at a time.
const BOOKING_STATUS = {
  new: 'Хүлээгдэж байна', confirmed: 'Баталгаажсан', moved: 'Өөр цаг санал болгосон', declined: 'Цуцлагдсан',
  done: 'Уулзалт болсон', cancelled: 'Та цуцалсан',
};
const OPEN_BOOKING = ['new', 'confirmed', 'moved'];
const WEEKDAY = ['Ням', 'Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба'];
const myCodes = () => { try { return JSON.parse(localStorage.getItem('bookings') ?? '[]'); } catch { return []; } };
const dayText = (day) => day.split('-').reverse().join('.');
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayLong = (day) => { const d = new Date(`${day}T12:00`); return `${day.replace(/-/g, '.')}, ${WEEKDAY[d.getDay()]}`; };
function field(label, input) {
  const wrap = make('label', 'book-field', '');
  wrap.append(make('span', '', label), input);
  return wrap;
}
function bookingBlocks() {
  const box = make('section', 'chapter booking', '');
  box.append(make('p', 'booking__wait', 'Ачаалж байна…'));
  drawBooking(box);
  return [box];
}
async function drawBooking(box) {
  await accountReady;
  const accounts = account.ready().signup;
  if (accounts && !account.signedIn()) {
    box.replaceChildren(make('p', 'booking__lead', 'Цаг захиалахын тулд бүртгэлээрээ нэвтэрнэ үү.'));
    return;
  }
  const { status, data } = accounts ? await account.call('my/bookings') : { status: 0, data: [] };
  const mine = status === 200 ? data : [];
  const open = mine.find((b) => OPEN_BOOKING.includes(b.status));
  box.replaceChildren();
  if (open) { box.append(...bookedCard(open, box)); return; }
  box.append(...picker(box));
  const past = mine.filter((b) => !OPEN_BOOKING.includes(b.status)).slice(0, 3);
  if (past.length) {
    const list = make('ul', 'booking__past', '');
    for (const b of past) list.append(make('li', '', `${dayText(b.day)} · ${b.time} · ${BOOKING_STATUS[b.status] ?? b.status}`));
    box.append(make('p', 'booking__label', 'Өмнөх захиалгууд'), list);
  }
  // a booking made before the accounts, kept in this browser by its code
  for (const code of myCodes()) {
    fetch(`/api/bookings/${code}`).then((r) => (r.ok ? r.json() : null)).then((b) => {
      if (b && OPEN_BOOKING.includes(b.status)) box.append(make('p', 'booking__old', `Өмнөх захиалга ${code}: ${dayText(b.day)}, ${b.time} · ${BOOKING_STATUS[b.status]}`));
    }).catch(() => {});
  }
}
// the reader's open booking: when, what the admin said, and the way to call it off
function bookedCard(b, box) {
  const card = make('div', `booking__card is-${b.status}`, '');
  card.append(make('span', 'booking__pill', BOOKING_STATUS[b.status] ?? b.status), make('p', 'booking__when', dayLong(b.day)), make('p', 'booking__hour', b.time));
  const say = { new: 'Админ таны захиалгыг удахгүй баталгаажуулна. Хариу энд гарна.', confirmed: 'Таны уулзалт баталгаажлаа. Тогтсон цагтаа ирээрэй.', moved: 'Админ дээрх цагийг санал болгосон. Тохирохгүй бол цуцлаад өөр цаг захиална уу.' };
  card.append(make('p', 'booking__say', say[b.status] ?? ''));
  if (b.reply) card.append(make('p', 'booking__reply', b.reply));
  if (b.note) card.append(make('p', 'booking__note', `Таны асуулт: ${b.note}`));
  const off = make('button', 'textbtn booking__off', 'Захиалгаа цуцлах');
  off.type = 'button';
  off.addEventListener('click', async () => {
    if (off.dataset.sure !== '1') { off.dataset.sure = '1'; off.textContent = 'Цуцлах уу? Дахин дарж баталгаажуулна уу'; return; }
    off.disabled = true;
    await account.call(`my/bookings/${b.code}/cancel`, {});
    drawBooking(box);
  });
  card.append(off);
  return [make('h3', '', 'Таны уулзалт'), card];
}
// a day from the next fourteen, then a free hour, then an optional question
function picker(box) {
  // the part's own heading already says «Уулзах цаг захиалах»
  const out = [make('p', 'booking__lead', 'Мэргэжлийн хүн таны матрицыг бүтнээр нь уншиж, биечлэн зөвлөгөө өгнө. Өдөр, цагаа сонгоход админ баталгаажуулна.')];
  let day = ''; let hour = '';
  const days = make('div', 'booking__days', '');
  const hours = make('div', 'booking__hours', '');
  const chosen = make('p', 'booking__chosen', '');
  const error = make('p', 'birth__error', '');
  const send = make('button', 'btn booking__send', 'Цаг захиалах');
  send.type = 'button';
  const ready = () => {
    send.classList.toggle('wait', !(day && hour));
    chosen.textContent = day && hour ? `${dayLong(day)} · ${hour}` : day ? `${dayLong(day)} · цагаа сонгоно уу` : 'Өдрөө сонгоно уу';
  };
  const showHours = async () => {
    hours.replaceChildren(make('span', 'booking__wait', 'Сул цагийг шалгаж байна…'));
    const r = await fetch(`/api/slots?day=${day}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const all = r?.hours ?? Array.from({ length: 9 }, (_, k) => `${10 + k}:00`);
    hours.replaceChildren(...all.map((h) => {
      const b = make('button', 'booking__chip', h);
      b.type = 'button';
      if (r?.taken.includes(h)) { b.disabled = true; b.title = 'Захиалагдсан'; }
      b.setAttribute('aria-pressed', String(h === hour));
      b.addEventListener('click', () => { hour = h; for (const c of hours.children) c.setAttribute('aria-pressed', String(c === b)); ready(); });
      return b;
    }));
    if (r?.taken.includes(hour)) hour = '';
    ready();
  };
  const start = new Date();
  for (let k = 1; k <= 14; k += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k);
    const iso = isoDay(d);
    const b = make('button', 'booking__day', '');
    b.type = 'button';
    const wd = make('small', '', '');
    wd.append(make('span', 'wd', WEEKDAY[d.getDay()]), make('span', 'wd-s', WEEKDAY[d.getDay()].slice(0, 2)));
    b.append(wd, make('b', '', String(d.getDate())), make('small', '', `${d.getMonth() + 1}-р сар`));
    b.setAttribute('aria-label', `${d.getMonth() + 1}-р сарын ${d.getDate()}, ${WEEKDAY[d.getDay()]}`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { day = iso; for (const c of days.children) c.setAttribute('aria-pressed', String(c === b)); showHours(); });
    days.append(b);
  }
  hours.append(make('span', 'booking__wait', 'Эхлээд өдрөө сонгоно уу.'));
  const note = Object.assign(document.createElement('textarea'), { rows: 3, maxLength: 500, placeholder: 'Юуны талаар ярилцмаар байгаагаа товч бичээрэй' });
  send.addEventListener('click', async () => {
    if (!day) { error.textContent = 'Өдрөө сонгоно уу.'; return; }
    if (!hour) { error.textContent = 'Цагаа сонгоно уу.'; return; }
    send.disabled = true; error.textContent = '';
    const body = { day, time: hour, note: note.value, name: who.name, birth: person.birth, gender: person.gender };
    const { status, data } = await account.call('bookings', body);
    send.disabled = false;
    if (status === 409 && data.error === 'taken') { error.textContent = 'Энэ цагийг саяхан өөр хүн захиаллаа. Өөр цаг сонгоно уу.'; hour = ''; showHours(); return; }
    if (status === 409) { drawBooking(box); return; }
    if (status === 401) { error.textContent = 'Дахин нэвтэрнэ үү.'; return; }
    if (status !== 201) { error.textContent = 'Захиалга илгээгдсэнгүй. Дахин оролдоно уу.'; return; }
    drawBooking(box);
  });
  out.push(make('p', 'booking__label', 'Өдөр'), days, make('p', 'booking__label', 'Цаг'), hours,
    field('Асуух зүйл (заавал биш)', note), chosen, error, send);
  ready();
  return out;
}

// the name of a stop in the contents, and the numbers it reads
function stopLabel(stop, texts) {
  const m = subject();
  const numbers = (keys) => keys.map((key) => valueAt(m, key)).join(' · ');
  if (stop.kind === 'compat') return ['Амин тоогоор тохирол', `${couple.a} + ${couple.b}`];
  if (stop.kind === 'zone') return [texts.zones[stop.id]?.name ?? stop.zone.name, numbers(stop.zone.at)];
  if (stop.kind === 'portrait') return [person.portrait?.title ?? 'Хөрөг', String(m.points.centre)];
  if (stop.kind === 'topic') return [stop.name, ''];
  if (stop.kind === 'door') return ['Хосын зурхай', ''];
  if (stop.kind === 'decade') return [POINT_MEANINGS[stop.key].word, String(valueAt(m, stop.key))];
  if (stop.kind === 'agenext') return [texts.rw?.['age-next']?.name || chapterOf('age-next').name, String(nextAge(m)?.value ?? '')];
  if (stop.kind === 'link') return [texts.links[stop.id]?.name ?? stop.id, String(m[stop.prop].value)];
  if (stop.kind === 'pair') return [`${POINT_NAMES[stop.seats[0]]} ба ${POINT_NAMES[stop.seats[1]].toLowerCase()}`, numbers(stop.seats).replace(' · ', ' + ')];
  if (stop.kind === 'famous') return [texts.famous?.title ?? 'Алдартнууд', ''];
  if (stop.kind === 'booking') return ['Уулзах цаг захиалах', ''];
  const name = nameOf(chapterOf(stop.id), texts);
  if (stop.kind === 'one') return [name, String(valueAt(m, stop.key))];
  if (stop.kind === 'age') return [name, String(currentAge(m)?.value ?? '')];
  if (stop.kind === 'tail') return [name, tailCode(m).split('-').reverse().join('-')];
  return [name, numbers(stop.seats)];
}

// what one stop says: [kicker, title, blocks]
function stopContent(stop, texts) {
  const m = subject();
  if (mode === 'couple') return coupleContent(stop, texts);
  const c = chapterOf(stop.id);
  if (stop.kind === 'tail') {
    // keyed from the centre outwards, read from the outside in
    const values = stop.seats.map((key) => valueAt(m, key));
    const code = values.join('-');
    const tail = texts.tails?.tails?.[code];
    const all = texts.tailsDeep?.texts?.[code];
    const deep = all ? { ...all.neutral, ...(person.gender ? all[person.gender] : {}) } : null;
    const out = [para(c.asks, 'reading__ask')];
    const rewritten = rwText(texts, c.id, code);
    if (rewritten) {
      const name = texts.rw[c.id].names?.[code] ?? tail?.name ?? c.name;
      out.push(mdBlock(`${[...values].reverse().join(' ')} · ${name}`, '', rewritten, stop.seats));
      if (texts.tailFamous?.length) out.push(peopleBlock('Ижил хослолтой алдартнууд', texts.tailFamous, texts));
      return [nameOf(c, texts), `${[...values].reverse().join('-')} · ${name}`, out];
    }
    if (deep?.headline) out.push(para(deep.headline, 'blessing'));
    if (tail) out.push(block('Товчхондоо', '', fieldRows(tail, TAIL_FIELDS)));
    if (deep) {
      out.push(block('Гурван тоо хамтдаа', '', paragraphs(deep.numbers)));
      out.push(block('Өнгөрсөн төрөл', '', (deep.past ?? []).map((line) => ['', line])));
      out.push(block('Бага нас, төрсөн гэр бүл', '', paragraphs(deep.childhood)));
      out.push(block('Одоо, таны амьдралд', '', [['Хайр, хань', deep.present?.love], ['Ажил, мөнгө', deep.present?.work_money],
        ['Гэр бүл, ураг төрөл', deep.present?.family], ['Бие, эрч хүч', deep.present?.body]]));
      out.push(bullets('Энэ гурван тоо таны амьдралд идэвхтэй байгаагийн шинж', deep.signs));
      out.push(block('Ирээдүй', '', [['Сургамжаа ойлгоогүй үед', deep.future_unworked], ['Сургамжаа давж гарсан үед', deep.future_worked]]));
      out.push(bullets('Чөлөөлөх алхмууд', deep.steps));
    }
    return [c.name, `${code} · ${tail?.name ?? c.name}`, out];
  }
  if (stop.kind === 'many') {
    // every number once, with the places where it stands; then the numbers two at a time
    const where = new Map();
    for (const key of c.at) {
      const n = valueAt(m, key);
      where.set(n, [...(where.get(n) ?? []), key]);
    }
    const names = (keys) => keys.map(placeName).join(' · ');
    const written = texts.chapters[c.id] ?? {};
    const out = [para(c.asks, 'reading__ask')];
    for (const [n, keys] of where) {
      const rewritten = rwText(texts, c.id, n);
      if (rewritten) out.push(mdBlock(numberName(n), names(keys), rewritten, keys));
      else if (written[n]) out.push(block(numberName(n), names(keys), fieldRows(written[n]), keys));
    }
    // each pair of numbers says where both stand, and lights both places as it is read
    const distinct = [...where.keys()].sort((a, b) => a - b);
    distinct.forEach((a, i) => distinct.slice(i + 1).forEach((b) => {
      const pair = texts.own[c.id]?.[`${a}-${b}`] ?? texts.generic[a]?.[b];
      if (pair) out.push(pairBlock(a, b, pair, PAIR_ROWS, `${a}: ${names(where.get(a))} ба ${b}: ${names(where.get(b))}`, [...where.get(a), ...where.get(b)]));
    }));
    // a chapter that reads the bottom line also reads its three numbers together
    if (c.at.some((key) => TAIL_SEATS.includes(key))) {
      const tail = tailBlock(m, texts);
      if (tail) out.push(tail);
    }
    return [partOf(c.id), nameOf(c, texts), out];
  }
  if (stop.kind === 'career') {
    const [talent, money] = stop.seats.map((key) => valueAt(m, key));
    const own = texts.rw?.career;
    const pair = own?.pairs?.[`${talent}-${money}`] ?? texts.career?.pairs?.[`${talent}-${money}`];
    const out = [para(c.asks, 'reading__ask')];
    if (pair) {
      out.push(para(pair.summary), bullets('Тохирох ажил мэргэжил', pair.professions), bullets('Таны ажлын чадварууд', pair.skills));
      if (pair.environment) out.push(block('Танд тохирох ажлын орчин', '', [['', pair.environment]]));
      if (pair.avoid) out.push(block('Болгоомжлох зүйл', '', [['', pair.avoid]]));
      const strong = m.dominant?.values?.[0];
      const accent = strong && (own?.accents?.[strong] ?? texts.career?.accents?.[strong]);
      if (accent) out.push(block(`Таны хамгийн хүчтэй эрчим ${numberName(strong)} ажилд тань`, '', [['', accent]]));
    }
    return [`Авьяас ${talent} · мөнгөний цэг ${money}`, c.name, out];
  }
  if (stop.kind === 'age') {
    // the age the person is in now
    const now = currentAge(m);
    if (!now) return [partOf(c.id), nameOf(c, texts), []];
    const rewritten = rwText(texts, 'age-now', now.value);
    const entry = texts.chapters['age-now']?.[now.value];
    return [partOf(c.id), nameOf(c, texts), [rewritten ? mdBlock(numberName(now.value), `Одоо ${now.years} настай`, rewritten)
      : block(numberName(now.value), '', entry ? fieldRows(entry) : [['', TALENTS[now.value].text]])]];
  }
  if (stop.kind === 'agenext') {
    // the task the seven generations left, from the age it applies (owner, 2026-12-02)
    const next = nextAge(m);
    const task = next && rwText(texts, 'age-next', next.value);
    if (!task) return [partOf(c.id), nameOf(c, texts), []];
    const from = String(next.from).replace('.', ',');
    return [partOf(c.id), nameOf(c, texts), [mdBlock(numberName(next.value), `${from} наснаас эхэлнэ`, task)]];
  }
  if (stop.kind === 'decade') {
    // The decade that begins at an outer point. The rewritten text speaks of adult
    // life, so childhood (0 and 10) keeps its own age text where one is written.
    const n = valueAt(m, stop.key);
    const age = POINT_AGES[stop.key];
    const aged = texts.chapters['decades-age']?.[age]?.[n];
    const rewritten = age < 20 && aged ? null : rwText(texts, 'decades', n);
    const word = POINT_MEANINGS[stop.key].word;
    if (rewritten) return [stop.group, word, [mdBlock(numberName(n), '', rewritten)]];
    return [stop.group, word, [aged ? block(numberName(n), aged.title, [['', aged.text], ['Энэ арван жилийн сургамж', aged.lesson]])
      : block(numberName(n), '', [['', TALENTS[n].text]])]];
  }
  if (stop.kind === 'door') {
    const go = make('button', 'chapter__open', 'Хосын зурхай нээх');
    go.type = 'button';
    go.addEventListener('click', askPartner);
    return ['', 'Хосын зурхай', [para('Хосынхоо төрсөн өдрийг оруулж, та хоёрын матриц, тохирлыг уншаарай.'), go]];
  }
  if (stop.kind === 'one') {
    const n = valueAt(m, stop.key);
    const entry = texts.chapters[c.id]?.[n];
    const rewritten = rwText(texts, c.id, n);
    return [partOf(c.id), nameOf(c, texts), rewritten ? [mdBlock(numberName(n), '', rewritten)] : [para(c.asks, 'reading__ask'),
      block(numberName(n), '', entry ? fieldRows(entry) : [['', TALENTS[n].text]])]];
  }
  if (stop.kind === 'booking') return ['VIP уулзалт', 'Уулзах цаг захиалах', bookingBlocks()];
  if (stop.kind === 'famous') {
    const n = m.points.centre;
    const people = texts.famous?.texts?.[n] ?? [];
    const out = [para(`Эдгээр алдартан тантай ижил ${numberName(n)} амин тоотой. Нэг эрчим хүн бүрд өөр замаар илэрдэг ч тэдний амьдралаас өөрийнхөө хүчийг таньж болно.`)];
    for (const [region, title] of [['mongolia', 'Монгол'], ['world', 'Дэлхий']]) {
      const group = people.filter((p) => p.region === region);
      if (!group.length) continue;
      out.push(peopleBlock(title, group, texts));
    }
    return [numberName(n), texts.famous?.title ?? 'Алдартнууд', out];
  }
  if (stop.kind === 'portrait') {
    const entry = person.portrait;
    const n = m.points.centre;
    // what the energy means comes first, then the person's own portrait
    const rewritten = rwText(texts, 'amin', n);
    if (rewritten) return [`Таны амин тоо · ${numberName(n)}`, entry?.title ?? TALENTS[n].name, [mdBlock(FIGURES[n].name, person.keywords.join(' · '), rewritten, ['centre'])]];
    const meaning = block('Энэ эрчим юуг илэрхийлдэг вэ?', person.keywords.join(' · '), [['', TALENTS[n].text], ...person.character.map((text) => ['', text])]);
    if (!entry) return [`Таны амин тоо ${n}`, TALENTS[n].name, [meaning]];
    const out = [meaning, block('Таны амьдралд хэрхэн илэрдэг вэ?', '', (entry.who ?? []).map((text) => ['', text]))];
    if (entry.greatness?.length) out.push(block('Таны хүрч болох дээд боломж', '', entry.greatness.map((text) => ['', text])));
    if (entry.path) out.push(block('Дээд боломжоо хэрэгжүүлэх зам', '', [['', entry.path]]));
    if (entry.blessing) out.push(make('p', 'blessing', entry.blessing));
    return [`Таны хөрөг · ${numberName(n)}`, entry.title, out];
  }
  if (stop.kind === 'link') {
    const file = texts.links[stop.id];
    const base = m[stop.prop].value;
    const detail = m[stop.prop].detail?.value;
    const blocks = [];
    if (file?.texts?.[base]) blocks.push(block(numberName(base), 'Үндсэн тоо', LINK_FIELDS.map(([field, label]) => [label, file.texts[base][field]])));
    if (detail && file?.texts?.[detail]?.deeper) blocks.push(block(numberName(detail), 'Дэлгэрэнгүй тоо', [['Далд давхарга', file.texts[detail].deeper]]));
    return [`Холбоос · ${stop.seats.map((key) => POINT_AGES[key]).join(' ба ')} нас`, file?.name ?? '', blocks];
  }
  const [p, q] = stop.seats;
  const [x, y] = [valueAt(m, p), valueAt(m, q)];
  const fitted = texts.own[stop.id]?.[`${x}-${y}`];
  const pair = fitted ?? texts.generic[Math.min(x, y)]?.[Math.max(x, y)];
  const rows = (fitted && PAIR_ROWS_BY_CONTEXT[stop.id]) || PAIR_ROWS;
  const blocks = pair ? [pairBlock(x, y, pair, rows)] : [];
  return ['Хослол', `${POINT_NAMES[p]} ба ${POINT_NAMES[q].toLowerCase()}`, blocks];
}

let mode = 'person';
let couple = null; // { m, a, b, names, texts }
const AREAS = [['love', 'Хайр дурлал'], ['family', 'Гэр бүл'], ['business', 'Бизнесийн түнш'], ['friendship', 'Нөхөрлөл'], ['money', 'Мөнгө']];
const PURPOSE_SEATS = {
  'purposes.father': ['tl', 'br'], 'purposes.mother': ['tr', 'bl'],
  'purposes.personal': ['left', 'top', 'right', 'bottom'], 'purposes.social': CORNERS, 'purposes.spiritual': AROUND,
};
const COUPLE_ROUTE = [
  { kind: 'compat', id: 'compat', seats: [], group: 'Амин тоогоор тохирол' },
  ...COUPLE_PARTS.flatMap((part) => part.zones.map((zone) => {
    const seats = [...new Set(zone.at.flatMap((key) => PURPOSE_SEATS[key] ?? [key]))];
    return { kind: 'zone', id: zone.id, zone, seats, group: part.title, beam: seats.length === 2 || seats.length === 3 ? seats : null };
  })),
];
const route = () => (mode === 'couple' ? COUPLE_ROUTE : ROUTE);
const subject = () => (mode === 'couple' ? couple.m : person.m);
function loadCoupleTexts(a, b) {
  const get = (path) => fetch(textUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  return (async () => {
    const [zones, tails, compat] = await Promise.all([
      Promise.all(COUPLE_ZONE_IDS.map((id) => get(`couple/${id}`).then((d) => [id, d]))).then(Object.fromEntries),
      Promise.all(COUPLE_TAIL_FILES.map((f) => get(`couple/tails/${f}`))).then((files) => Object.assign({}, ...files.map((f) => f?.tails ?? {}))),
      get(`compat/${Math.min(a, b)}-${Math.max(a, b)}`),
    ]);
    return { zones, tails, compat };
  })();
}
function coupleContent(stop, texts) {
  const { m, a, b } = couple;
  if (stop.kind === 'compat') {
    const text = texts.compat;
    const title = `${TALENTS[a].name} + ${TALENTS[b].name}`;
    if (!text) return [`Амин тоо ${a} + ${b}`, title, [para(`${a} ба ${b} амин тооны тохирлын тайлбар бичигдэж байна.`)]];
    const scores = make('ul', 'scores', '');
    for (const [key, name] of AREAS) {
      const score = text[key]?.score ?? 0;
      const li = make('li', '', '');
      const bar = make('i', '', '');
      const fill = make('b', '', '');
      fill.style.width = `${score * 20}%`;
      bar.append(fill);
      li.append(make('span', '', name), bar, make('small', '', `${score}/5`));
      scores.append(li);
    }
    return [`Амин тоо ${a} + ${b}`, title, [
      para(text.headline, 'blessing'), scores, ...paragraphs(text.overview).map(([, line]) => para(line)),
      ...AREAS.filter(([key]) => text[key]).map(([key, name]) => block(name, '', paragraphs(text[key].text))),
      bullets('Юугаараа сайн зохицдог', text.strengths), bullets('Хаана мөргөлддөг', text.tensions),
      block('Зөвлөгөө', '', paragraphs(text.advice)),
    ]];
  }
  const { zone } = stop;
  const file = texts.zones[zone.id];
  const values = zone.at.map((key) => valueAt(m, key));
  const out = [para(file?.asks ?? '', 'reading__ask')];
  // the three numbers of the bottom line are also read as one story
  if (zone.id === 'couple-tail') {
    const code = [...values].reverse().join('-');
    const combo = texts.tails[code];
    if (combo) out.push(block(combo.name, `Гурван тоо хамтдаа · ${code}`, [['', combo.story], ...fieldRows(combo, COUPLE_TAIL_FIELDS)]));
  }
  const seen = new Set();
  values.forEach((n, k) => {
    if (!n || seen.has(n)) return;
    seen.add(n);
    const entry = file?.texts?.[n];
    out.push(block(numberName(n), zone.at.length > 1 ? COUPLE_WHERE[zone.at[k]] ?? '' : '',
      entry ? [...fieldRows(entry, COUPLE_FIELDS), ['', entry.more]] : [['', TALENTS[n].text]]));
  });
  return [stop.group, file?.name ?? zone.name, out];
}


// ── the matrix as a drawing: eight seats on the rim, two more on each line towards
// the centre, the amin too in the middle, and the three seats of love and money
const ANGLE = { left: 180, tl: 225, top: 270, tr: 315, right: 0, br: 45, bottom: 90, bl: 135 };
const R = 400;
const polar = (deg, r) => [Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r];
const f1 = (n) => Math.round(n * 10) / 10;
const SEAT = { centre: [0, 0] };
for (const key of AROUND) {
  SEAT[key] = polar(ANGLE[key], R);
  SEAT[`${key}.mid`] = polar(ANGLE[key], R * 0.77);
  SEAT[`${key}.inner`] = polar(ANGLE[key], R * 0.58);
}
{
  const [from, to] = [SEAT['bottom.inner'], SEAT['right.inner']];
  const along = (t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  SEAT['loveMoney.love'] = along(0.25); SEAT['loveMoney.mid'] = along(0.5); SEAT['loveMoney.money'] = along(0.75);
}
let drawn = 0;
const RING = Object.keys(ANGLE).sort((a, b) => ANGLE[a] - ANGLE[b]);
// the same dust on every visit: a counter that gives the same numbers each time
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// The matrix is a chart of light standing in the film's ring of stars: gold lines in three
// weights, a rayed star where a line meets the rim, ringed seats, star dust that lies
// unevenly along the lines and gathers before the lines are drawn, and a light that runs
// from the heart to the place being read. Light is a wider, fainter stroke under a line,
// never a blur, so a phone repaints it cheaply.
// `m` gives the numbers; without it the seats stand empty. `still` leaves out the drawing-in.
function drawMatrix(svg, m, { still = false } = {}) {
  drawn += 1;
  svg.classList.toggle('still', still);
  svg.setAttribute('viewBox', '-500 -500 1000 1000');
  const id = `m${drawn}`;
  const rnd = seeded(20261208);
  const bell = () => rnd() + rnd() + rnd() + rnd() - 2;
  const pt = (key) => SEAT[key].map(f1).join(' ');
  // a ray of light: bright at its foot, gone at its tip
  const ray = (deg, from, len, w) => `<path d="M${from} ${-w}L${from + len} 0L${from} ${w}Z" fill="url(#${id}ray)" transform="rotate(${f1(deg)})"/>`;
  let h = `<defs>
    <radialGradient id="${id}aura"><stop offset=".7" stop-color="#f0d48c" stop-opacity="0"/><stop offset=".851" stop-color="#f0d48c" stop-opacity=".3"/><stop offset=".97" stop-color="#f0d48c" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}core"><stop offset="0" stop-color="#fff6dc" stop-opacity=".9"/><stop offset=".25" stop-color="#f1d892" stop-opacity=".42"/><stop offset="1" stop-color="#e3cf9a" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}orb"><stop offset="0" stop-color="#211d44"/><stop offset="1" stop-color="#08070f"/></radialGradient>
    <linearGradient id="${id}ray" x1="0" x2="1"><stop offset="0" stop-color="#fff3cf"/><stop offset="1" stop-color="#e3cf9a" stop-opacity="0"/></linearGradient>
  </defs>`;
  h += `<circle class="aura" r="470" fill="url(#${id}aura)"/><circle class="core" r="230" fill="url(#${id}core)"/>`;

  // the fine geometry behind: the star of eight, and the rings the inner seats stand on
  const star = RING.map((key, i) => `M${pt(key)}L${pt(RING[(i + 3) % 8])}`).join('');
  h += `<path class="hl" d="${star}"/><circle class="hl dots" r="${f1(R * 0.77)}"/><circle class="hl" r="${f1(R * 0.58)}"/><circle class="hl" r="96"/>`;

  // star dust, thick in places and thin in others: along the rim, along the lines, a little
  // inside. It comes in three drifts that turn and close in, and the lines are drawn over it.
  const drifts = ['', '', ''];
  let dots = 0;
  const dot = (x, y, big = 1) => {
    const u = rnd();
    drifts[dots % 3] += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${(0.5 + 1.5 * u * u * u * big).toFixed(2)}" opacity="${(0.25 + 0.7 * rnd()).toFixed(2)}"/>`;
    dots += 1;
  };
  for (let i = 0; i < 900; i += 1) {
    const a = rnd() * Math.PI * 2;
    const thick = 0.18 + 0.82 * (Math.sin(3 * a + 1.3) * 0.5 + 0.5) * (Math.sin(5 * a + 0.4) * 0.5 + 0.5);
    if (rnd() > thick) continue;
    const r = R + bell() * 18;
    dot(Math.cos(a) * r, Math.sin(a) * r);
  }
  const strewn = (a, b, count, wide) => {
    const [x1, y1] = SEAT[a]; const [x2, y2] = SEAT[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    for (let i = 0; i < count; i += 1) {
      const t = rnd(); const off = bell() * wide;
      dot(x1 + (x2 - x1) * t - ((y2 - y1) / len) * off, y1 + (y2 - y1) * t + ((x2 - x1) / len) * off);
    }
  };
  RING.forEach((key, i) => { strewn(key, RING[(i + 2) % 8], 30, 7); strewn('centre', key, 18, 5); });
  for (let i = 0; i < 60; i += 1) { const a = rnd() * Math.PI * 2; const r = Math.sqrt(rnd()) * 385; dot(Math.cos(a) * r, Math.sin(a) * r, 0.4); }
  h += `<g class="dust"><g style="--turn:-16deg;--size:1.24;--d:.1s">${drifts[0]}</g><g style="--turn:12deg;--size:.82;--d:.35s">${drifts[1]}</g><g style="--turn:-7deg;--size:1.12;--d:.6s">${drifts[2]}</g></g>`;

  // the lines themselves: light under each, then the line
  const square = (keys) => `M${keys.map(pt).join('L')}Z`;
  const sq1 = square(['left', 'top', 'right', 'bottom']); const sq2 = square(CORNERS);
  h += `<g class="gl">${['w1', 'w2'].map((w) => `<circle class="${w}" r="${R}"/><path class="${w}" d="${sq1}"/><path class="${w}" d="${sq2}"/>`).join('')}</g>`;
  h += `<circle class="ln rim" r="${R}" pathLength="1" transform="rotate(180)" style="--d:.6s"/><circle class="rim2" r="452"/>`;
  h += `<path class="ln sq" pathLength="1" style="--d:1s" d="${sq1}"/><path class="ln sq" pathLength="1" style="--d:1.3s" d="${sq2}"/>`;
  [['left', 'right'], ['top', 'bottom'], ['tl', 'br'], ['tr', 'bl']].forEach(([a, b], i) => {
    h += `<path class="ln thin" pathLength="1" style="--d:${1.7 + i * 0.12}s" d="M${pt(a)}L${pt(b)}"/>`;
  });
  h += `<path class="ln thin" pathLength="1" style="--d:2.2s" d="M${pt('bottom.inner')}L${pt('right.inner')}"/>`;

  // the years between two seats: seven beads on the rim; a small star halfway on the outer ring
  RING.forEach((key, i) => {
    for (let j = 1; j <= 7; j += 1) {
      const [x, y] = polar(ANGLE[key] + (j * 45) / 8, R);
      h += `<circle class="tick" cx="${f1(x)}" cy="${f1(y)}" r="${j === 4 ? 4 : 2.2}" style="--d:${(2 + (i * 8 + j) * 0.012).toFixed(2)}s;--o:.85"/>`;
    }
    const a = ANGLE[key] + 22.5;
    h += `<g class="rstar" transform="translate(${polar(a, 452).map(f1).join(' ')}) rotate(${a})">${[0, 90, 180, 270].map((d) => ray(d, 0, 13, 1.2)).join('')}${[45, 135, 225, 315].map((d) => ray(d, 0, 7, 1)).join('')}<circle r="1.6"/></g>`;
  });

  // the light that runs from the heart to the place being read
  const beam = (name, a, b) => {
    const [x1, y1] = SEAT[a]; const [x2, y2] = SEAT[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const d = `M${pt(a)}L${pt(b)}`;
    let sparks = '';
    for (let i = 0; i < 16; i += 1) {
      const t = 0.12 + rnd() * 0.84; const off = bell() * 13;
      sparks += `<circle class="sp" cx="${f1(x1 + (x2 - x1) * t - ((y2 - y1) / len) * off)}" cy="${f1(y1 + (y2 - y1) * t + ((x2 - x1) / len) * off)}" r="${(0.9 + rnd() * 1.6).toFixed(2)}" style="--t:${(rnd() * 2.4).toFixed(2)}s"/>`;
    }
    return `<g class="beam" data-b="${name}"><path class="w1" d="${d}"/><path class="w2" d="${d}"/><path class="bl" d="${d}"/><path class="run" pathLength="1" d="${d}"/>${sparks}</g>`;
  };
  for (const key of RING) h += beam(key, 'centre', key);
  h += beam('loveMoney', 'bottom.inner', 'right.inner');

  // the seats: a ringed orb each; the eight on the rim carry a rayed star, the heart a great one
  const node = (key, n, r, cls, d, ring = 0, under = '') => `<g transform="translate(${pt(key)})">${under}<g class="nd ${cls}" data-k="${key}" style="--d:${d.toFixed(2)}s">${ring ? `<circle class="o2" r="${r + ring}"/>` : ''}<circle class="disc" r="${r}" fill="url(#${id}orb)"/><text>${n ?? ''}</text></g><circle class="halo" r="${r}"/></g>`;
  RING.forEach((key, i) => {
    const line = m?.lines[key]; const d = 2.3 + i * 0.11;
    h += node(`${key}.inner`, line?.inner, 22, 's', d + 0.5);
    h += node(`${key}.mid`, line?.mid, 24, 's', d + 0.35);
    const glint = `<g class="glint" style="--d:${(d + 0.3).toFixed(2)}s" transform="rotate(${ANGLE[key]})">${ray(0, 30, 54, 1.7)}${ray(180, 30, 32, 1.3)}${ray(90, 30, 46, 1.5)}${ray(270, 30, 46, 1.5)}</g>`;
    h += node(key, m?.points[key], 38, '', d, 7, glint);
  });
  for (const part of ['love', 'mid', 'money']) h += node(`loveMoney.${part}`, m?.loveMoney[part], 17, 'xs', 3.5);
  const burst = `<g class="glint" style="--d:3.4s">${RING.map((key, i) => ray(ANGLE[key], 40, i % 2 ? 100 : 150, 3.4)).join('')}</g>`;
  h += node('centre', m?.points.centre, 62, 'c', 3.4, 11, burst);
  svg.innerHTML = h;
  seatNumbers(svg);
}
// A number stands in the middle of its seat by its ink. A font's own line and its side bearings
// put a number a little off the middle, and each number differently, so every one is measured
// and moved. Done again when the number font arrives, since the stand-in font measures otherwise.
const inkPen = document.createElement('canvas').getContext('2d');
function seatNumbers(svg) {
  const texts = [...svg.querySelectorAll('.nd text')].filter((t) => t.textContent);
  if (!texts.length) return;
  const style = getComputedStyle(texts[0]);
  inkPen.font = `${style.fontWeight} 200px ${style.fontFamily}`;
  inkPen.textAlign = 'center'; inkPen.textBaseline = 'alphabetic';
  for (const t of texts) {
    const ink = inkPen.measureText(t.textContent);
    t.setAttribute('dx', `${((ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 400).toFixed(4)}em`);
    t.setAttribute('dy', `${((ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent) / 400).toFixed(4)}em`);
  }
}
const reseat = () => { for (const svg of document.querySelectorAll('svg.mx')) seatNumbers(svg); };
if (document.fonts) {
  document.fonts.load('400 20px Prata', '0123456789').then(reseat, () => {});
  document.fonts.ready.then(reseat);
  document.fonts.addEventListener?.('loadingdone', reseat);
}
function light(svg, seats) {
  const on = new Set(seats ?? []);
  for (const el of svg.querySelectorAll('.nd')) el.classList.toggle('on', on.has(el.dataset.k));
  // a beam runs from the heart along the line of each place that is being read
  const lines = new Set([...on].map((key) => key.split('.')[0]));
  for (const el of svg.querySelectorAll('.beam')) el.classList.toggle('on', lines.has(el.dataset.b));
}

// ── the birth of the matrix. Every point of light is in the sky from the first frame, as a
// star; each drifts in a slow spiral to its own place on the chart and comes into focus
// there: none appears and none is lost. A point far out of focus is a wide, faint disc, a
// point in focus is small and sharp, and a point in flight draws a short streak. It is
// painted on a canvas under the chart for the few seconds it lasts; then the last frame
// stays and nothing keeps running.
const BIRTH_T = 3.4;
let born = 0;
let dustAt = null;
let dustHome = false;
function sprite(size, paint) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  paint(c.getContext('2d'));
  return c;
}
const SPARK = sprite(24, (g) => {
  const glow = g.createRadialGradient(12, 12, 0, 12, 12, 12);
  glow.addColorStop(0, 'rgba(255, 247, 224, 1)'); glow.addColorStop(0.3, 'rgba(247, 224, 164, 0.8)'); glow.addColorStop(1, 'rgba(227, 207, 154, 0)');
  g.fillStyle = glow; g.fillRect(0, 0, 24, 24);
});
const BOKEH = sprite(32, (g) => {
  g.fillStyle = 'rgba(246, 226, 172, 0.85)'; g.beginPath(); g.arc(16, 16, 14.5, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255, 244, 214, 1)'; g.lineWidth = 1; g.stroke();
});
function birth(canvas, svg, from = 0) {
  born += 1;
  const run = born;
  dustHome = false;
  const ctx = canvas.getContext('2d');
  const rnd = seeded(19900412);
  const bell = () => rnd() + rnd() + rnd() + rnd() - 2;
  const count = innerWidth < 700 ? 1500 : 2600;
  // where each point comes to rest, in the chart's own units, and the wave it sets out in:
  // the rim first, then the squares, the axes, the seats, and the heart last
  const rest = [];
  const along = (a, b, n, wide, wave) => {
    const [x1, y1] = SEAT[a]; const [x2, y2] = SEAT[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    for (let i = 0; i < n; i += 1) {
      const t = rnd(); const off = bell() * wide;
      rest.push([x1 + (x2 - x1) * t - ((y2 - y1) / len) * off, y1 + (y2 - y1) * t + ((x2 - x1) / len) * off, wave]);
    }
  };
  const around = (key, r, n, wide, wave) => {
    const [x, y] = SEAT[key];
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2; const d = r + bell() * wide;
      rest.push([x + Math.cos(a) * d, y + Math.sin(a) * d, wave]);
    }
  };
  around('centre', R, Math.round(count * 0.22), 2.6, 0);
  around('centre', R, Math.round(count * 0.05), 16, 0);
  RING.forEach((key, i) => along(key, RING[(i + 2) % 8], Math.round(count * 0.026), 2.2, 1));
  for (const key of RING) along('centre', key, Math.round(count * 0.0125), 1.8, 2);
  along('bottom.inner', 'right.inner', Math.round(count * 0.012), 1.6, 2);
  for (const key of RING) {
    around(key, 41, Math.round(count * 0.022), 1.4, 3);
    around(`${key}.mid`, 25, Math.round(count * 0.004), 1, 3);
    around(`${key}.inner`, 23, Math.round(count * 0.004), 1, 3);
  }
  around('centre', 68, Math.round(count * 0.045), 1.6, 4);
  while (rest.length < count) { const a = rnd() * Math.PI * 2; const d = Math.sqrt(rnd()) * 385; rest.push([Math.cos(a) * d, Math.sin(a) * d, 2]); }

  const n = rest.length;
  const F = 10;
  const P = new Float32Array(n * F);
  rest.forEach(([x, y, wave], i) => {
    const depth = rnd(); const o = i * F;
    P[o] = Math.hypot(x, y);                        // radius at rest, in chart units
    P[o + 1] = Math.atan2(y, x);                    // angle at rest
    P[o + 2] = 0.7 + rnd() * 1.1;                   // how far it turns on the way in
    P[o + 3] = 0.12 + rnd() * 0.88;                 // how far out it starts, as a share of the screen
    P[o + 4] = 0.15 + wave * 0.2 + rnd() * 0.6;     // when it sets out
    P[o + 5] = 1.3 + rnd() * 0.55;                  // how long the way takes
    P[o + 6] = 1.1 + 6.4 * depth * depth * depth;   // size out of focus, in CSS pixels
    P[o + 7] = 0.5 - 0.38 * depth;                  // light out of focus: the wider, the fainter
    P[o + 8] = 0.85 + 1.05 * rnd() * rnd();         // size in focus
    P[o + 9] = 0.42 + 0.5 * rnd();                  // light in focus
  });
  // what is left of a point's way at a given second: 1 in the sky, 0 at rest
  const left = (o, t) => {
    const p = (t - P[o + 4]) / P[o + 5];
    if (p <= 0) return 1;
    if (p >= 1) return 0;
    return 1 - (p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2);
  };
  const draw = (t) => {
    const frame = canvas.getBoundingClientRect(); const box = svg.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(frame.width * scale); const h = Math.round(frame.height * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const cx = (box.left - frame.left + box.width / 2) * scale; const cy = (box.top - frame.top + box.height / 2) * scale;
    const u = (box.width / 1000) * scale;
    const far = Math.hypot(w, h) * 0.5;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i < n; i += 1) {
      const o = i * F;
      const q = left(o, t);
      const r = P[o] * u + P[o + 3] * far * q;
      const a = P[o + 1] - P[o + 2] * q;
      const x = cx + Math.cos(a) * r; const y = cy + Math.sin(a) * r;
      if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue;
      if (q > 0 && q < 1) {
        const q0 = left(o, t - 0.022);
        const r0 = P[o] * u + P[o + 3] * far * q0; const a0 = P[o + 1] - P[o + 2] * q0;
        const x0 = cx + Math.cos(a0) * r0; const y0 = cy + Math.sin(a0) * r0;
        if (Math.abs(x - x0) + Math.abs(y - y0) > 2 * scale) { ctx.moveTo(x0, y0); ctx.lineTo(x, y); }
      }
      const size = (P[o + 8] + (P[o + 6] - P[o + 8]) * q * Math.sqrt(q)) * scale;
      const glow = (P[o + 9] + (P[o + 7] - P[o + 9]) * q) * (q > 0 ? 0.78 + 0.22 * Math.sin(t * 2.6 + i * 1.7) : 1);
      const wide = size >= 4 * scale ? 1 : size <= 2.4 * scale ? 0 : (size - 2.4 * scale) / (1.6 * scale);
      if (wide < 1) { ctx.globalAlpha = glow * (1 - wide); const d = size * 2.6; ctx.drawImage(SPARK, x - d / 2, y - d / 2, d, d); }
      if (wide > 0) { ctx.globalAlpha = glow * wide * 0.55; const d = size * 2; ctx.drawImage(BOKEH, x - d / 2, y - d / 2, d, d); }
    }
    ctx.globalAlpha = 0.16; ctx.strokeStyle = '#f7e0a4'; ctx.lineWidth = scale; ctx.lineCap = 'round';
    ctx.stroke();
    dustHome = t >= BIRTH_T;
  };
  dustAt = draw;
  draw(from);
  const t0 = performance.now() - from * 1000;
  const step = (now) => {
    if (run !== born) return;
    const t = Math.min((now - t0) / 1000, BIRTH_T);
    draw(t);
    if (t < BIRTH_T) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
addEventListener('resize', () => { if (dustAt && dustHome) dustAt(BIRTH_T); });
// ── the living sky and the matrix of light: footage where there was a still picture and a drawn
// chart (living.js). `living.on` is false when the clips are not to be had.
const living = createLiving(asset);
// ── the views: the home page, the two forms, the matrix being drawn, the reading
const VIEWS = ['home', 'formv', 'pairv', 'reveal', 'read'];
let view = 'home';
function enter(next) {
  view = next;
  living.view(next, filmOn);
  closeOffer();
  for (const id of VIEWS) $(id).hidden = id !== next;
  document.body.dataset.view = next;
  window.scrollTo(0, 0);
  $('lockbar').hidden = true;
  if (next === 'formv') setStep(1);
  if (next === 'home') { reveal(); drawHero(); }
  // the dust of the matrix's birth is let go with its screen
  if (next !== 'reveal' && dustAt) { born += 1; dustAt = null; $('dust').width = 0; $('dust').height = 0; }
}
// The words of the first screen come out of the dark once they are on screen. The whole
// screen counts: the page has one screen and no scrolling, so a line held back until it had
// risen clear of the screen's foot would never come out on a short screen.
const rv = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); rv.unobserve(e.target); }
}));
function reveal() { for (const el of document.querySelectorAll('.rv:not(.in)')) rv.observe(el); }

// ── the birth form: who the reading is for, then the birth date
let gender = '';
let step = 1;
const stepReady = () => (step === 1 ? Boolean(gender) : ['year', 'month', 'day'].every((id) => $(id).value.trim()));
const markReady = () => $('wnext').classList.toggle('wait', !stepReady());
function setStep(n) {
  step = n;
  for (const el of $('form').querySelectorAll('.ask')) {
    const on = Number(el.dataset.step) === n;
    el.classList.toggle('on', on);
    el.inert = !on;
  }
  // the e-mail is a third step while the server can send codes and no one is signed in
  $('wcount').textContent = `${n} / ${needSignup() ? 3 : 2}`;
  $('wnext').textContent = n === 2 ? 'Матрицаа нээх' : 'Үргэлжлүүлэх';
  $('wnext').hidden = n === 3;
  $('error').textContent = '';
  markReady();
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (step === 3) return;
  if (step === 2) { submit(); return; }
  if (!gender) { $('error').textContent = 'Хүйсээ сонгоно уу.'; return; }
  setStep(2);
  $('year').focus({ preventScroll: true });
});
$('wback').addEventListener('click', () => {
  if (step === 3) { $('wacct').dispatchEvent(new Event('acct-leave')); setStep(2); return; }
  if (step === 2) setStep(1); else enter(person ? 'read' : 'home');
});
// sign-up comes at the start (owner, 2026-12-19); an admin opening a booking and the
// ?demo look skip it
const needSignup = () => account.ready().signup && !account.signedIn() && !vipTier && !query.has('demo');
// the date is typed in one go: digits only, a full part passes on to the next one, and
// deleting in an empty part steps back
for (const ids of [['year', 'month', 'day', 'wnext'], ['year2', 'month2', 'day2', 'name2']]) {
  ids.slice(0, 3).forEach((id, k) => {
    const input = $(id);
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '').slice(0, input.maxLength);
      if (digits !== input.value) input.value = digits;
      markReady();
      const full = digits.length === input.maxLength || (k === 1 && Number(digits) > 1) || (k === 2 && Number(digits) > 3);
      if (full && document.activeElement === input) $(ids[k + 1]).focus();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && k > 0) { e.preventDefault(); $(ids[k - 1]).focus(); }
    });
  });
}
for (const button of document.querySelectorAll('.gender button')) {
  button.addEventListener('click', () => {
    gender = button.dataset.g;
    for (const b of document.querySelectorAll('.gender button')) b.setAttribute('aria-checked', String(b === button));
    $('error').textContent = '';
    markReady();
  });
}
// the reader's own name, sex and birth date from the account, into the start form
function fillFromAccount(own) {
  if (!own) return;
  $('father').value = own.surname ?? ''; $('name').value = own.name ?? '';
  const [y, mo, d] = (own.birth ?? '').split('-');
  $('year').value = y ?? ''; $('month').value = mo ? String(Number(mo)) : ''; $('day').value = d ? String(Number(d)) : '';
  if (own.gender) {
    gender = own.gender;
    for (const b of document.querySelectorAll('.gender button')) b.setAttribute('aria-checked', String(b.dataset.g === gender));
  }
}
// «Матрицаа нээх»: a signed-in reader goes straight to their own matrix
async function start() {
  await accountReady;
  const own = account.profile();
  if (own?.gender && own.birth && !vipTier) { fillFromAccount(own); submit(); return; }
  if (own) fillFromAccount(own);
  enter('formv');
}
for (const el of document.querySelectorAll('[data-open]')) el.addEventListener('click', (e) => { e.preventDefault(); start(); });
// who is signed in, at the top of every screen, with the way out; and the way in
async function leave() {
  await account.signOut();
  person = null; tier = vipTier; gender = '';
  for (const id of ['father', 'name', 'year', 'month', 'day']) $(id).value = '';
  for (const b of document.querySelectorAll('.gender button')) b.setAttribute('aria-checked', 'false');
  enter('home');
}
function showWho() {
  const own = account.profile();
  const on = account.ready().signup;
  $('who').hidden = !on;
  $('who-name').textContent = own ? [own.surname, own.name].filter(Boolean).join(' ') : '';
  $('who-name').hidden = !own;
  $('who-out').hidden = !own;
  $('who-in').hidden = Boolean(own);
}
addEventListener('account', showWho);
accountReady.then(showWho);
$('who-out').addEventListener('click', leave);
$('who-in').addEventListener('click', async () => {
  const box = $('offer-body');
  const el = $('offer');
  el.hidden = false;
  $('offer-box').scrollTop = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  const ok = await account.signIn(box, {}, false);
  if (!ok) return;
  closeOffer();
  start();
});
for (const el of document.querySelectorAll('[data-home]')) el.addEventListener('click', (e) => { e.preventDefault(); enter('home'); });

// While the matrix is born, what has been worked out is told line by line. The matrix is born
// from the clips of light (living.js): the screen stays up `REVEAL_CLIP_T` seconds, the birth's
// eight and a little of the matrix alive. Where the clips are not here within `CLIP_WAIT`, or will
// not play, the code draws the matrix as it did before them, in `REVEAL_T` seconds.
const REVEAL_T = 7.2;
const REVEAL_CLIP_T = 12;
const CLIP_WAIT = 3000;
let revealTimer = 0;
let revealing = 0;
async function showReveal() {
  const lines = mode === 'couple'
    ? [couple.names.join(' ба '), `Амин тоо: ${couple.a} ба ${couple.b}`]
    : [`Төрсөн өдөр: ${person.birth.replace(/-/g, '.')}`, `Амин тоо: ${numberName(person.n)}`, `Таны дүр: ${FIGURES[person.n].name}`];
  const turn = (revealing += 1);
  const title = $('calc-title'); const svg = $('mx-reveal');
  title.textContent = mode === 'couple' ? 'Хосын матриц' : 'Таны матриц';
  title.removeAttribute('style');
  const items = lines.map((text) => make('li', '', text));
  $('calc-list').replaceChildren(...items);
  drawMatrix(svg, subject());
  clearTimeout(revealTimer);
  $('reveal').classList.toggle('ai', living.on);
  enter('reveal');
  let clip = false;
  if (living.on) {
    clip = (await living.whenReady(CLIP_WAIT)) && view === 'reveal' && turn === revealing && (await living.birth(svg, [title, ...items]));
    if (view !== 'reveal' || turn !== revealing) return;
  }
  if (!clip) {
    $('reveal').classList.remove('ai');
    title.removeAttribute('style');
    const each = (REVEAL_T - 2) / items.length;
    items.forEach((li, k) => { li.removeAttribute('style'); li.style.setProperty('--at', `${(1.2 + k * each).toFixed(2)}s`); });
    // drawn anew, so that its drawing-in begins now and not when the wait for the clips began
    if (living.on) drawMatrix(svg, subject());
    birth($('dust'), svg);
  }
  revealTimer = setTimeout(openRead, (clip ? REVEAL_CLIP_T : REVEAL_T) * 1000);
}
$('reveal').addEventListener('click', () => { revealing += 1; clearTimeout(revealTimer); openRead(); });

async function submit() {
  const [year, month, day] = ['year', 'month', 'day'].map((id) => Number($(id).value.trim()));
  const error = $('error');
  error.textContent = '';
  if (!isValidDate(year, month, day)) { error.textContent = 'Төрсөн он, сар, өдрөө зөв оруулна уу.'; return; }
  if (!gender) { error.textContent = 'Хүйсээ сонгоно уу.'; return; }
  const birth = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  await accountReady;
  if (needSignup()) {
    setStep(3);
    if (!await account.signIn($('wacct'), { surname: $('father').value.trim(), name: $('name').value.trim(), birth, gender }, true, true)) return;
  }
  // one reader, one account, one birth date (owner, 2026-12-19): a signed-in reader's
  // matrix is the account's, whatever was typed
  if (account.profile() && !vipTier && !query.has('demo')) {
    if (!account.profile().gender) await account.setGender(gender);
    const own = account.profile();
    const differs = own.birth !== birth || (own.gender && own.gender !== gender);
    fillFromAccount(own);
    if (differs) return submit();
  }
  const m = computeMatrix({ year, month, day }, 'hand');
  const n = m.points.centre;
  const read = (path) => fetch(textUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [texts, energy] = await Promise.all([read(`by-gender/${gender}/portrait`), read(`numbers/${n}`)]);
  const character = String(energy?.sections?.character ?? '').split(/\n\n+/).filter(Boolean);
  who.name = $('name').value.trim();
  who.father = $('father').value.trim();
  // a new reading starts free (an admin opening a booking sees it all), unless the
  // signed-in reader has paid for this birth date before
  tier = Math.max(vipTier, account.paidTier(birth));
  person = { birth, m, n, portrait: texts?.texts?.[n], keywords: energy?.keywords ?? [], character, gender, texts: null };
  mode = 'person';
  personTexts();
  showReveal();
}

// ── the reading: a head that says whose it is, then every part in the order of the
// route. An open part is written out where it stands; a closed one is a single line
// that names the package which opens it.
const art = $('art');
const mx2 = $('mx2');
const parts = new Map(); // stop → its section
let readTexts = null;
const isClosed = (stop) => mode !== 'couple' && stop.kind !== 'booking' && stopNeed(stop) > tier;
const numbersOf = (text) => [...new Set((String(text).match(/\d+/g) ?? []).map(Number))].filter((n) => n >= 1 && n <= 22);
// the number of a part is shown as the card of its figure. big: the whole framed card,
// large, at the head of a part (owner, 2026-12-19: a small card does the design no good);
// two or three of them are laid out as a spread
function cards(numbers, most = 3, big = false) {
  const own = numbersOf(numbers).slice(0, most);
  const wrap = make('span', big === true ? `pcs pcs--hero n${own.length}` : big ? `pcs pcs--${big}` : 'pcs', '');
  for (const n of own) {
    const card = make('span', 'pc', '');
    const img = new Image();
    img.src = asset(big ? `cards/${n}.jpg` : `cards/t/${n}.webp`); img.alt = FIGURES[n].name; img.loading = 'lazy'; img.decoding = 'async';
    card.append(img);
    if (!big) card.append(make('i', '', String(n)));
    wrap.append(card);
  }
  return wrap;
}
function setCurrent(stop) {
  if (current === stop) return;
  current = stop;
  for (const [s, sec] of parts) sec.classList.toggle('on', s === stop);
  light(mx2, stop?.seats);
  const [name, numbers] = stop ? stopLabel(stop, readTexts) : ['', ''];
  $('where').replaceChildren(...(stop ? [make('b', '', numbers.replace(/-/g, ' · ')), name] : []));
}
function fill(stop) {
  const sec = parts.get(stop);
  const body = sec?.querySelector('.part__body');
  if (!body || body.childElementCount || isClosed(stop)) return;
  const [, title, blocks] = stopContent(stop, readTexts);
  body.append(...blocks.filter(Boolean));
  // a first heading that only repeats the part's name is left out
  const same = (text) => String(text ?? '').replace(/[-·\s]+/g, ' ').trim().toLowerCase();
  const head = body.querySelector(':scope > section:first-of-type > h3');
  const said = [title, sec.querySelector('h3').textContent, sec.querySelector('.part__sub').textContent];
  if (head && said.some((t) => same(head.textContent) === same(t))) head.hidden = true;
}
const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) setCurrent(e.target.stop);
}), { rootMargin: '-35% 0px -55% 0px' });
// while a stage's own button is on screen the bar at the foot steps back: one button at a time
const shown = new Set();
const own = new IntersectionObserver((entries) => {
  for (const e of entries) { if (e.isIntersecting) shown.add(e.target); else shown.delete(e.target); }
  $('lockbar').classList.toggle('away', shown.size > 0);
});
const near = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { fill(e.target.stop); near.unobserve(e.target); }
}), { rootMargin: '900px 0px' });

function readHead() {
  const out = [];
  if (mode === 'couple') {
    const eyebrow = make('p', 'eyebrow', 'Хосын матриц ');
    eyebrow.append(make('b', '', `${couple.a} + ${couple.b}`));
    out.push(eyebrow, make('h1', '', couple.names.join(' ба ')),
      make('p', 'art__sub', `${TALENTS[couple.a].name} · ${TALENTS[couple.b].name}`));
    return out;
  }
  const n = person.n;
  const eyebrow = make('p', 'eyebrow', who.name ? `${who.name}, таны амин тоо ` : 'Таны амин тоо ');
  eyebrow.append(make('b', '', String(n)));
  out.push(eyebrow, make('h1', '', FIGURES[n].name));
  out.push(make('p', 'art__sub', [[who.father, who.name].filter(Boolean).join(' '), person.birth.replace(/-/g, '.'), TALENTS[n].name].filter(Boolean).join(' · ')));
  out.push(make('p', 'art__sum', TALENTS[n].text));
  const fig = make('div', 'art__fig', '');
  const img = new Image();
  img.src = asset(`cards/${n}.jpg`); img.alt = FIGURES[n].name; img.decoding = 'async';
  const story = make('div', '', '');
  // the figure's whole story stands open from the start (owner, 2026-12-08)
  story.append(make('p', 'tag', 'Таны дүр'), make('p', '', FIGURES[n].story));
  fig.append(img, story);
  // the reader's own matrix, painted for their number, to look at and to keep
  const own = make('figure', 'art__mx', '');
  showMatrix(own);
  const save = make('button', 'btn btn--ghost art__save', 'Матрицаа татах');
  save.type = 'button';
  save.addEventListener('click', () => saveMatrix(save, 'a4'));
  out.push(fig, own, save);
  return out;
}
// a still matrix of the reader's own, out of sight, so that a lit part of the reading does
// not show in what is kept
async function stillMatrix(use) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'mx');
  svg.style.cssText = 'position:absolute;left:-10000px;top:0;width:500px;height:500px';
  document.body.append(svg);
  try {
    drawMatrix(svg, subject(), { still: true });
    return await use(svg, await import('./sheet.js?v=241'));
  } finally { svg.remove(); }
}
async function showMatrix(place) {
  try {
    const canvas = await stillMatrix((svg, sheet) => sheet.matrixPreview(svg, { n: person.n, size: 1000 }));
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Таны матриц');
    place.append(canvas);
  } catch (err) { console.error(err); place.remove(); }
}
// the reader's matrix to keep: an A4 sheet to print, or a phone background (sheet.js)
async function saveMatrix(button, shape) {
  const label = button.textContent;
  button.disabled = true; button.textContent = 'Бэлдэж байна';
  try {
    const blob = await stillMatrix((svg, sheet) => sheet.matrixSheet(svg, { n: person.n, names: [who.father, who.name], birth: person.birth, shape }));
    const a = make('a', '', '');
    a.href = URL.createObjectURL(blob); a.download = `matrix-${shape === 'phone' ? 'utas-' : ''}${person.birth}.jpg`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (err) {
    console.error(err);
  } finally {
    button.disabled = false; button.textContent = label;
  }
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
// one part of the document, written out where it stands
function partSection(stop, texts) {
  const [name, numbers] = stopLabel(stop, texts);
  const sec = make('section', 'part', '');
  sec.stop = stop;
  const head = make('div', 'part__h part__h--hero', '');
  const names = make('div', 'part__names', '');
  const own = numbersOf(numbers);
  const sub = own.length === 1 ? numberName(own[0]) : numbers.replace(/-/g, ' · ');
  // a decade is told by its age: the word alone does not say which one it is
  const span = stop.kind === 'decade' ? `${POINT_AGES[stop.key]}-${POINT_AGES[stop.key] + 10} нас` : '';
  names.append(make('h3', '', name), make('span', 'part__sub', [span, sub].filter(Boolean).join(' · ')));
  // the first part reads the amin too, whose card already stands in the head of the page
  const first = mode !== 'couple' && !parts.size && own.length === 1 && own[0] === person.n;
  if (own.length && !first) head.append(cards(numbers, 3, true));
  head.append(names);
  sec.append(head, make('div', 'part__body', ''));
  near.observe(sec); spy.observe(sec);
  parts.set(stop, sec);
  return sec;
}
// a closed topic: one quiet row with the reader's own figures and what the topic reads
function topicRow(topic, stage, texts) {
  const row = make('button', 'topic', '');
  row.type = 'button';
  const names = make('span', 'topic__names', '');
  const inside = topic.stops.map((stop) => stopLabel(stop, texts)[0]);
  names.append(make('b', '', topic.name));
  if (inside.length > 1) names.append(make('small', '', inside.join(' · ')));
  const figures = topicCards(topic, texts, 4, 'mid');
  // the couple's reading: the reader's own card beside one that is not yet known
  if (topic.stops[0].kind === 'door') figures.append(...cards(String(person.n), 1, 'mid').children, make('span', 'pc pc--back', '?'));
  row.append(figures, names, lockIcon());
  row.addEventListener('click', () => offer(stage.tier, topic.stops[0]));
  // while the row is in view the matrix shows the seats the topic reads
  row.stop = { kind: 'topic', id: topic.name, name: topic.name, seats: [...new Set(topic.stops.flatMap((stop) => stop.seats))] };
  spy.observe(row);
  parts.set(row.stop, row);
  return row;
}
// the three stages as a path: where the reader stands and what comes next
function pathBar() {
  const nav = make('nav', 'path', '');
  for (const stage of STAGES) {
    const open = stage.tier <= tier;
    const step = make('button', `path__s${open ? ' on' : ''}`, '');
    step.type = 'button';
    const names = make('span', '', stage.name);
    names.append(make('small', '', open ? 'Нээлттэй' : PRICE[stage.tier] ?? 'Цаг авна'));
    step.append(make('i', '', ROMAN[stage.tier]), names);
    step.addEventListener('click', () => reach($(`stage-${stage.tier}`)));
    nav.append(step);
  }
  return nav;
}
// the head of a stage: its name and what it is about; a closed one has its price and
// its one button
function stageHead(stage) {
  const open = stage.tier <= tier;
  const head = make('header', `group stagehead${open ? '' : ' stagehead--lock'}`, '');
  head.id = `stage-${stage.tier}`;
  head.append(make('p', 'tag', ROMAN[stage.tier]), make('h2', '', stage.name), make('p', 'stagehead__sub', stage.sub));
  if (open) return head;
  const go = make('button', 'btn', stage.tier === 2 ? 'Цаг авах' : 'Нээх');
  go.type = 'button';
  go.addEventListener('click', () => offer(stage.tier));
  head.append(make('p', 'stagehead__price', PRICE[stage.tier] ?? 'Цаг авна'), go);
  own.observe(go);
  return head;
}
async function buildRead() {
  const texts = await (mode === 'couple' ? couple.texts : personTexts());
  readTexts = texts; gateTexts = texts;
  drawMatrix(mx2, subject(), { still: true });
  current = null;
  $('where').replaceChildren();
  spy.disconnect(); near.disconnect(); own.disconnect();
  parts.clear(); shown.clear();
  $('lockbar').classList.remove('away');
  art.replaceChildren(...readHead());
  if (mode === 'couple') {
    let group = ''; let count = 0;
    for (const stop of route()) {
      if (stop.group !== group) {
        group = stop.group;
        const head = make('header', 'group', '');
        head.append(make('p', 'tag', ROMAN[count] ?? ''), make('h2', '', group));
        count += 1;
        art.append(head);
      }
      art.append(partSection(stop, texts));
    }
  } else {
    art.append(pathBar());
    for (const stage of STAGES) {
      const open = stage.tier <= tier;
      if (stage.tier) art.append(stageHead(stage));
      for (const topic of topicsOf(stage, texts)) {
        // the booking is never closed: a reader may ask for a meeting at any stage
        if (!open && topic.stops.some(isClosed)) { art.append(topicRow(topic, stage, texts)); continue; }
        if (stage.tier && topic.stops.length > 1) art.append(make('h2', 'topichead', topic.name));
        for (const stop of topic.stops) art.append(partSection(stop, texts));
      }
    }
    art.querySelector('.part').id = 'stage-0';
  }
  const end = make('div', 'art__end', '');
  const way = (text, act) => { const b = make('button', 'btn btn--ghost', text); b.type = 'button'; b.addEventListener('click', act); end.append(b); };
  // a paid reading ends with the reader's matrix as a phone background
  if (mode !== 'couple' && tier >= 1) {
    const wall = make('div', 'art__wall', '');
    const b = make('button', 'btn', 'Утасны дэвсгэр татах'); b.type = 'button';
    b.addEventListener('click', () => saveMatrix(b, 'phone'));
    wall.append(make('p', 'tag', 'Таны матриц утсанд'), b);
    art.append(wall);
  }
  if (mode === 'couple') way('Өөрийн матриц', backToPerson); else way('Хосын тохирол', askPartner);
  // a signed-in reader has one birth date; another is read only without an account
  if (!account.signedIn()) way('Өөр өдөр', () => enter('formv'));
  art.append(end);
  // what comes next stays within reach while the reader scrolls
  const next = STAGES.find((stage) => stage.tier > tier);
  $('lockbar').hidden = mode === 'couple' || !next;
  if (next) $('lockbar-text').textContent = `${next.name} · ${PRICE[next.tier] ?? 'таны удам, хувь тавилан'}`;
  return texts;
}
async function openRead() {
  if (mode !== 'couple' && !person) return;
  enter('read');
  await buildRead();
}
// to a part of the reading: a closed one brings up the packages, an open one is written and brought into view
// what stands above a place is written before the page scrolls to it: a part that
// fills late would grow and push the place out of view
function reach(el, behavior = 'smooth') {
  if (!el) return;
  for (const [stop, sec] of parts) if (sec.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) fill(stop);
  if (behavior === 'smooth') { el.scrollIntoView({ block: 'start', behavior }); return; }
  // a jump (a stage just opened): the page's smooth scrolling is held off for it, or the
  // reader would watch the whole reading slide past (owner, 2026-12-19)
  const root = document.documentElement;
  root.style.scrollBehavior = 'auto';
  el.scrollIntoView({ block: 'start' });
  setTimeout(() => { root.style.scrollBehavior = ''; }, 50);
}
async function goTo(stop, behavior = 'smooth') {
  if (!stop) return;
  if (isClosed(stop)) { offer(stopNeed(stop), stop); return; }
  closeOffer();
  if (view !== 'read') await openRead();
  fill(stop);
  reach(parts.get(stop), behavior);
}
// the stop that reads one seat: its own stop, or in a couple matrix the zone that reads that place alone
const placeStop = (key) => route().find((stop) => ((stop.kind === 'one' || stop.kind === 'decade') && stop.seats.length === 1 && stop.seats[0] === key)
  || (stop.kind === 'zone' && stop.zone.at.length === 1 && stop.zone.at[0] === key)) ?? null;
mx2.addEventListener('click', (e) => {
  const node = e.target.closest('.nd');
  if (!node) return;
  goTo(placeStop(node.dataset.k) ?? placeStop(node.dataset.k.split('.')[0]));
});
$('lockbar-go').addEventListener('click', () => offer(tier + 1));

// ── the packages: a window over the page, so closing it loses nothing.
// «Төлбөр төлөх» signs the reader up or in by e-mail, then shows QPay's QR and opens the
// tier once QPay says it is paid (account.js). While the server has no mail or QPay
// settings it opens the tier at once, as before.
async function pay(level) {
  const set = await account.config();
  // the reader signs up (or in) first, for either button, once the server can send the
  // codes; then QPay for a paid tier, once the server has Wire's key (owner, 2026-12-19)
  if (set.signup && !vipTier) {
    const box = $('offer-body');
    $('offer-box').scrollTop = 0;
    if (!account.signedIn() && !await account.signIn(box, { surname: who.father, name: who.name, birth: person.birth })) return;
    if (level === 1 && set.qpay && account.paidTier(person.birth) < level
      && !await account.payByQR(box, { birth: person.birth, gender: person.gender, tier: level, title: STAGES[level].name, price: PRICE[level] })) return;
  }
  tier = Math.max(tier, level);
  const next = wanted;
  const then = afterPay;
  closeOffer();
  if (then) { then(); return; }
  // the reader lands on what was asked for, or at the head of the stage just opened
  buildRead().then(() => { if (next && !isClosed(next)) goTo(next, 'auto'); else reach($(`stage-${level}`), 'auto'); });
}
let offerTicket = 0;
async function offer(level, stop = null) {
  wanted = stop;
  gateTexts ??= await (mode === 'couple' ? couple.texts : personTexts());
  $('offer-body').replaceChildren(gate(level));
  const el = $('offer');
  el.hidden = false;
  $('offer-box').scrollTop = 0;
  // a window closed before it has faded in stays closed
  const ticket = ++offerTicket;
  requestAnimationFrame(() => requestAnimationFrame(() => { if (ticket === offerTicket) el.classList.add('on'); }));
}
// who is signed in, or the way to sign in, at the head of the packages
function accountLine() {
  const line = make('p', 'acct__who', '');
  if (account.signedIn()) {
    const out = make('button', 'textbtn', 'Гарах');
    out.type = 'button';
    out.addEventListener('click', async () => { closeOffer(); await leave(); });
    line.append(make('span', '', account.email()), out);
    return line;
  }
  const go = make('button', 'textbtn', 'Бүртгэлтэй бол нэвтрэх');
  go.type = 'button';
  go.addEventListener('click', async () => {
    if (!await account.signIn($('offer-body'), {}, false)) return;
    tier = Math.max(tier, account.paidTier(person.birth));
    closeOffer();
    buildRead();
  });
  line.append(go);
  return line;
}
function closeOffer() {
  const el = $('offer');
  if (el.hidden) return;
  $('offer-body').dispatchEvent(new Event('acct-leave'));
  offerTicket += 1;
  wanted = null; afterPay = null;
  el.classList.remove('on');
  setTimeout(() => { if (!el.classList.contains('on')) el.hidden = true; }, 350);
}
$('offer-close').addEventListener('click', closeOffer);
$('offer').addEventListener('click', (e) => { if (e.target === $('offer')) closeOffer(); });

// ── two people
async function submitPartner() {
  const [year, month, day] = ['year2', 'month2', 'day2'].map((id) => Number($(id).value.trim()));
  const error = $('error2');
  error.textContent = '';
  if (!isValidDate(year, month, day)) { error.textContent = 'Төрсөн он, сар, өдрийг зөв оруулна уу.'; return; }
  const a = person.n;
  const b = computeMatrix({ year, month, day }, 'hand').points.centre;
  couple = {
    m: computeCouple(person.m.date, { year, month, day }, 'all'), a, b,
    names: [who.name || 'Та', $('name2').value.trim() || 'Хос тань'],
    texts: loadCoupleTexts(a, b),
  };
  mode = 'couple';
  showReveal();
}
function backToPerson() { mode = 'person'; openRead(); }
// the couple's reading is part of the paid reading: without it the packages come up first
function askPartner() {
  if (tier >= 1) { enter('pairv'); return; }
  offer(1).then(() => { afterPay = () => enter('pairv'); });
}
$('form2').addEventListener('submit', (e) => { e.preventDefault(); submitPartner(); });
$('back2').addEventListener('click', () => enter('read'));

// ── the home page is one screen (owner, 2026-12-08): the matrix turns behind it
// A piece whose drawing-in has ended keeps a picture layer of its own for as long as its
// animation stands: more than two hundred layers for this one chart, turning behind the first
// screen for as long as the page is open. So when its drawing-in is over the chart is left as
// plain shapes (`still`), which look the same and cost one layer.
const DRAWN_T = 5;
let settling = 0;
// every coming to the first screen draws the chart in anew
function drawHero() {
  clearTimeout(settling);
  $('mx-hero').classList.remove('still');
  settling = setTimeout(() => $('mx-hero').classList.add('still'), DRAWN_T * 1000);
}
drawMatrix($('mx-hero'), null);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOffer(); });

// ── the opening film and the song. The film is cut to the song and carries no sound of
// its own; one tap on the start screen begins both (a page may not start sound by itself).
const FILM_END = 57.98;
const film = $('film'); const filmv = $('filmv');
const noFilm = ['skip', 'demo', 'vip'].some((key) => query.has(key));
let filmOn = !noFilm;
// the song is open at every visit (owner, 2026-12-06): closing it holds for that visit only
try { localStorage.removeItem('matrix-sound'); } catch { /* private window */ }
const sound = createSound($('sound'), asset('urianhai-udgan.mp3'), {
  position: () => (filmOn && !filmv.paused ? filmv.currentTime : null),
  after: FILM_END,
  waitForStart: !noFilm,
});
// ── where the film lies on the screen. It was made for a wide screen and is shown whole:
// on a screen that lies wide it is fitted inside the screen, and where the screen is not the
// film's own 16:9 the dark carries on beside it. On an upright screen it plays in a box a
// little taller than square across the middle, so about half of its width is in view (the
// toono, the ger and both animals whole), and the part in view follows each shot's subject
// (owner, 2026-11-20: «чоно, буга дутуу гарч байна, тооно бүтэн гарах ёстой»).
// Where the eye should rest in each shot, as a share of the film's width. Every shot begins
// with its own pair, so nothing slides across a cut.
const FOCUS = [
  [0, 0.50], [6.29, 0.53],
  [6.29, 0.65], [9.5, 0.64], [13.04, 0.52],
  [13.04, 0.58], [15.3, 0.60], [17.54, 0.57],
  [17.54, 0.75], [20, 0.52], [22, 0.50], [24, 0.54], [26.5, 0.52],
  [26.5, 0.78], [28.7, 0.68], [31, 0.48],
  [31, 0.60], [33, 0.58], [35.5, 0.50],
  [35.5, 0.50], [60, 0.50],
];
const glow = $('filmglow');
const glowPaint = glow.getContext('2d', { alpha: false });
const laid = { box: '', move: '', geo: null };
function layoutFilm(t) {
  const W = innerWidth; const H = innerHeight;
  const tall = W < H;
  const boxH = tall ? Math.min(H, Math.round(W * 1.15)) : Math.min(H, (W * 9) / 16);
  const vidW = (boxH * 16) / 9;
  const top = (H - boxH) / 2;
  let focus = 0.5;
  if (tall) {
    for (let i = 0; i < FOCUS.length - 1; i += 1) {
      const [a, from] = FOCUS[i]; const [b, to] = FOCUS[i + 1];
      if (t >= a && t < b) { focus = from + (to - from) * ((t - a) / (b - a)); break; }
    }
  }
  // the film is slid with a transform, which a phone's graphics chip does by itself
  const x = tall ? -Math.min(Math.max(focus * vidW - W / 2, 0), vidW - W) : (W - vidW) / 2;
  const box = `${W}|${H}`;
  if (box !== laid.box) {
    laid.box = box;
    film.classList.toggle('film--tall', tall);
    film.classList.toggle('film--sides', !tall && W - vidW > 1);
    film.classList.toggle('film--bands', !tall && H - boxH > 1);
    glow.hidden = !tall;
    filmv.style.width = `${vidW.toFixed(1)}px`; filmv.style.height = `${boxH.toFixed(1)}px`;
  }
  laid.geo = { W, vidW, x, top, boxH };
  const move = `translate3d(${x.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
  if (move !== laid.move) { laid.move = move; filmv.style.transform = move; }
}
// The screen above and below the film's box on an upright screen carries on the film's own
// edge: the colours along the top edge of the picture rise from it and sink into the dark,
// those along the bottom edge fall from it. Colour only, no shapes: the film's edge strip is
// averaged down to a few patches (halving step by step, so every pixel of the strip counts)
// and laid out as one smooth field. The colours are taken a few times a second and the field
// passes evenly from each taking to the next, so a cut or a twinkling star does not make it
// flicker.
const EDGE = { share: 0.09, across: 4, every: 0.12, dark: 0.92 };
const tiny = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { alpha: false }); };
const edgeSteps = [[96, 8], [48, 4], [24, 2], [12, 1]].map(([w, h]) => tiny(w, h));
const pairOf = () => ({ was: tiny(EDGE.across, 1), next: tiny(EDGE.across, 1) });
const edgeHeld = { top: pairOf(), bottom: pairOf(), at: 0 };
// the patches are spread in two steps (here, then by the browser over the screen): spread in
// one, the places where one patch hands over to the next show as upright bands
const edgeWide = tiny(10, 2);
function edgeColour(held, sx, sy, sw, sh, first) {
  edgeSteps[0].drawImage(filmv, sx, sy, sw, sh, 0, 0, 96, 8);
  for (let i = 1; i < edgeSteps.length; i += 1) {
    const from = edgeSteps[i - 1].canvas; const to = edgeSteps[i].canvas;
    edgeSteps[i].drawImage(from, 0, 0, from.width, from.height, 0, 0, to.width, to.height);
  }
  [held.was, held.next] = [held.next, held.was];
  held.next.drawImage(edgeSteps[edgeSteps.length - 1].canvas, 0, 0, 12, 1, 0, 0, EDGE.across, 1);
  if (first) held.was.drawImage(held.next.canvas, 0, 0);
}
function drawGlow() {
  if (glow.hidden || filmv.readyState < 2 || !laid.geo) return;
  const { W, x, top, boxH } = laid.geo;
  const H = innerHeight;
  const scale = filmv.videoHeight / boxH;                // film pixels per screen pixel
  const sx = -x * scale; const sw = W * scale; const sh = filmv.videoHeight;
  const strip = sh * EDGE.share;
  const now = performance.now() / 1000;
  if (!edgeHeld.at || now - edgeHeld.at >= EDGE.every) {
    edgeColour(edgeHeld.top, sx, 0, sw, strip, !edgeHeld.at);
    edgeColour(edgeHeld.bottom, sx, sh - strip, sw, strip, !edgeHeld.at);
    edgeHeld.at = now;
  }
  const passed = Math.min(1, (now - edgeHeld.at) / EDGE.every);
  // the two rows of colour, each over its half of the screen, and the dark they sink into
  const w = glow.width; const h = glow.height;
  const mid = Math.round(h / 2);
  [edgeHeld.top, edgeHeld.bottom].forEach((held, row) => {
    edgeWide.globalAlpha = 1;
    edgeWide.drawImage(held.was.canvas, 0, 0, EDGE.across, 1, 0, row, 10, 1);
    edgeWide.globalAlpha = passed;
    edgeWide.drawImage(held.next.canvas, 0, 0, EDGE.across, 1, 0, row, 10, 1);
  });
  glowPaint.drawImage(edgeWide.canvas, 0, 0, 10, 1, 0, 0, w, mid);
  glowPaint.drawImage(edgeWide.canvas, 0, 1, 10, 1, 0, mid, w, h - mid);
  const a = top / H; const b = (top + boxH) / H;
  const shade = glowPaint.createLinearGradient(0, 0, 0, h);
  const dark = (v) => `rgba(0,0,0,${(v * EDGE.dark).toFixed(3)})`;
  // (eased at both ends, so neither the film's edge nor the screen's shows as a line)
  for (const [at, v] of [[0, 1], [0.35, 0.9], [0.65, 0.58], [0.88, 0.18], [1, 0]]) {
    shade.addColorStop(a * at, dark(v));
    shade.addColorStop(1 - (1 - b) * at, dark(v));
  }
  glowPaint.fillStyle = shade;
  glowPaint.fillRect(0, 0, w, h);
}
// The film's shots are framed up to the second where the two ancestors of light come in;
// from there the picture is centred.
const FRAMED = 47.7;
function filmFrame() {
  if (!film.isConnected) return;
  layoutFilm(Math.min(filmv.currentTime, FRAMED));
  drawGlow();
  requestAnimationFrame(filmFrame);
}
function endFilm() {
  if (!filmOn) return;
  filmOn = false;
  document.body.classList.remove('filming');
  living.view(view);
  filmv.pause();
  film.classList.add('out');
  setTimeout(() => film.remove(), 1300);
  // the first screen was not there under the film; it draws itself as the film leaves
  drawHero();
  for (const a of $('home').getAnimations({ subtree: true })) { a.cancel(); a.play(); }
  reveal();
}
if (noFilm) film.remove();
else {
  document.body.classList.add('filming');
  filmFrame();
  filmv.src = asset(innerWidth < 900 ? 'film-all-720.mp4' : 'film-all-1080.mp4');
  const go = $('film-go');
  const ready = () => { go.disabled = false; film.classList.add('ready'); };
  filmv.addEventListener('canplay', ready, { once: true });
  setTimeout(ready, 5000);
  filmv.addEventListener('ended', endFilm);
  filmv.addEventListener('error', endFilm);
  // the first screen's sky is fetched while the film plays, to be there when the film leaves
  filmv.addEventListener('playing', () => { new Image().src = living.poster || asset('star-ring.jpg'); }, { once: true });
  $('film-skip').addEventListener('click', endFilm);
  go.addEventListener('click', () => {
    film.classList.add('playing');
    // the song is started inside the tap, the only way it may sound; the film with it
    const song = sound.wanted() ? sound.open() : Promise.resolve(false);
    filmv.play().catch(() => {});
    song.catch(() => false).then(() => filmv.play()).catch(endFilm);
  }, { once: true });
}
enter('home');

// admin.html opens a booking's whole reading: ?vip=<code>, checked with the admin key
// that admin.html keeps in this browser
if (query.has('vip')) {
  let key = '';
  try { key = localStorage.getItem('adminKey') ?? ''; } catch { /* private window */ }
  const response = await fetch(`/api/admin/bookings/${encodeURIComponent(query.get('vip'))}`, { headers: { 'X-Admin-Key': key } }).catch(() => null);
  const booked = response?.ok ? await response.json() : null;
  if (booked) {
    const [y, mo, d] = booked.birth.split('-');
    $('year').value = y; $('month').value = Number(mo); $('day').value = Number(d);
    $('name').value = booked.name;
    gender = booked.gender;
    vipTier = 2;
    await submit();
    clearTimeout(revealTimer);
    await openRead();
  }
}
// for looking at a reading without typing: ?demo=1990-04-12,female&tier=2&pair=1988-01-30
if (query.has('demo')) {
  const [date, g] = query.get('demo').split(',');
  const [y, mo, d] = date.split('-');
  $('year').value = y; $('month').value = Number(mo); $('day').value = Number(d);
  gender = g || 'male';
  vipTier = Number(query.get('tier')) || 0;
  await submit();
  if (query.has('pair')) {
    const [y2, m2, d2] = query.get('pair').split('-');
    $('year2').value = y2; $('month2').value = Number(m2); $('day2').value = Number(d2);
    await submitPartner();
  }
  if (!query.has('reveal')) { clearTimeout(revealTimer); await openRead(); }
}
// for checking in a throttled preview: put every animation at a given second
window.seek = (t) => {
  // the first screen's chart, already left as plain shapes, is given its drawing-in back
  clearTimeout(settling); $('mx-hero').classList.remove('still');
  document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t * 1000; });
  if (dustAt) { born += 1; dustAt(Math.min(t, BIRTH_T)); }
  // the clips are put at that second too, and the matrix's screen is kept up to be looked at
  if (view === 'reveal') clearTimeout(revealTimer);
  return living.seek($('mx-reveal'), [$('calc-title'), ...$('calc-list').children], t);
};
