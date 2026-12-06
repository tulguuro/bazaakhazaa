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
import { FIGURES, PICTURES } from './figures.js';
import {
  COUPLE_PARTS, COUPLE_TAIL_FILES, COUPLE_ZONE_IDS, FIELDS as COUPLE_FIELDS, TAIL_FIELDS as COUPLE_TAIL_FIELDS, WHERE as COUPLE_WHERE,
} from '../couple.js';
import { createSound } from './sound.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
const textUrl = (path) => new URL(`../texts/${path}.json`, import.meta.url).href;

let person = null;      // { birth, m, n, portrait, keywords, character, gender, texts }
const who = { father: '', name: '' };
let current = null;     // the part of the reading that is being read
let filling = null;     // the part whose text is being built
let wanted = null;      // the part the reader was going to when the packages came up
let afterPay = null;    // or what the reader was about to do (the couple's reading)

// ── the journey: every stop is one place on the matrix, or two places read
// together, with its texts. It begins with the portrait of the amin too.
const PLACES = ['centre', 'left', 'tl', 'top', 'tr', 'right', 'br', 'bottom', 'bl',
  'top.mid', 'top.inner', 'right.mid', 'right.inner', 'bottom.mid', 'bottom.inner',
  'loveMoney.love', 'loveMoney.mid', 'loveMoney.money'];
const CORNERS = ['tl', 'tr', 'br', 'bl'];
const SQUARE = [...CORNERS, 'tl'];
// `seats` light up, `beam` is the path of the line of light between them
const ROUTE = [
  { kind: 'portrait', id: 'portrait', seats: ['centre'] },
  ...PLACES.map((key) => ({ kind: 'place', id: key, seats: [key] })),
  { kind: 'tail', id: 'karmic-tails', seats: ['bottom.inner', 'bottom.mid', 'bottom'], beam: ['bottom.inner', 'bottom'] },
  { kind: 'many', id: 'sexuality', seats: ['centre', 'bottom.inner', 'bottom'], beam: ['centre', 'bottom'] },
  { kind: 'career', id: 'career', seats: ['top', 'loveMoney.money'] },
  { kind: 'many', id: 'parents', seats: ['left', 'left.mid', 'left.inner'], beam: ['left', 'left.inner'] },
  { kind: 'many', id: 'children', seats: ['left', 'left.mid', 'left.inner'], beam: ['left', 'left.inner'] },
  { kind: 'age', id: 'age-now', seats: [] },
  { kind: 'one', id: 'family-comfort', key: 'familyCentre', seats: CORNERS, beam: SQUARE },
  { kind: 'many', id: 'family-programmes', seats: CORNERS, beam: SQUARE },
  { kind: 'one', id: 'destiny-personal', key: 'purposes.personal', seats: ['left', 'top', 'right', 'bottom'], beam: ['left', 'top', 'right', 'bottom', 'left'] },
  { kind: 'one', id: 'destiny-social', key: 'purposes.social', seats: CORNERS, beam: SQUARE },
  { kind: 'one', id: 'destiny-spiritual', key: 'purposes.spiritual', seats: AROUND },
  { kind: 'one', id: 'destiny-planetary', key: 'purposes.planetary', seats: AROUND },
  ...LINKS.map(([id, prop]) => ({ kind: 'link', id, prop, seats: LINK_POINTS[id] })),
  ...POINT_PAIRS.map(([p, q]) => ({ kind: 'pair', id: `${p}+${q}`, seats: [p, q] })),
  { kind: 'famous', id: 'famous', seats: ['centre'] },
  { kind: 'booking', id: 'booking', seats: ['centre'] },
];
// the list of every stop, shown in the same column as a stop's text
const CONTENTS = { kind: 'contents', id: 'contents', seats: [] };
const GROUPS = [
  ['Таны хөрөг', ['portrait']], ['Матрицын цэгүүд', ['place']], ['Бүлгүүд', ['tail', 'many', 'career', 'age', 'one']],
  ['Зургаан холбоос', ['link']], ['Гол цэгүүдийн хослол', ['pair']], ['Алдартнууд', ['famous']], ['VIP уулзалт', ['booking']],
];
for (const stop of ROUTE) stop.group = GROUPS.find(([, kinds]) => kinds.includes(stop.kind))[0];
// chapters that read several places and the combinations of their numbers
const MANY = ROUTE.filter((stop) => stop.kind === 'many').map((stop) => stop.id);
const PLACE = {
  centre: 'Төв цэг · Амин тоо', familyCentre: 'Удмын төв',
  'left.mid': 'Зүүн дунд тоо', 'left.inner': 'Зүүн дотор тоо',
  'top.mid': 'Дээд дунд тоо', 'top.inner': 'Дээд дотор тоо',
  'right.mid': 'Баруун дунд тоо', 'right.inner': 'Баруун дотор тоо',
  'bottom.mid': 'Доод дунд тоо', 'bottom.inner': 'Доод дотор тоо',
  'loveMoney.love': 'Хайрын цэг', 'loveMoney.mid': 'Хайр, мөнгөний уулзвар', 'loveMoney.money': 'Мөнгөний цэг',
};
const ALL_CHAPTERS = CHAPTERS.flatMap((part) => part.chapters);
// the chapters read at one place: those that read that place alone, and for
// the eight outer points the decade that begins there
const chaptersAt = (key) => [
  ...ALL_CHAPTERS.filter((c) => c.at.length === 1 && c.at[0] === key),
  ...(key in POINT_AGES ? ALL_CHAPTERS.filter((c) => c.id === 'decades') : []),
];
const chapterOf = (id) => ALL_CHAPTERS.find((c) => c.id === id);
const partOf = (id) => CHAPTERS.find((part) => part.chapters.some((c) => c.id === id)).title;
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
// The small numbers on the lines have no name of their own («the upper middle number»
// says only where it stands, and the little map beside it shows that): they are named
// by what is read there.
const UNNAMED = ['top.mid', 'top.inner', 'right.mid', 'right.inner', 'bottom.mid', 'bottom.inner', 'left.mid', 'left.inner'];
function placeTitle(key, texts) {
  const read = UNNAMED.includes(key) ? chaptersAt(key).map((c) => nameOf(c, texts)) : [];
  return read.length ? read.slice(0, 2).join(' · ') : placeName(key);
}
// every text the journey shows: the chapters in the person's gender, the six
// links, and the combinations (written for a pair of places, or the general one)
const personTexts = () => (person.texts ??= loadTexts(person.gender, person.m));
// Only the entries of this reader's own numbers are fetched, from the split files
// (tools/split_texts.py): some 300 KB, where the whole files came to about 10 MB and
// stalled a phone while they were read. The shape handed on is the same as before.
function neededKeys(m) {
  const need = new Map();
  const add = (id, key) => { if (key == null) return; if (!need.has(id)) need.set(id, new Set()); need.get(id).add(String(key)); };
  for (const key of PLACES) for (const c of chaptersAt(key)) add(c.id, valueAt(m, key));
  for (const stop of ROUTE) {
    if (stop.kind === 'many') for (const key of chapterOf(stop.id).at) add(stop.id, valueAt(m, key));
    if (stop.kind === 'one') add(stop.id, valueAt(m, stop.key));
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
const TAIL_SEATS = ['bottom.inner', 'bottom.mid', 'bottom'];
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

// ── what a reading opens (owner, 2026-12-02; matrix/out/claude/structure-proposal.md):
// 0 free (the amin too portrait and the famous people with it), 1 the paid general
// reading, 2 VIP (everything else, with a day and time booked through the admin).
// Until QPay's QR is connected the «Төлбөр төлсөн» button simply opens the next tier;
// the real payment check replaces pay() then.
const PAID = ['personality', 'inner', 'core', 'comfort', 'partner', 'relationship-channel', 'career', 'money',
  'talents', 'body-karma', 'soul-mission', 'soul-challenge', 'age-now'];
const TIERS = ['Үнэгүй', 'Төлбөртэй тайлал', 'VIP'];
let tier = 0;
let vipTier = 0;
const needOf = (id) => (PAID.includes(id) ? 1 : 2);
const stopNeed = (stop) => {
  if (stop.kind === 'portrait' || stop.kind === 'famous' || stop.kind === 'contents') return 0;
  if (stop.kind === 'place') return Math.min(...chaptersAt(stop.id).map((c) => needOf(c.id)));
  if (stop.kind === 'age' || stop.kind === 'career') return 1;
  // the couple's reading is part of the paid reading (owner, 2026-12-03)
  if (mode === 'couple') return 1;
  return 2;
};
// closed chapters of a stop that is partly open: their names in one quiet line, and one
// way on (not a whole price list under every text)
function moreBlock(titles, level) {
  const more = make('div', 'more', '');
  more.append(make('p', '', titles.join(' · ')));
  const button = make('button', 'cta cta--small', 'Цааш унших');
  button.type = 'button';
  const here = filling;
  button.addEventListener('click', () => offer(level, here));
  more.append(button);
  return more;
}
// The way into the paid parts (owner, 2026-12-02): one lock per stop, and it shows the
// whole of what each package opens for this reader, stop by stop with their own numbers
// and figures, so nothing about the package is left to guess.
const PRICE = { 1: '49 999₮' };
let gateTexts = null;
// what a stop is about, in the reader's words: a package is first shown as a handful of
// such subjects with how many chapters each has, and only then as the full list
const TOPIC_OF = {
  centre: 'Таны мөн чанар',
  'top.mid': 'Авьяас', 'top.inner': 'Авьяас',
  'right.mid': 'Мөнгө', 'right.inner': 'Мөнгө', 'loveMoney.mid': 'Мөнгө', 'loveMoney.money': 'Мөнгө',
  'loveMoney.love': 'Хайр, харилцаа', 'bottom.inner': 'Хайр, харилцаа', sexuality: 'Хайр, харилцаа',
  'bottom.mid': 'Удмын үйлийн үр', 'karmic-tails': 'Удмын үйлийн үр', 'family-comfort': 'Удмын үйлийн үр', 'family-programmes': 'Удмын үйлийн үр',
  career: 'Ажил мэргэжил', 'age-now': 'Энэ насандаа', parents: 'Эцэг эх, хүүхэд', children: 'Эцэг эх, хүүхэд',
  booking: 'Мэргэжлийн хүнтэй уулзах цаг',
};
function topicOf(stop) {
  if (stop.kind === 'place' && stop.id in POINT_AGES) return 'Амьдралын үеүд';
  if (stop.kind === 'link') return 'Зургаан холбоос';
  if (stop.kind === 'pair') return 'Гол цэгүүдийн хослол';
  if (stop.id.startsWith('destiny-')) return 'Амьдралын зорилго';
  return TOPIC_OF[stop.id] ?? stop.group;
}
function topicList(items, withPaid) {
  const ul = make('ul', 'pack__topics', '');
  if (withPaid) ul.append(make('li', 'all', 'Төлбөртэй тайллын бүх бүлэг'));
  const topics = new Map();
  for (const item of items) topics.set(topicOf(item), [...(topics.get(topicOf(item)) ?? []), item]);
  for (const [topic, stops] of topics) {
    const li = make('li', '', topic);
    // the ages themselves say more than a count; a meeting is one thing, not «1 chapter»
    const ages = '';
    const note = ages || (stops[0].kind === 'booking' ? '' : `${stops.length} бүлэг`);
    if (note) li.append(make('small', '', note));
    ul.append(li);
  }
  return ul;
}
function lockBlock(titles, level) {
  const stops = route();
  const gate = make('section', 'gate', '');
  const open = stops.filter((s) => stopNeed(s) <= tier).length;
  const map = make('div', 'gate__map', '');
  for (const s of stops) map.append(make('i', stopNeed(s) <= tier ? 'on' : stopNeed(s) === 2 ? 'vip' : '', ''));
  gate.append(make('p', 'gate__lead', `Таны тайллын ${stops.length} бүлгээс ${open} нь нээлттэй байна`), map);
  const packs = make('div', 'gate__packs', '');
  for (const lvl of [1, 2].filter((l) => l > tier)) {
    const items = stops.filter((s) => stopNeed(s) === lvl);
    const pack = make('div', `pack${lvl === level ? ' pack--here' : ''}`, '');
    pack.append(make('h3', '', TIERS[lvl]));
    pack.append(make('p', 'pack__sub', lvl === 1 ? 'Ерөнхий дэлгэрэнгүй тайлал' : 'Бүрэн тайлал, мэргэжлийн хүнтэй уулзах цагтай'));
    const topics = topicList(items, lvl === 2 && tier < 1);
    // the couple's reading belongs to the paid reading and to VIP (owner, 2026-12-03)
    if (mode !== 'couple') {
      const li = make('li', '', 'Хосын зурхай');
      li.append(make('small', '', 'хосын матриц, тохирол'));
      // before the booked meeting, which stays the last line of VIP
      topics.insertBefore(li, [...topics.children].find((row) => row.textContent.startsWith('Мэргэжлийн')) ?? null);
    }
    pack.append(topics);
    // the paid reading has its price; VIP is arranged in person, so it has none
    if (PRICE[lvl]) pack.append(make('b', 'pack__price', PRICE[lvl]));
    const button = make('button', 'cta cta--small', lvl === 2 ? 'Цаг авах' : 'Төлбөр төлөх');
    button.type = 'button';
    // FOR NOW (owner, 2026-12-03, while the texts are being checked): «Цаг авах» opens
    // the VIP reading at once. It is to lead to the booking instead:
    //   closeOffer(); goTo(ROUTE.find((stop) => stop.kind === 'booking'));
    button.addEventListener('click', () => pay(lvl));
    pack.append(button);
    // the full list of what the package opens, stop by stop, folded under the subjects
    const list = make('details', 'pack__list', '');
    list.append(make('summary', '', `Бүгдийг харах · ${items.length} бүлэг`));
    pack.append(list);
    let group = '';
    for (const item of items) {
      if (item.group !== group) { group = item.group; list.append(make('h4', '', group)); }
      const [name, numbers] = gateTexts ? stopLabel(item, gateTexts) : [item.id, ''];
      const row = make('div', `pack__row${item === (wanted ?? current) ? ' here' : ''}`, '');
      row.append(stopIcon(item), make('span', '', name), make('b', '', numbers.replace(/-/g, ' · ')));
      list.append(row);
    }
    packs.append(pack);
  }
  gate.append(packs);
  return gate;
}

// ── VIP booking (deploy/booking/server.py behind /api/): the reader picks a day and
// a time and gets a code. The admin confirms or answers in admin.html; the answer
// shows here under the same code. The reader shows the code when coming in person.
const BOOKING_STATUS = {
  new: 'Хүлээгдэж байна', confirmed: 'Баталгаажсан', moved: 'Өөр цаг санал болгосон', declined: 'Цуцлагдсан', done: 'Уулзалт болсон',
};
const myCodes = () => { try { return JSON.parse(localStorage.getItem('bookings') ?? '[]'); } catch { return []; } };
const keepCode = (code) => { try { localStorage.setItem('bookings', JSON.stringify([...new Set([code, ...myCodes()])])); } catch { /* private window */ } };
const dayText = (day) => day.split('-').reverse().join('.');
function field(label, input) {
  const wrap = make('label', 'book-field', '');
  wrap.append(make('span', '', label), input);
  return wrap;
}
function bookingBlocks() {
  const out = [];
  // the reader's earlier bookings and what the admin answered
  for (const code of myCodes()) {
    const section = block(`Код ${code}`, '', []);
    const line = make('p', '', 'Шалгаж байна…');
    section.append(line);
    out.push(section);
    fetch(`/api/bookings/${code}`).then((r) => (r.ok ? r.json() : null)).then((b) => {
      if (!b) { line.textContent = 'Энэ захиалга олдсонгүй.'; return; }
      line.textContent = `${BOOKING_STATUS[b.status] ?? b.status} · ${dayText(b.day)}, ${b.time}`;
      if (b.reply) section.append(make('p', 'md__sum', b.reply));
    }).catch(() => { line.textContent = 'Холбогдож чадсангүй. Дараа дахин оролдоно уу.'; });
  }
  const form = block(myCodes().length ? 'Шинэ цаг захиалах' : 'Уулзах өдөр, цагаа сонгоно уу', '',
    [['', 'Мэргэжлийн хүн таны матрицыг бүтнээр нь уншиж, биечлэн зөвлөгөө өгнө. Захиалгыг тань админ хүлээн авч баталгаажуулна.']]);
  form.classList.add('booking');
  const name = Object.assign(document.createElement('input'), { type: 'text', maxLength: 80, value: who.name });
  const day = Object.assign(document.createElement('input'), { type: 'date', min: new Date(Date.now() + 864e5).toISOString().slice(0, 10) });
  const time = document.createElement('select');
  for (let h = 10; h <= 18; h += 1) time.append(new Option(`${h}:00`, `${h}:00`));
  const note = Object.assign(document.createElement('textarea'), { rows: 3, maxLength: 500 });
  const error = make('p', 'birth__error', '');
  const send = make('button', 'chapter__open', 'Захиалах');
  send.type = 'button';
  send.addEventListener('click', async () => {
    if (!day.value) { error.textContent = 'Өдрөө сонгоно уу.'; return; }
    send.disabled = true;
    error.textContent = '';
    const response = await fetch('/api/bookings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.value, birth: person.birth, gender: person.gender, day: day.value, time: time.value, note: note.value }),
    }).catch(() => null);
    const booked = response?.ok ? await response.json() : null;
    send.disabled = false;
    if (!booked) { error.textContent = 'Захиалга илгээгдсэнгүй. Дахин оролдоно уу.'; return; }
    keepCode(booked.code);
    const done = block('Таны захиалга илгээгдлээ', '', [['', `Таны код: ${booked.code}`],
      ['', 'Энэ кодыг хадгалаарай. Админ баталгаажуулсны дараа хариу нь энд гарна. Уулзалтад ирэхдээ кодоо үзүүлнэ.']]);
    done.querySelector('p').className = 'blessing';
    form.replaceWith(done);
  });
  form.append(field('Нэр', name), field('Өдөр', day), field('Цаг', time), field('Асуух зүйл', note), error, send);
  out.push(form);
  return out;
}

// the name of a stop in the contents, and the numbers it reads
function stopLabel(stop, texts) {
  const m = subject();
  const numbers = (keys) => keys.map((key) => valueAt(m, key)).join(' · ');
  if (stop.kind === 'compat') return ['Амин тоогоор тохирол', `${couple.a} + ${couple.b}`];
  if (stop.kind === 'zone') return [texts.zones[stop.id]?.name ?? stop.zone.name, numbers(stop.zone.at)];
  if (stop.kind === 'portrait') return [person.portrait?.title ?? 'Хөрөг', String(m.points.centre)];
  if (stop.kind === 'place') return [placeTitle(stop.id, texts), String(valueAt(m, stop.id))];
  if (stop.kind === 'link') return [texts.links[stop.id]?.name ?? stop.id, String(m[stop.prop].value)];
  if (stop.kind === 'pair') return [`${POINT_NAMES[stop.seats[0]]} ба ${POINT_NAMES[stop.seats[1]].toLowerCase()}`, numbers(stop.seats).replace(' · ', ' + ')];
  if (stop.kind === 'famous') return [texts.famous?.title ?? 'Алдартнууд', ''];
  if (stop.kind === 'booking') return ['Уулзах цаг захиалах', ''];
  const name = nameOf(chapterOf(stop.id), texts);
  if (stop.kind === 'one') return [name, String(valueAt(m, stop.key))];
  if (stop.kind === 'age') return [name, ''];
  if (stop.kind === 'tail') return [name, tailCode(m).split('-').reverse().join('-')];
  return [name, numbers(stop.seats)];
}

// the pictures of the figures behind a stop's numbers, side by side (the figure of a
// number is its face: a number is never shown bare, like a page number)
function figureArt(numbers, most) {
  const art = make('div', 'art', '');
  const seen = [...new Set((numbers.match(/\d+/g) ?? []).map(Number))].filter((n) => PICTURES.has(n)).slice(0, most);
  for (const n of seen) {
    const img = new Image();
    img.src = asset(`figures/t/${n}.webp`); img.alt = FIGURES[n].name; img.loading = 'lazy'; img.decoding = 'async';
    art.append(img);
  }
  art.classList.add(seen.length ? `art--${seen.length}` : 'art--none');
  return art;
}

// the art of a stop: the famous people who share the reader's karmic tail where free
// pictures of them exist, otherwise the figure of the stop's one number
function stopArt(stop, numbers, texts, most) {
  const known = stop.kind === 'tail' ? (texts?.tailFamous ?? []).filter((p) => texts.photos?.[p.name]).slice(0, most) : [];
  // a figure belongs to one number: a stop of several numbers shows none
  if (!known.length) return figureArt(new Set(numbers.match(/\d+/g) ?? []).size > 1 ? '' : numbers, most);
  const art = make('div', `art art--${known.length} art--people`, '');
  for (const p of known) {
    const img = new Image();
    img.src = asset(`famous/${texts.photos[p.name]}.webp`); img.alt = p.name; img.title = p.name; img.loading = 'lazy'; img.decoding = 'async';
    art.append(img);
  }
  art.names = known.map((p) => p.name);
  return art;
}
// what one stop says: [kicker, title, blocks]
function stopContent(stop, texts) {
  const m = subject();
  if (stop.kind === 'contents') {
    return [mode === 'couple' ? couple.names.join(' + ') : 'Аялал', 'Агуулга', [...new Set(route().map((s) => s.group))].map((title) => {
      const section = make('section', 'toc', '');
      section.append(make('h3', '', title));
      const grid = make('div', 'toc__grid', '');
      for (const item of route().filter((s) => s.group === title)) {
        const [name, numbers] = stopLabel(item, texts);
        const need = stopNeed(item);
        const card = make('button', `card${need > tier ? ' locked' : ''}`, '');
        card.type = 'button';
        const art = stopArt(item, numbers, texts, 3);
        card.append(art.classList.contains('art--none') ? stopIcon(item) : art);
        if (numbers) card.append(make('b', `card__num${numbers.length > 12 ? ' long' : ''}`, numbers.replace(/-/g, ' · ')));
        card.append(make('span', 'card__name', name));
        if (need > tier) card.append(make('small', `toc__tier${need === 2 ? ' vip' : ''}`, need === 2 ? 'VIP' : 'Төлбөртэй'));
        card.addEventListener('click', () => goTo(item));
        grid.append(card);
      }
      section.append(grid);
      return section;
    })];
  }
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
    // one chapter in two parts (owner, 2026-12-02): the age the person is in
    // now, then the task the seven generations left, from the age it applies
    const now = currentAge(m);
    const next = nextAge(m);
    const out = [];
    const locked = [];
    if (now) {
      const rewritten = rwText(texts, 'age-now', now.value);
      const entry = texts.chapters['age-now']?.[now.value];
      if (tier < 1) locked.push([nameOf(c, texts), 1]);
      else out.push(rewritten ? mdBlock(numberName(now.value), `Одоо ${now.years} настай`, rewritten)
        : block(numberName(now.value), '', entry ? fieldRows(entry) : [['', TALENTS[now.value].text]]));
    }
    const task = next && rwText(texts, 'age-next', next.value);
    if (task) {
      const from = String(next.from).replace('.', ',');
      if (tier < 2) locked.push([texts.rw['age-next'].name, 2]);
      else out.push(mdBlock(texts.rw['age-next'].name, `${numberName(next.value)} · ${from} наснаас эхэлнэ`, task));
    }
    if (locked.length) out.push(moreBlock(locked.map(([t]) => t), Math.min(...locked.map(([, l]) => l))));
    return [now ? `Одоо · ${now.years} нас` : partOf(c.id), nameOf(c, texts), out];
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
  if (stop.kind === 'place') {
    const key = stop.id;
    const n = valueAt(m, key);
    const age = POINT_AGES[key];
    // the decade that begins at an outer point is read for that age where it is written
    const decade = texts.chapters['decades-age']?.[age]?.[n];
    // the rewritten decade speaks of adult life, so childhood (0 and 10) keeps its own age text
    const own = (id) => (id === 'decades' && age < 20 && decade ? null : rwText(texts, id, n));
    const rwDecade = own('decades');
    const locked = [];
    const blocks = chaptersAt(key).filter((ch) => own(ch.id) || (texts.chapters[ch.id]?.[n] && !(decade && ch.id === 'decades'))).map((ch) => {
      const title = ch.id === 'decades' ? POINT_MEANINGS[key]?.word ?? nameOf(ch, texts) : nameOf(ch, texts);
      const rewritten = own(ch.id);
      if (needOf(ch.id) > tier) { locked.push([title, needOf(ch.id)]); return null; }
      return rewritten ? mdBlock(title, '', rewritten) : block(title, ch.asks, fieldRows(texts.chapters[ch.id][n]));
    }).filter(Boolean);
    const decadeTitle = POINT_MEANINGS[key]?.word ?? '';
    if (decade && !rwDecade) {
      if (needOf('decades') > tier) locked.push([decadeTitle, needOf('decades')]);
      else blocks.push(block(decadeTitle, decade.title, [['', decade.text], ['Энэ арван жилийн сургамж', decade.lesson]]));
    }
    if (locked.length) blocks.push(moreBlock(locked.map(([t]) => t), Math.min(...locked.map(([, l]) => l))));
    return [placeTitle(key, texts), numberName(n), blocks];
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
const SVG = 'http://www.w3.org/2000/svg';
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
// `m` gives the numbers; without it the seats stand empty. `still` leaves out the drawing-in.
function drawMatrix(svg, m, { still = false } = {}) {
  drawn += 1;
  svg.classList.toggle('still', still);
  const pt = (key) => SEAT[key].map(f1).join(' ');
  let h = `<defs><radialGradient id="mxg${drawn}"><stop offset="0" stop-color="#e3cf9a" stop-opacity=".5"/><stop offset="1" stop-color="#e3cf9a" stop-opacity="0"/></radialGradient></defs>`;
  h += `<circle class="glow" r="150" fill="url(#mxg${drawn})" style="--o:.55"/>`;
  h += `<circle class="ln" r="${R}" pathLength="1" transform="rotate(180)"/><circle class="rim2" r="${R + 22}" style="--o:.25"/>`;
  const poly = (keys, d) => `<path class="ln" pathLength="1" style="--d:${d}s" d="M${keys.map(pt).join('L')}Z"/>`;
  h += poly(['left', 'top', 'right', 'bottom'], 0.5) + poly(['tl', 'tr', 'br', 'bl'], 0.9);
  [['left', 'right'], ['top', 'bottom'], ['tl', 'br'], ['tr', 'bl']].forEach(([a, b], i) => {
    h += `<path class="ln thin" pathLength="1" style="--d:${1.3 + i * 0.12}s" d="M${pt(a)}L${pt(b)}"/>`;
  });
  h += `<path class="ln thin" pathLength="1" style="--d:1.8s" d="M${pt('bottom.inner')}L${pt('right.inner')}"/>`;
  // the years between two seats: seven marks on the rim
  AROUND.forEach((key, i) => {
    for (let j = 1; j <= 7; j += 1) {
      const [x, y] = polar(ANGLE[key] + (j * 45) / 8, R);
      h += `<circle class="tick" cx="${f1(x)}" cy="${f1(y)}" r="${j === 4 ? 4 : 2.2}" style="--d:${(1.6 + (i * 8 + j) * 0.012).toFixed(2)}s;--o:.7"/>`;
    }
  });
  const node = (key, n, r, cls, d) => `<g transform="translate(${pt(key)})"><g class="nd ${cls}" data-k="${key}" style="--d:${d.toFixed(2)}s"><circle r="${r}"/><text>${n ?? ''}</text></g><circle class="halo" r="${r}"/></g>`;
  AROUND.forEach((key, i) => {
    const line = m?.lines[key]; const d = 1.9 + i * 0.11;
    h += node(`${key}.inner`, line?.inner, 22, 's', d + 0.5);
    h += node(`${key}.mid`, line?.mid, 24, 's', d + 0.35);
    h += node(key, m?.points[key], 38, '', d);
  });
  for (const part of ['love', 'mid', 'money']) h += node(`loveMoney.${part}`, m?.loveMoney[part], 17, 'xs', 3.1);
  h += node('centre', m?.points.centre, 62, 'c', 3.0);
  svg.innerHTML = h;
}
function light(svg, seats) {
  const on = new Set(seats ?? []);
  for (const el of svg.querySelectorAll('.nd')) el.classList.toggle('on', on.has(el.dataset.k));
}
// a little map of the matrix with the places of a stop lit
function placeIcon(keys) {
  const at = (key) => (SEAT[key] ? SEAT[key].map((v) => (v / R).toFixed(3)) : null);
  const pts = (list) => list.map((key) => at(key).join(',')).join(' ');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-1.3 -1.3 2.6 2.6');
  svg.setAttribute('class', 'where');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<circle class="where__ring" r="1"/><polygon points="${pts(['left', 'top', 'right', 'bottom'])}"/><polygon points="${pts(['tl', 'tr', 'br', 'bl'])}"/>`
    + keys.map(at).filter(Boolean).map(([x, y]) => `<circle class="where__dot" cx="${x}" cy="${y}" r="0.17"/>`).join('');
  return svg;
}
const stopIcon = (stop) => placeIcon(stop.seats);

// ── the views: the home page, the two forms, the matrix being drawn, the reading
const VIEWS = ['home', 'formv', 'pairv', 'reveal', 'read'];
let view = 'home';
function enter(next) {
  view = next;
  closeOffer();
  for (const id of VIEWS) $(id).hidden = id !== next;
  document.body.dataset.view = next;
  window.scrollTo(0, 0);
  $('lockbar').hidden = true;
  if (next === 'formv') setStep(1);
  if (next === 'home') reveal();
}
// things come out of the dark as they are reached
const rv = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); rv.unobserve(e.target); }
}), { rootMargin: '0px 0px -12% 0px' });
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
  $('wcount').textContent = `${n} / 2`;
  $('wnext').textContent = n === 2 ? 'Матрицаа нээх' : 'Үргэлжлүүлэх';
  $('error').textContent = '';
  markReady();
}
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (step === 2) { submit(); return; }
  if (!gender) { $('error').textContent = 'Хүйсээ сонгоно уу.'; return; }
  setStep(2);
  $('year').focus({ preventScroll: true });
});
$('wback').addEventListener('click', () => { if (step === 2) setStep(1); else enter(person ? 'read' : 'home'); });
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
for (const el of document.querySelectorAll('[data-open]')) el.addEventListener('click', (e) => { e.preventDefault(); enter('formv'); });
for (const el of document.querySelectorAll('[data-home]')) el.addEventListener('click', (e) => { e.preventDefault(); enter('home'); });

// While the matrix draws itself, what has been worked out is told line by line.
const REVEAL_T = 5.6;
let revealTimer = 0;
function showReveal() {
  const lines = mode === 'couple'
    ? [couple.names.join(' ба '), `Амин тоо: ${couple.a} ба ${couple.b}`]
    : [`Төрсөн өдөр: ${person.birth.replace(/-/g, '.')}`, `Амин тоо: ${numberName(person.n)}`, `Таны дүр: ${FIGURES[person.n].name}`];
  $('calc-title').textContent = mode === 'couple' ? 'Хосын матриц' : 'Таны матриц';
  const each = (REVEAL_T - 2) / lines.length;
  $('calc-list').replaceChildren(...lines.map((text, k) => {
    const li = make('li', '', text);
    li.style.setProperty('--at', `${(1.2 + k * each).toFixed(2)}s`);
    return li;
  }));
  drawMatrix($('mx-reveal'), subject());
  enter('reveal');
  clearTimeout(revealTimer);
  revealTimer = setTimeout(openRead, REVEAL_T * 1000);
}
$('reveal').addEventListener('click', () => { clearTimeout(revealTimer); openRead(); });

async function submit() {
  const [year, month, day] = ['year', 'month', 'day'].map((id) => Number($(id).value.trim()));
  const error = $('error');
  error.textContent = '';
  if (!isValidDate(year, month, day)) { error.textContent = 'Төрсөн он, сар, өдрөө зөв оруулна уу.'; return; }
  if (!gender) { error.textContent = 'Хүйсээ сонгоно уу.'; return; }
  const m = computeMatrix({ year, month, day }, 'hand');
  const n = m.points.centre;
  const read = (path) => fetch(textUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const [texts, energy] = await Promise.all([read(`by-gender/${gender}/portrait`), read(`numbers/${n}`)]);
  const character = String(energy?.sections?.character ?? '').split(/\n\n+/).filter(Boolean);
  who.name = $('name').value.trim();
  who.father = $('father').value.trim();
  tier = vipTier; // a new reading starts free (an admin opening a booking sees it all)
  const birth = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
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
// the number of a part is shown as the card of its figure
function cards(numbers) {
  const wrap = make('span', 'pcs', '');
  for (const n of numbersOf(numbers).slice(0, 3)) {
    const card = make('span', 'pc', '');
    const img = new Image();
    img.src = asset(`figures/t/${n}.webp`); img.alt = FIGURES[n].name; img.loading = 'lazy'; img.decoding = 'async';
    card.append(img, make('i', '', String(n)));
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
  filling = stop;
  const [, title, blocks] = stopContent(stop, readTexts);
  filling = null;
  body.append(...blocks.filter(Boolean));
  // a first heading that only repeats the part's name is left out
  const same = (text) => String(text ?? '').replace(/[-·\s]+/g, ' ').trim().toLowerCase();
  const head = body.querySelector(':scope > section:first-of-type > h3');
  const name = sec.querySelector('h3').textContent;
  if (head && [title, name].some((t) => same(head.textContent) === same(t))) head.hidden = true;
}
const spy = new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) setCurrent(e.target.stop);
}), { rootMargin: '-35% 0px -55% 0px' });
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
  img.src = asset(`figures/${n}.jpg`); img.alt = FIGURES[n].name; img.decoding = 'async';
  const story = make('div', '', '');
  const text = make('p', 'short', FIGURES[n].story);
  const more = make('button', 'textbtn', 'Дэлгэрэнгүй');
  more.type = 'button';
  more.addEventListener('click', () => { const open = text.classList.toggle('short'); more.textContent = open ? 'Дэлгэрэнгүй' : 'Хураах'; });
  story.append(make('p', 'tag', 'Таны дүр'), text, more);
  fig.append(img, story);
  out.push(fig);
  return out;
}
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV'];
async function buildRead() {
  const texts = await (mode === 'couple' ? couple.texts : personTexts());
  readTexts = texts; gateTexts = texts;
  drawMatrix(mx2, subject(), { still: true });
  current = null;
  $('where').replaceChildren();
  spy.disconnect(); near.disconnect();
  parts.clear();
  art.replaceChildren(...readHead());
  const stops = route();
  let group = ''; let count = 0;
  for (const stop of stops) {
    if (stop.group !== group) {
      group = stop.group;
      const head = make('header', 'group', '');
      head.append(make('p', 'tag', ROMAN[count] ?? ''), make('h2', '', group));
      count += 1;
      art.append(head);
    }
    const [name, numbers] = stopLabel(stop, texts);
    const closed = isClosed(stop);
    const sec = make('section', `part${closed ? ' part--lock' : ''}`, '');
    sec.stop = stop;
    const head = make('div', 'part__h', '');
    const names = make('div', 'part__names', '');
    const own = numbersOf(numbers);
    const sub = own.length === 1 ? numberName(own[0]) : numbers.replace(/-/g, ' · ');
    names.append(make('h3', '', name), make('span', 'part__sub', sub));
    head.append(cards(numbers), names);
    sec.append(head);
    if (closed) {
      const need = stopNeed(stop);
      const open = make('button', `part__tag${need === 2 ? ' vip' : ''}`, TIERS[need]);
      open.type = 'button';
      head.append(open);
      head.addEventListener('click', () => offer(need, stop));
    } else {
      sec.append(make('div', 'part__body', ''));
      near.observe(sec);
    }
    spy.observe(sec);
    parts.set(stop, sec);
    art.append(sec);
  }
  // what is still closed, package by package, closes the document
  if (mode !== 'couple' && tier < 2) {
    const head = make('header', 'group', '');
    head.append(make('p', 'tag', ROMAN[count] ?? ''), make('h2', '', 'Тайллын багцууд'));
    art.append(head, lockBlock(null, tier + 1));
  }
  const end = make('div', 'art__end', '');
  const way = (text, act) => { const b = make('button', 'btn btn--ghost', text); b.type = 'button'; b.addEventListener('click', act); end.append(b); };
  if (mode === 'couple') way('Өөрийн матриц', backToPerson); else way('Хосын тохирол', askPartner);
  way('Өөр өдөр', () => enter('formv'));
  art.append(end);
  const open = stops.filter((stop) => stopNeed(stop) <= tier).length;
  $('lockbar').hidden = mode === 'couple' || tier >= 2;
  $('lockbar-text').textContent = `${stops.length} бүлгээс ${open} нь нээлттэй`;
  return texts;
}
async function openRead() {
  if (mode !== 'couple' && !person) return;
  enter('read');
  await buildRead();
}
// to a part of the reading: a closed one brings up the packages, an open one is written and brought into view
async function goTo(stop) {
  if (!stop) return;
  if (isClosed(stop)) { offer(stopNeed(stop), stop); return; }
  closeOffer();
  if (view !== 'read') await openRead();
  fill(stop);
  parts.get(stop)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
// the stop that reads one seat: its own stop, or in a couple matrix the zone that reads that place alone
const placeStop = (key) => route().find((stop) => (stop.kind === 'place' && stop.id === key)
  || (stop.kind === 'zone' && stop.zone.at.length === 1 && stop.zone.at[0] === key)) ?? null;
mx2.addEventListener('click', (e) => {
  const node = e.target.closest('.nd');
  if (!node) return;
  goTo(placeStop(node.dataset.k) ?? placeStop(node.dataset.k.split('.')[0]));
});
$('lockbar-go').addEventListener('click', () => offer(tier + 1));

// ── the packages: a window over the page, so closing it loses nothing.
// Until QPay's QR is connected «Төлбөр төлөх» simply opens the next tier; the real
// payment check replaces pay() then.
function pay(level) {
  tier = Math.max(tier, level);
  const next = wanted;
  const then = afterPay;
  closeOffer();
  if (then) { then(); return; }
  buildRead().then(() => { if (next && !isClosed(next)) goTo(next); });
}
async function offer(level, stop = null) {
  wanted = stop;
  gateTexts ??= await (mode === 'couple' ? couple.texts : personTexts());
  $('offer-body').replaceChildren(lockBlock(null, level));
  const el = $('offer');
  el.hidden = false;
  $('offer-box').scrollTop = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
}
function closeOffer() {
  const el = $('offer');
  if (el.hidden) return;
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

// ── the home page: the matrix behind the first screen, and the 22 figures as cards
drawMatrix($('mx-hero'), null);
const cardView = $('cardview');
function openCard(n) {
  $('cardview-img').src = asset(`figures/${n}.jpg`);
  $('cardview-kicker').replaceChildren(make('b', '', String(n)), ` ${TALENTS[n].name}`);
  $('cardview-name').textContent = FIGURES[n].name;
  $('cardview-lead').textContent = TALENTS[n].text;
  $('cardview-story').textContent = FIGURES[n].story;
  cardView.hidden = false;
  cardView.querySelector('.cardview__box').scrollTop = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => cardView.classList.add('on')));
}
function closeCard() {
  if (cardView.hidden) return;
  cardView.classList.remove('on');
  setTimeout(() => { if (!cardView.classList.contains('on')) cardView.hidden = true; }, 350);
}
for (let n = 1; n <= 22; n += 1) {
  const card = make('button', 'fcard', '');
  card.type = 'button';
  card.setAttribute('aria-label', `${n}, ${FIGURES[n].name}`);
  const inner = make('span', 'fcard__in', '');
  const img = new Image();
  img.src = asset(`figures/${n}.jpg`); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
  inner.append(make('i', '', String(n)), img, make('b', '', FIGURES[n].name));
  card.append(inner);
  card.addEventListener('click', () => openCard(n));
  $('strip').append(card);
}
$('cardview-close').addEventListener('click', closeCard);
cardView.addEventListener('click', (e) => { if (e.target === cardView) closeCard(); });
$('cardview-go').addEventListener('click', () => { closeCard(); enter('formv'); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeCard(); closeOffer(); } });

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
function endFilm() {
  if (!filmOn) return;
  filmOn = false;
  document.body.classList.remove('filming');
  filmv.pause();
  film.classList.add('out');
  setTimeout(() => film.remove(), 1300);
  // the first screen draws itself as the film leaves
  for (const a of $('home').getAnimations({ subtree: true })) { a.cancel(); a.play(); }
  reveal();
}
if (noFilm) film.remove();
else {
  document.body.classList.add('filming');
  filmv.src = asset(innerWidth < 900 ? 'film-all-720.mp4' : 'film-all-1080.mp4');
  const go = $('film-go');
  const ready = () => { go.disabled = false; film.classList.add('ready'); };
  filmv.addEventListener('canplay', ready, { once: true });
  setTimeout(ready, 5000);
  filmv.addEventListener('ended', endFilm);
  filmv.addEventListener('error', endFilm);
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
window.seek = (t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t * 1000; });
