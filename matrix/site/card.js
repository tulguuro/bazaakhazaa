// The reader's matrix as a sheet to keep and print (owner, 2026-12-19): an A4 page with the
// drawn matrix, the reader's own figure card, surname, name and birth date. Each of the 22
// numbers has its own sheet: the number's painting, softened, is the night behind the
// matrix, and its card stands at the foot. Made in the browser from a still matrix drawn
// on the page, so it is the same drawing; nothing leaves the reader's device.
import { TALENTS } from '../talents.js';
import { FIGURES } from './figures.js?v=229';

const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
const load = (src) => new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
const PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'opacity'];

// A4 at 300 dots an inch; the drawing is laid out on a 1000-wide page and scaled
const W = 2480; const H = 3508; const K = W / 1000;
const GOLD = '#d9b56a'; const DEEP = '#7a5a26'; const RED = '#8f2f24'; const NIGHT = '#07060c';

// the matrix as a picture with its look fixed into it, and its numbers apart
async function matrixPicture(svg) {
  const copy = svg.cloneNode(true);
  const from = [svg, ...svg.querySelectorAll('*')];
  const to = [copy, ...copy.querySelectorAll('*')];
  const numbers = [];
  const base = svg.getScreenCTM().inverse();
  const vb = svg.viewBox.baseVal;
  from.forEach((el, i) => {
    const out = to[i];
    if (el.tagName === 'text') {
      const box = el.getBBox();
      const m = base.multiply(el.getScreenCTM());
      const p = new DOMPoint(box.x + box.width / 2, box.y + box.height / 2).matrixTransform(m);
      const cs = getComputedStyle(el);
      const heart = el.closest('[data-k="centre"]');
      if (el.textContent) {
        numbers.push({ text: el.textContent, x: (p.x - vb.x) / vb.width, y: (p.y - vb.y) / vb.height,
          size: (parseFloat(cs.fontSize) * m.a) / vb.width, fill: heart ? '#1a1408' : cs.fill });
      }
      out.remove();
      return;
    }
    if (i === 0) return;
    const cs = getComputedStyle(el);
    out.removeAttribute('class');
    out.setAttribute('style', PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(';'));
    // the heart is lit, as when it is chosen on the page
    if (el.classList.contains('disc') && el.closest('[data-k="centre"]')) out.style.fill = '#efdca6';
    if (el.classList.contains('o2') && el.closest('[data-k="centre"]')) out.style.strokeOpacity = '1';
  });
  // the matrix is drawn out of sight on the page: its place there does not go with it
  copy.removeAttribute('class'); copy.removeAttribute('style');
  copy.setAttribute('width', '2000'); copy.setAttribute('height', '2000');
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const xml = new XMLSerializer().serializeToString(copy);
  return { image: await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`), numbers };
}

// a line of text stands in the middle of its place by its ink
function inked(ctx, text, x, y) {
  const m = ctx.measureText(text);
  ctx.fillText(text, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
}
// the largest size up to `size` at which the text fits in `width`
function fit(ctx, text, face, size, width) {
  let s = size;
  ctx.font = face(s);
  while (s > 10 && ctx.measureText(text).width > width) { s -= 1; ctx.font = face(s); }
  return s;
}
// digits in the number face, the dots between them in the text face
function dateLine(ctx, text, x, y, size) {
  const parts = text.split(/(\d+)/).filter(Boolean);
  const face = (s) => (/\d/.test(s) ? `400 ${size}px Prata, "Cormorant Garamond", serif` : `500 ${size}px "Cormorant Garamond", serif`);
  ctx.textAlign = 'left';
  let at = x;
  for (const s of parts) { ctx.font = face(s); ctx.fillText(s, at, y); at += ctx.measureText(s).width; }
}

// the frame of the cards: felt red between gold rules, the hook band (алхан хээ) along it,
// a cross in a square at each corner
function frame(ctx) {
  const b = 26; const step = 15; const c = b / 2;
  ctx.fillStyle = RED;
  ctx.fillRect(0, 0, 1000, b); ctx.fillRect(0, 1414 - b, 1000, b); ctx.fillRect(0, 0, b, 1414); ctx.fillRect(1000 - b, 0, b, 1414);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6;
  ctx.strokeRect(2.5, 2.5, 995, 1409); ctx.strokeRect(b - 2, b - 2, 1000 - 2 * b + 4, 1414 - 2 * b + 4);
  ctx.strokeStyle = DEEP; ctx.lineWidth = 0.8; ctx.strokeRect(b + 4, b + 4, 1000 - 2 * b - 8, 1414 - 2 * b - 8);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.6; ctx.lineCap = 'square';
  const unit = (px, py, rot) => {
    ctx.save(); ctx.translate(px, py); ctx.rotate(rot); ctx.beginPath();
    ctx.moveTo(-6, 4.5); ctx.lineTo(-6, -4.5); ctx.lineTo(4.5, -4.5); ctx.lineTo(4.5, 3); ctx.lineTo(-1.5, 3); ctx.lineTo(-1.5, -0.8);
    ctx.stroke(); ctx.restore();
  };
  for (let p = c + step; p < 1000 - c - step / 2; p += step) { unit(p, c, 0); unit(1000 - p, 1414 - c, Math.PI); }
  for (let p = c + step; p < 1414 - c - step / 2; p += step) { unit(1000 - c, p, Math.PI / 2); unit(c, 1414 - p, -Math.PI / 2); }
  for (const [x, y] of [[c, c], [1000 - c, c], [c, 1414 - c], [1000 - c, 1414 - c]]) {
    ctx.fillStyle = NIGHT; ctx.fillRect(x - 11, y - 11, 22, 22); ctx.strokeRect(x - 8.5, y - 8.5, 17, 17);
    ctx.beginPath(); ctx.moveTo(x - 4.5, y); ctx.lineTo(x + 4.5, y); ctx.moveTo(x, y - 4.5); ctx.lineTo(x, y + 4.5); ctx.stroke();
  }
}
// a thin gold rule with a diamond in the middle
function rule(ctx, y, half) {
  ctx.strokeStyle = 'rgba(217, 181, 106, 0.55)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(500 - half, y); ctx.lineTo(493, y); ctx.moveTo(507, y); ctx.lineTo(500 + half, y); ctx.stroke();
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.moveTo(500, y - 4); ctx.lineTo(504, y); ctx.lineTo(500, y + 4); ctx.lineTo(496, y); ctx.closePath(); ctx.fill();
}
// the star ring of the site, fading out at its rim
function ring(sky, r) {
  const d = Math.round(2 * r * K);
  const c = Object.assign(document.createElement('canvas'), { width: d, height: d });
  const x = c.getContext('2d');
  const s = d / Math.min(sky.width, sky.height);
  x.drawImage(sky, (d - sky.width * s) / 2, (d - sky.height * s) / 2, sky.width * s, sky.height * s);
  const g = x.createRadialGradient(d / 2, d / 2, d * 0.22, d / 2, d / 2, d / 2);
  g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, d, d);
  return c;
}

/**
 * The sheet: svg = a still matrix drawn on the page, n = amin too, names = [surname, name],
 * birth = 'YYYY-MM-DD'. Resolves to a JPEG blob.
 */
export async function matrixCard(svg, { n, names, birth }) {
  const faces = ['600 60px "Cormorant Garamond"', '500 60px "Cormorant Garamond"', '400 40px Prata', '500 24px "Golos Text"'];
  await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f, '0123456789 АБВӨҮ'))), new Promise((r) => setTimeout(r, 4000))]);
  const [{ image, numbers }, card, sky] = await Promise.all([
    matrixPicture(svg), load(asset(`cards/${n}.jpg`)), load(asset('star-ring.jpg')).catch(() => null)]);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  ctx.scale(K, K);

  // the night of the number: its own painting, softened and darkened, fills the page
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, 1000, 1414);
  const inner = { x: card.width * 0.07, y: card.height * 0.05, w: card.width * 0.86, h: card.height * 0.74 };
  const s = Math.max(1000 / inner.w, 1414 / inner.h) * 1.1;
  ctx.save();
  ctx.filter = 'blur(6px) saturate(1.2)';
  ctx.globalAlpha = 0.95;
  ctx.drawImage(card, inner.x, inner.y, inner.w, inner.h, (1000 - inner.w * s) / 2, (1414 - inner.h * s) / 2, inner.w * s, inner.h * s);
  ctx.restore();
  const veil = ctx.createRadialGradient(500, 540, 120, 500, 600, 780);
  veil.addColorStop(0, 'rgba(7, 6, 12, 0.66)'); veil.addColorStop(0.5, 'rgba(7, 6, 12, 0.4)'); veil.addColorStop(1, 'rgba(7, 6, 12, 0.22)');
  ctx.fillStyle = veil; ctx.fillRect(0, 0, 1000, 1414);
  // the star ring behind the matrix, as on the site
  if (sky) {
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = 0.45;
    ctx.drawImage(ring(sky, 500), 0, 28, 1000, 1000);
    ctx.restore();
  }
  // the foot darkens for the names
  const foot = ctx.createLinearGradient(0, 930, 0, 1414);
  foot.addColorStop(0, 'rgba(7, 6, 12, 0)'); foot.addColorStop(0.3, 'rgba(7, 6, 12, 0.78)'); foot.addColorStop(1, 'rgba(7, 6, 12, 0.92)');
  ctx.fillStyle = foot; ctx.fillRect(0, 930, 1000, 484);

  // the head of the page
  ctx.textAlign = 'center'; ctx.fillStyle = GOLD;
  ctx.font = '500 15px "Golos Text", sans-serif'; ctx.letterSpacing = '7px';
  ctx.fillText('ХУВЬ ТАВИЛАНГИЙН МАТРИЦ', 503, 84);
  ctx.letterSpacing = '0px';
  rule(ctx, 104, 120);

  // the matrix
  const size = 800; const x0 = (1000 - size) / 2; const y0 = 528 - size / 2;
  ctx.drawImage(image, x0, y0, size, size);
  ctx.textAlign = 'center';
  for (const d of numbers) {
    ctx.font = `400 ${d.size * size}px Prata, "Cormorant Garamond", serif`;
    ctx.fillStyle = d.fill;
    inked(ctx, d.text, x0 + d.x * size, y0 + d.y * size);
  }

  // the foot: the reader's card, and who it is
  const ch = 330; const cw = ch * (card.width / card.height); const cx = 96; const cy = 1000;
  ctx.save(); ctx.shadowColor = 'rgba(0, 0, 0, 0.7)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
  ctx.drawImage(card, cx, cy, cw, ch); ctx.restore();
  const tx = cx + cw + 56; const tw = 1000 - 70 - tx;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#bfae86'; ctx.font = '500 13px "Golos Text", sans-serif'; ctx.letterSpacing = '5px';
  ctx.fillText(`АМИН ТОО ${n}`, tx + 2, 1052);
  ctx.letterSpacing = '0px';
  const who = names.filter(Boolean).join(' ') || ' ';
  fit(ctx, who, (z) => `600 ${z}px "Cormorant Garamond", serif`, 68, tw);
  ctx.fillStyle = '#f3ecdc'; ctx.fillText(who, tx, 1122);
  ctx.fillStyle = '#e3d6b6'; dateLine(ctx, birth.split('-').join('.'), tx, 1180, 38);
  ctx.strokeStyle = 'rgba(217, 181, 106, 0.45)'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(tx, 1214); ctx.lineTo(tx + Math.min(tw, 300), 1214); ctx.stroke();
  const fig = FIGURES[n].name;
  fit(ctx, fig, (z) => `500 ${z}px "Cormorant Garamond", serif`, 40, tw);
  ctx.fillStyle = GOLD; ctx.fillText(fig, tx, 1262);
  const talent = TALENTS[n].name.toUpperCase();
  ctx.letterSpacing = '4px';
  fit(ctx, talent, (z) => `500 ${z}px "Golos Text", sans-serif`, 14, tw);
  ctx.fillStyle = '#bfae86'; ctx.fillText(talent, tx + 1, 1300);
  ctx.letterSpacing = '0px';

  // the site, small, at the foot
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(217, 205, 180, 0.6)';
  ctx.font = '500 11px "Golos Text", sans-serif'; ctx.letterSpacing = '5px';
  ctx.fillText('MERGEN-ARD.COM', 503, 1370);
  ctx.letterSpacing = '0px';
  frame(ctx);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}
