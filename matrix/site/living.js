// The living sky and the matrix of light (owner, 2026-12-08). The look comes from footage, the
// code keeps the numbers and the timing:
//  - the sky behind the first screen, the forms and the matrix being born is a looping clip in
//    which the stars stream round the Milky Way's ring (a wide cut, and an upright cut of its
//    middle for phones); its first frame is the still picture shown until it plays. It is one
//    element, moved to whichever screen is up;
//  - the matrix is two clips of gold light on black, laid over the sky with `screen` so the
//    black adds nothing: its birth (8 s; `matrix-birth-2`: the footage moved in fits of four
//    frames, so the heart's breathing in its first 2.6 s was evened), then a loop (10 s) that
//    starts on the birth's last frame. The code's own chart stays on top as the dark inside of each seat and its number,
//    each brought in at the second its seat has opened in the birth clip. The loop also turns
//    at the foot of the first screen;
//  - the sky answers the matrix: as the spark draws the matrix's circle the Milky Way's ring
//    lights up round after it, and once every loop, when the rim seats flare, the ring swells
//    softly. These are layers blended over the sky with `overlay` (mid grey changes nothing).
// When a clip cannot be had (data saving, a slow line, no autoplay, a failed download) the page
// keeps the still sky and the chart the code draws.

// the second of the birth clip at which each seat stands open (measured from the clip)
const OPEN = {
  centre: 7.33, left: 5.5, 'left.mid': 6.5, 'left.inner': 6.67, tl: 5.5, 'tl.mid': 6.54, 'tl.inner': 6.71,
  top: 5.5, 'top.mid': 6.42, 'top.inner': 6.71, tr: 5.54, 'tr.mid': 6.5, 'tr.inner': 6.67,
  right: 5.5, 'right.mid': 6.54, 'right.inner': 6.75, br: 5.5, 'br.mid': 6.5, 'br.inner': 6.75,
  bottom: 5.5, 'bottom.mid': 6.58, 'bottom.inner': 6.79, bl: 5.5, 'bl.mid': 6.54, 'bl.inner': 6.67,
  'loveMoney.love': 7.04, 'loveMoney.mid': 7.08, 'loveMoney.money': 7.04,
};
const BORN = 8;                       // the second at which the loop takes over from the birth
const LOOP = 10;                      // the loop's length, the sky's is 12
const WORDS = 7;                      // the lines under the matrix begin here
const CLIP = 0.4 / 0.36;              // the clips' great circle is 36% of their width, the chart's 40%
const SKY = { w: 1920, h: 1080, tall: 810, at: 0.42, len: 12 };
const RING = { x: 0.5043, y: 0.5098, a: 0.4503, b: 0.4418 }; // the Milky Way's ring, as shares of the wide picture
const HEART = 0.44;                   // the matrix's middle stands this far down the screen
const GOLD = [1, 0.82, 0.55];
// the three lights (approved 2026-12-08): a faint round wave as the rays burst from the heart,
// the ring lit after the spark that draws the matrix's circle, the ring's swell in every loop
const WAVE = { at: 2.5, speed: 1.25, width: 0.14, grow: 0.06, gain: 0.5, fade: 3 };
const ARC = { at: 3.4, sweep: 0.8, rise: 0.12, tail: 1.3, gain: 0.75 };
const SWELL = { at: 6.3, rise: 0.7, tail: 1.4, gain: 0.45 };
const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };
// a colour for `overlay` that multiplies the dark sky by 1 + k and only lifts the bright
const lit = (k) => `rgb(${GOLD.map((c) => `${(50 * Math.min(1.8, 1 + k * c)).toFixed(1)}%`).join(' ')})`;

export function createLiving(asset) {
  const sky = document.querySelector('.sky');
  const hero = document.querySelector('.hero');
  const heroMx = document.querySelector('.hero__mx');
  const net = navigator.connection;
  const dead = { on: false, poster: '', view() {}, whenReady: async () => false, birth: async () => false, stop() {}, seek: async () => {} };
  if (!sky || !hero || !heroMx || net?.saveData || /(^|-)2g$/.test(net?.effectiveType ?? '')) return dead;

  const video = (cls, { loop = true, src = '', poster = '' } = {}) => {
    const v = document.createElement('video');
    v.className = cls; v.muted = true; v.defaultMuted = true; v.loop = loop; v.playsInline = true; v.preload = 'none'; v.disableRemotePlayback = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
    if (poster) v.poster = poster;
    if (src) v.src = src;
    return v;
  };
  // the matrix clips are fetched whole, so that they play at once and to the end when asked
  const blobs = new Map();
  const blob = (name) => {
    if (!blobs.has(name)) {
      blobs.set(name, fetch(asset(name)).then((r) => { if (!r.ok) throw new Error(name); return r.blob(); })
        .then((b) => URL.createObjectURL(b)).catch((e) => { blobs.delete(name); throw e; }));
    }
    return blobs.get(name);
  };
  const give = (v, name) => blob(name).then((url) => { if (v.src !== url) { v.preload = 'auto'; v.src = url; v.load(); } return true; }, () => false);

  // ── the sky: one clip, at the first screen or behind the forms and the matrix being born
  const tall = matchMedia('(max-aspect-ratio: 3/4)').matches;
  const skyName = tall ? 'sky-stream-tall' : 'sky-stream';
  const poster = asset(`${skyName}.jpg`);
  const skyV = video('hero__sky', { src: asset(`${skyName}.mp4`), poster });
  hero.prepend(skyV);
  // the layers that light the sky: the round wave, the ring after the spark, the ring's swell
  const layer = () => { const el = document.createElement('div'); el.className = 'sky__light'; sky.append(el); return el; };
  const wave = layer(); const arc = layer(); const swell = layer();
  swell.style.background = lit(SWELL.gain * Math.exp(-SWELL.rise / SWELL.tail));

  // ── the first screen's matrix: the loop, turned by the page; the drawn chart until it plays
  const heroClip = video('hero__clip');
  heroMx.append(heroClip);
  heroClip.addEventListener('playing', () => heroMx.classList.add('ai'), { once: true });
  heroClip.addEventListener('error', () => heroMx.classList.remove('ai'));

  // ── the matrix being born: the two clips under the chart
  const clip = document.createElement('div'); clip.className = 'mxclip';
  const birthV = video('', { loop: false }); const loopV = video('');
  clip.append(birthV, loopV); sky.after(clip);
  document.body.classList.add('living');

  let shown = '';                      // the screen that is up
  let got = false;                     // the two clips of the birth are here
  let on = false; let held = false; let born = false; let bornAt = 0; let settled = false; let raf = 0;
  let svg = null; let seats = []; let words = [];
  let centre = [0, 0]; let R = 0; let far = 0; let ring = null; let arcFull = ''; let arcShown = '';

  // On a wide screen the ring's middle is put under the matrix's middle; the sky then ends above
  // the screen's foot and fades into the page there. On an upright one the sky covers the screen.
  function lay() {
    const vw = document.documentElement.clientWidth; const vh = innerHeight;
    const cx = on ? centre[0] : vw / 2; const cy = on ? centre[1] : vh * HEART;
    let W; let H; let left; let top;
    if (vw > vh && !tall) {
      const ar = SKY.w / SKY.h;
      W = Math.max(cx / RING.x, (vw - cx) / (1 - RING.x), (cy / RING.y) * ar); H = W / ar; left = cx - RING.x * W; top = cy - RING.y * H;
      if (skyV.parentNode === sky) {
        Object.assign(skyV.style, { left: `${left.toFixed(1)}px`, top: `${top.toFixed(1)}px`, width: `${W.toFixed(1)}px`, height: `${H.toFixed(1)}px` });
        skyV.classList.add('seated');
      }
    } else {
      skyV.removeAttribute('style'); skyV.classList.remove('seated');
      const k = Math.max(vh / SKY.h, vw / (tall ? SKY.tall : SKY.w));
      W = SKY.w * k; H = SKY.h * k; left = (vw - W) / 2; top = (vh - H) * SKY.at;
    }
    ring = { x: left + RING.x * W, y: top + RING.y * H, a: RING.a * W, b: RING.b * H };
    const mask = `radial-gradient(ellipse ${ring.a.toFixed(1)}px ${ring.b.toFixed(1)}px at ${ring.x.toFixed(1)}px ${ring.y.toFixed(1)}px, transparent 58%, #000 86%, #000 114%, transparent 142%)`;
    for (const el of [arc, swell]) { el.style.webkitMaskImage = mask; el.style.maskImage = mask; }
    far = Math.hypot(vw, vh); arcFull = '';
  }
  const toHero = () => { if (skyV.parentNode !== hero) { skyV.removeAttribute('style'); skyV.className = 'hero__sky'; hero.prepend(skyV); } };
  const toSky = () => { if (skyV.parentNode !== sky) { skyV.className = 'sky__v'; sky.prepend(skyV); } };
  // the clips lie where the chart stands
  function place() {
    const b = svg.getBoundingClientRect(); const w = b.width * CLIP;
    centre = [b.left + b.width / 2, b.top + b.height / 2]; R = b.width * 0.4;
    Object.assign(clip.style, { left: `${(centre[0] - w / 2).toFixed(1)}px`, top: `${(centre[1] - w / 2).toFixed(1)}px`, width: `${w.toFixed(1)}px`, height: `${w.toFixed(1)}px` });
    lay();
  }

  // the ring's light `since` seconds after the spark set out, as a gradient round the ring's
  // middle (0deg is the top, clockwise, as the spark goes)
  function arcAt(since) {
    const at = (deg) => { const age = since - ARC.sweep * (deg / 360); return age <= 0 ? 0 : ARC.gain * Math.min(1, age / ARC.rise) * Math.exp(-age / ARC.tail); };
    const stops = [];
    for (let deg = 0; deg <= 360; deg += 10) { let g = at(deg); if (deg > 320) g += (at(0) - g) * ((deg - 320) / 40); stops.push(`${lit(g)} ${deg}deg`); }
    return `conic-gradient(from 0deg at ${ring.x.toFixed(1)}px ${ring.y.toFixed(1)}px, ${stops.join(', ')})`;
  }
  // what stands at second `t` of the matrix's life; `loopT` is the loop clip's own second
  function paint(t, loopT) {
    if (!settled) {
      for (const el of seats) el.style.opacity = smooth((t - (OPEN[el.dataset.k] ?? BORN)) / 0.4).toFixed(3);
      words.forEach((el, k) => {
        const u = smooth((t - (WORDS + (k ? 0.3 + (k - 1) * 0.35 : 0))) / 0.7);
        el.style.opacity = u.toFixed(3); el.style.transform = u < 1 ? `translateY(${((1 - u) * 14).toFixed(1)}px)` : '';
      });
      settled = t > BORN && t > WORDS + 0.3 + Math.max(0, words.length - 2) * 0.35 + 0.8;
    }
    // the rays burst from the heart: a faint round wave runs out through the stars
    const s1 = t - WAVE.at; const g1 = s1 > 0 ? WAVE.gain * Math.exp(-s1 / WAVE.fade) * Math.min(1, s1 / 0.15) : 0; const r1 = WAVE.speed * s1 * R;
    if (g1 > 0.01 && r1 < far) {
      const w = (WAVE.width + WAVE.grow * s1) * R;
      const stops = [-2.4, -1.8, -1.3, -0.9, -0.5, 0, 0.5, 0.9, 1.3, 1.8, 2.4].filter((e) => r1 + e * w > 0 || e === 2.4).map((e) => `${lit(g1 * Math.exp(-e * e))} ${Math.max(0, r1 + e * w).toFixed(1)}px`);
      wave.style.background = `radial-gradient(circle at ${centre[0].toFixed(1)}px ${centre[1].toFixed(1)}px, ${stops.join(', ')})`;
      wave.style.display = 'block';
    } else wave.style.display = 'none';
    // the spark draws the matrix's circle: the ring lights up after it. Once the light has gone
    // all the way round it only fades, so the layer is painted once and then merely dimmed.
    const s2 = t - ARC.at; const round = ARC.sweep + ARC.rise; const dim = s2 > round ? Math.exp(-(s2 - round) / ARC.tail) : 1;
    if (s2 > 0 && dim > 0.015) {
      if (s2 > round) {
        if (!arcFull) arcFull = arcAt(round);
        if (arcShown !== arcFull) { arc.style.background = arcFull; arcShown = arcFull; }
      } else { arc.style.background = arcAt(s2); arcShown = ''; }
      arc.style.opacity = dim.toFixed(3); arc.style.display = 'block';
    } else arc.style.display = 'none';
    // every loop, as the rim seats flare, the whole ring swells softly (from the first flare on)
    const s3 = loopT === null || t - BORN < SWELL.at ? -1 : (((loopT - SWELL.at) % LOOP) + LOOP) % LOOP;
    const g3 = s3 < 0 ? 0 : Math.min(1, s3 / SWELL.rise) * Math.exp(-(s3 - SWELL.rise) / SWELL.tail);
    if (g3 > 0.03) { swell.style.opacity = Math.min(1, g3).toFixed(3); swell.style.display = 'block'; } else swell.style.display = 'none';
  }
  function tick(now) {
    if (!on || held) return;
    if (!born && (birthV.ended || birthV.currentTime >= BORN)) {
      born = true; bornAt = now;
      loopV.style.visibility = 'visible'; birthV.style.visibility = 'hidden';
      loopV.play().catch(() => {}); birthV.pause();
    }
    paint(born ? BORN + (now - bornAt) / 1000 : birthV.currentTime, born ? loopV.currentTime : null);
    raf = requestAnimationFrame(tick);
  }
  function stop() {
    on = false; held = false; cancelAnimationFrame(raf);
    birthV.pause(); loopV.pause(); clip.style.display = 'none';
    for (const el of [wave, arc, swell]) el.style.display = 'none';
  }
  function begin(chart, lines) {
    svg = chart; words = lines; seats = [...svg.querySelectorAll('.nd[data-k]')];
    for (const el of [...seats, ...words]) el.style.opacity = '0';
    born = false; settled = false; on = true; arcShown = '';
    birthV.style.visibility = 'visible'; loopV.style.visibility = 'hidden'; clip.style.display = 'block';
    place();
  }
  const prepare = () => Promise.all([give(birthV, 'matrix-birth-2.mp4'), give(loopV, 'matrix-loop.mp4')]).then((both) => { got = both.every(Boolean); return got; });
  const within = (promise, ms) => Promise.race([promise, new Promise((done) => { setTimeout(() => done(false), ms); })]);
  addEventListener('resize', () => { if (on && svg) place(); else lay(); });
  lay();

  return {
    on: true,
    poster,
    // which screen is up: only that screen's clips play. Nothing plays under the opening film.
    view(name, filming = false) {
      shown = filming ? '' : name;
      const home = shown === 'home'; const behind = shown === 'formv' || shown === 'pairv' || shown === 'reveal';
      if (home) toHero(); else if (behind) toSky();
      if (shown !== 'reveal') stop();
      lay();
      if (home || behind) skyV.play().catch(() => {}); else skyV.pause();
      if (home) give(heroClip, 'matrix-loop.mp4').then((ok) => { if (ok && shown === 'home') heroClip.play().catch(() => {}); });
      else heroClip.pause();
      if (shown === 'formv' || shown === 'pairv') prepare();
    },
    // the birth's clips are fetched; true once they are here, false if they are not within `ms`
    whenReady: (ms) => within(prepare(), ms),
    // the matrix is born over `chart`; `lines` are the words under it. False when the clip will not play.
    async birth(chart, lines) {
      if (!got) return false;
      begin(chart, lines);
      birthV.currentTime = 0;
      const playing = await within(birthV.play().then(() => true, () => false), 2500);
      if (!playing) { stop(); return false; }
      if (!on) return true;
      // the loop is woken and laid back at its start, to stand ready when the birth ends
      loopV.play().then(() => { if (!born) { loopV.pause(); loopV.currentTime = 0; } }, () => {});
      raf = requestAnimationFrame(tick);
      return true;
    },
    stop,
    // for looking at one moment: second `t` on the screen that is up
    async seek(chart, lines, t) {
      held = true; cancelAnimationFrame(raf);
      const to = (v, s) => new Promise((done) => {
        v.pause();
        if (v.readyState < 1) { done(); return; }
        const end = () => { clearTimeout(late); done(); }; const late = setTimeout(end, 2000);
        v.addEventListener('seeked', end, { once: true }); v.currentTime = s + 0.002;
      });
      const jobs = [to(skyV, t % SKY.len)];
      const birth = shown === 'reveal' && got; const loopT = t >= BORN ? (t - BORN) % LOOP : null;
      if (birth) {
        begin(chart, lines); born = t >= BORN;
        birthV.style.visibility = born ? 'hidden' : 'visible'; loopV.style.visibility = born ? 'visible' : 'hidden';
        jobs.push(to(born ? loopV : birthV, born ? loopT : t));
      }
      if (shown === 'home') jobs.push(to(heroClip, t % LOOP));
      await Promise.all(jobs);
      if (birth) paint(t, loopT);
    },
  };
}
