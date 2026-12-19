// The reader's matrix to keep (owner, 2026-12-19): each of the 22 numbers has a matrix of its
// own, painted for that number (assets/matrix/N.jpg, 2048 square, made on Higgsfield from the
// seat plate so every seat sits where the site draws it). The reader's numbers are written
// into the seats here, in the browser, so nothing leaves the reader's device.
// Two shapes: an A4 sheet to print, and a phone background for a paid reading.
import { TALENTS } from '../talents.js';
import { FIGURES } from './figures.js?v=229';

const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
const load = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });

// the light of each number's painting: the ink of its numbers and the colour of its words
const INK = {
  1: { ink: '#f4e6ff', word: '#d7b56e' }, 2: { ink: '#f1efff', word: '#c9c3ea' }, 3: { ink: '#f6e7b0', word: '#e3c77a' },
  4: { ink: '#fbe7b0', word: '#e2bd62' }, 5: { ink: '#f7e2bd', word: '#d6a866' }, 6: { ink: '#ffe6ea', word: '#e6a9a6' },
  7: { ink: '#ffe2a8', word: '#e9b46a' }, 8: { ink: '#eaf6f4', word: '#bfd8cc' }, 9: { ink: '#eef3ff', word: '#c9d6ee' },
  10: { ink: '#fff0c2', word: '#8fd3c8' }, 11: { ink: '#ffe3b8', word: '#e7a45c' }, 12: { ink: '#f5ecff', word: '#cdb8e2' },
  13: { ink: '#ffe6c4', word: '#e0a36a' }, 14: { ink: '#fff1d0', word: '#d9c08a' }, 15: { ink: '#ffdcd0', word: '#d98a7a' },
  16: { ink: '#ffe3bf', word: '#e8a45e' }, 17: { ink: '#eafcff', word: '#a6dbe6' }, 18: { ink: '#f2eaff', word: '#d1bd8a' },
  19: { ink: '#fff6d6', word: '#f0c464' }, 20: { ink: '#fff1cf', word: '#e2c07a' }, 21: { ink: '#fbeec8', word: '#d9b56a' },
  22: { ink: '#f0f8ff', word: '#b9d4ee' },
};
const inkOf = (n) => INK[n] ?? { ink: '#f3e2b0', word: '#d9b56a' };

// the plate's seats: centre in the middle, the circle (radius 400 on the site) 737.3 of 2048
const PLATE = 2048; const PLATE_R = 737.3;

// the reader's numbers, read from a still matrix drawn on the page, as fractions of its box
function numbersOf(svg) {
  const vb = svg.viewBox.baseVal;
  const base = svg.getScreenCTM().inverse();
  return [...svg.querySelectorAll('text')].filter((el) => el.textContent).map((el) => {
    const box = el.getBBox();
    const m = base.multiply(el.getScreenCTM());
    const p = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(m);
    const cs = getComputedStyle(el);
    // in site units: the centre at 0, the circle at 400
    return { text: el.textContent, x: p.x, y: p.y, size: parseFloat(cs.fontSize) * m.a, heart: Boolean(el.closest('[data-k="centre"]')) };
  });
}

// a line of text stands in the middle of its place by its ink
function inked(ctx, text, x, y) {
  const m = ctx.measureText(text);
  ctx.fillText(text, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}
function fit(ctx, text, face, size, width) {
  let s = size; ctx.font = face(s);
  while (s > 10 && ctx.measureText(text).width > width) { s -= 1; ctx.font = face(s); }
  return s;
}
function dateLine(ctx, text, x, y, size) {
  const parts = text.split(/(\d+)/).filter(Boolean);
  const face = (s) => (/\d/.test(s) ? `400 ${size}px Prata, "Cormorant Garamond", serif` : `500 ${size}px "Cormorant Garamond", serif`);
  let width = 0; for (const s of parts) { ctx.font = face(s); width += ctx.measureText(s).width; }
  ctx.textAlign = 'left';
  let at = x - width / 2;
  for (const s of parts) { ctx.font = face(s); ctx.fillText(s, at, y); at += ctx.measureText(s).width; }
  ctx.textAlign = 'center';
}
// the colour at the plate's edge, which the rest of the page takes
function edgeColour(plate) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(plate, 0, 0, 64, 64);
  const d = x.getImageData(0, 0, 64, 64).data; let r = 0; let g = 0; let b = 0; let n = 0;
  for (let i = 0; i < 64; i += 1) for (const [px, py] of [[i, 0], [i, 63], [0, i], [63, i]]) { const k = (py * 64 + px) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n += 1; }
  return [r / n, g / n, b / n].map(Math.round);
}

// the painting with the reader's numbers in its seats, drawn at (cx, cy) with the given width
function drawPlate(ctx, plate, numbers, n, cx, cy, width, round = false, band = 0.07) {
  const s = width / PLATE; const u = (PLATE_R * s) / 400;
  // its edge melts into the page
  const c = Object.assign(document.createElement('canvas'), { width: PLATE, height: PLATE });
  const x = c.getContext('2d'); x.drawImage(plate, 0, 0, PLATE, PLATE);
  // only a narrow band at each side fades, so what the painting holds in its corners stays
  x.globalCompositeOperation = 'destination-in';
  // on the page it melts round, into the page's own night
  if (round) {
    const g = x.createRadialGradient(PLATE / 2, PLATE / 2, PLATE * 0.36, PLATE / 2, PLATE / 2, PLATE * 0.5);
    g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    x.fillStyle = g; x.fillRect(0, 0, PLATE, PLATE);
  } else for (const [x0, y0, x1, y1] of [[0, 0, PLATE, 0], [0, 0, 0, PLATE]]) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0, 0, 0, 0)'); g.addColorStop(band, '#000'); g.addColorStop(1 - band, '#000'); g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    x.fillStyle = g; x.fillRect(0, 0, PLATE, PLATE);
  }
  ctx.drawImage(c, cx - width / 2, cy - width / 2, width, width);
  const { ink } = inkOf(n);
  ctx.textAlign = 'center';
  for (const num of numbers) {
    const size = num.size * u * (num.heart ? 1.05 : 1);
    ctx.font = `400 ${size}px Prata, serif`;
    ctx.fillStyle = ink;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'; ctx.shadowBlur = size * 0.25;
    inked(ctx, num.text, cx + num.x * u, cy + num.y * u);
  }
  ctx.shadowBlur = 0;
}

async function ready() {
  const faces = ['600 60px "Cormorant Garamond"', '500 60px "Cormorant Garamond"', '400 40px Prata', '500 24px "Golos Text"'];
  await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f, '0123456789 АБВӨҮ'))), new Promise((r) => setTimeout(r, 4000))]);
}

/**
 * svg = a still matrix drawn on the page, n = amin too, names = [surname, name],
 * birth = 'YYYY-MM-DD', shape = 'a4' | 'phone'. Resolves to a JPEG blob.
 */
export async function matrixSheet(svg, { n, names, birth, shape = 'a4' }) {
  await ready();
  const plate = await load(asset(`matrix/${n}.jpg`));
  const numbers = numbersOf(svg);
  const phone = shape === 'phone';
  // A4 at 300 dots an inch, or a phone screen (1179 x 2556); laid out 1000 wide
  const W = phone ? 1179 : 2480; const H = phone ? 2556 : 3508; const K = W / 1000; const PH = H / K;
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  ctx.scale(K, K);
  const [r, g, b] = edgeColour(plate);
  const { word } = inkOf(n);
  ctx.fillStyle = `rgb(${r}, ${g}, ${b})`; ctx.fillRect(0, 0, 1000, PH);
  // a little light round the matrix, darker toward the page's edge
  const glow = ctx.createRadialGradient(500, phone ? 1240 : 600, 200, 500, phone ? 1240 : 600, phone ? 1300 : 1000);
  glow.addColorStop(0, 'rgba(0, 0, 0, 0)'); glow.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 1000, PH);

  const name = names.filter(Boolean).join(' ');
  const date = birth.replace(/-/g, '.');
  ctx.textAlign = 'center';
  if (phone) {
    // the clock's place at the top stays quiet; the matrix sits under it, the name at the foot
    drawPlate(ctx, plate, numbers, n, 500, 1240, 1080, false, 0.2);
    ctx.fillStyle = word; ctx.font = '500 16px "Golos Text", sans-serif';
    ctx.letterSpacing = '6px'; ctx.fillText(`АМИН ТОО ${n} · ${FIGURES[n].name.toUpperCase()}`, 500, 1890); ctx.letterSpacing = '0px';
    if (name) { ctx.fillStyle = '#f5ecd6'; fit(ctx, name, (s) => `600 ${s}px "Cormorant Garamond", serif`, 52, 820); ctx.fillText(name, 500, 1960); }
    ctx.fillStyle = 'rgba(245, 236, 214, 0.75)'; dateLine(ctx, date, 500, 2010, 30);
  } else {
    ctx.fillStyle = word; ctx.font = '500 15px "Golos Text", sans-serif';
    ctx.letterSpacing = '7px'; ctx.fillText('ХУВЬ ТАВИЛАНГИЙН МАТРИЦ', 500, 92); ctx.letterSpacing = '0px';
    drawPlate(ctx, plate, numbers, n, 500, 610, 1060);
    ctx.fillStyle = word; ctx.font = '500 17px "Golos Text", sans-serif';
    ctx.letterSpacing = '7px'; ctx.fillText(`АМИН ТОО ${n}`, 500, 1150); ctx.letterSpacing = '0px';
    if (name) { ctx.fillStyle = '#f5ecd6'; fit(ctx, name, (s) => `600 ${s}px "Cormorant Garamond", serif`, 72, 860); ctx.fillText(name, 500, 1232); }
    ctx.fillStyle = 'rgba(245, 236, 214, 0.8)'; dateLine(ctx, date, 500, 1284, 34);
    ctx.fillStyle = word; ctx.font = '500 30px "Cormorant Garamond", serif';
    ctx.fillText(`${FIGURES[n].name} · ${TALENTS[n].name}`, 500, 1336);
    ctx.fillStyle = 'rgba(245, 236, 214, 0.45)'; ctx.font = '500 12px "Golos Text", sans-serif';
    ctx.letterSpacing = '5px'; ctx.fillText('MERGEN-ARD.COM', 500, 1384); ctx.letterSpacing = '0px';
  }
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

/** The reader's own matrix to look at on the page: the number's painting (a lighter copy)
 * with the reader's numbers in its seats, as a square canvas `size` pixels wide. */
export async function matrixPreview(svg, { n, size = 1000 }) {
  await ready();
  const plate = await load(asset(`matrix/s/${n}.jpg`));
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const ctx = canvas.getContext('2d');
  drawPlate(ctx, plate, numbersOf(svg), n, size / 2, size / 2, size, true);
  return canvas;
}
