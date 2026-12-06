// The animated matrix site, as a working mock-up. The opening film (the Blue
// Wolf and the Fair Hind, from the turning sky to the toono of a ger) plays as
// a video; where it ends the matrix draws itself around the star left in the
// toono. Then the birth form, the numbers arriving, the
// amin too formed out of stars and the journey through the matrix, where
// every stop opens its chapters.
// A second birth date opens the couple matrix and its own journey.
//
// For checking a single frame: ?t=12 holds the intro at 12 seconds, ?skip
// starts at the form, ?demo=1990-01-01,male sends the form by itself and
// &stage=amin or &stage=journey jumps on; &pair=1992-02-02 adds a second person.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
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
import { createWorld } from './world.js';
import { FIGURE_STARS, PHONE, REVEAL_T, createMatrix } from './matrix3d.js';
import { easeIn, easeInOut, easeOut, figurePoints, lerp, seg, smooth } from './gfx.js';
import { createSound } from './sound.js';
import { NIGHT, createBackdrop } from './backdrop.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

// the page sits at the top of the site and this file two folders below it,
// so pictures and texts are found from this file, not from the page
const asset = (name) => new URL(`../../assets/${name}`, import.meta.url).href;
const textUrl = (path) => new URL(`../texts/${path}.json`, import.meta.url).href;

// The opening, on the site's song (film/edit/EDIT.md has the cut list): one video,
// the film of the legend and then, from 46.9 s, the clip in which the pair of
// starlight turns into the matrix (VIDEO-PROMPTS.md, clip 6), joined with a 0.8 s
// dissolve into one file (assets/film-all-*.mp4). One video and nothing else: a
// phone plays one video steadily, where a second one started midway was left
// standing on its first frame. Seconds of the song:
//   SCENE.from..to  the video's last frame gives way to the scene, which shows
//                   the same painted matrix in the same place
//   FILM.end        the form comes (a drum hit of the song)
const FILM = { length: 56.96, end: 57.98 };
const SCENE = { from: 56.4, to: 57.0 };
// the film's own shots end at 47.7 s; from there the pair's clip keeps the framing it had
const FRAMED = 47.7;
// where the clip's last frame has the matrix: centre and radius as shares of
// the frame (measured on v1-pair-matrix.mp4 by registering matrix-plate.png on it)
const CLIP = { cx: 0.4911, cy: 0.4681, r: 0.367 };
const film = $('film');
// A device set to show less motion still gets the film: it starts on the reader's own
// tap and can be skipped, and with that setting the whole opening used to be left out
// (many phones have it on, some for speed or to save the battery).
const noIntro = query.has('skip') || query.has('home') || query.has('demo') || query.has('vip');
if (noIntro) $('filmbox').hidden = true;
else {
  // a phone shows the film small and plays the lighter copy with ease
  const large = window.innerWidth >= 900 && window.innerWidth * Math.min(window.devicePixelRatio, 2) > 1500;
  film.src = asset(large ? 'film-all-1080.mp4' : 'film-all-720.mp4');
  film.dataset.file = film.src;
}

const loader = new THREE.TextureLoader();
const [ringMap] = await Promise.all([
  loader.loadAsync(asset('matrix-plate.jpg')),
  document.fonts.load('600 40px "Cormorant Garamond"'),
  document.fonts.load('500 40px Inter'),
  document.fonts.load('600 40px Inter'),
]);
// The first intro's sky photograph and Earth maps are no longer shown, so they
// are not loaded: the world is given blank pictures in their place.
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
const world = createWorld(blank(), { day: blank(), clouds: blank() });
const { scene, camera } = world;
world.sky.visible = false;
scene.background = new THREE.Color(NIGHT);
const backdrop = createBackdrop(ringMap);
scene.add(backdrop.mesh);
const matrix = createMatrix();
scene.add(matrix.group);
matrix.setPainted(true);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: PHONE ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera));
// (strength, radius, threshold: a low strength and a short reach, so the glow stays a fine
// edge on what is bright and does not spread into a haze over the dark of the matrix)
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.32, 0.86);
composer.addPass(bloom);
// the glow is soft by nature: a phone works it out at half size
// (and any screen that turns out slow, see lighter)
{ const full = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => (bloomHalf ? full(Math.round(w / 2), Math.round(h / 2)) : full(w, h)); }
composer.addPass(new OutputPass());

let W = 1; let H = 1; let proj = 600;
// how sharp the scene is drawn: a phone starts at 1.5 screen pixels per point, and any
// screen that cannot keep up is lowered step by step (see watchSpeed) down to 1
let ratioCap = PHONE ? 1.5 : 2;
// the glow at half size, and the edge samples of the scene (see lighter)
let bloomHalf = PHONE; let samples = PHONE ? 2 : 4;
function resize() {
  W = window.innerWidth; H = window.innerHeight;
  // never more points than the screen has (a page zoomed out reports less than 1)
  const ratio = Math.min(window.devicePixelRatio, ratioCap);
  renderer.setPixelRatio(ratio);
  renderer.setSize(W, H, false);
  composer.setPixelRatio(ratio);
  composer.setSize(W, H);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  proj = (H * ratio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  world.starMat.uniforms.uPx.value = ratio;
  world.tailMat.uniforms.uProj.value = proj;
}
window.addEventListener('resize', resize);
resize();

// how far the camera stands so the matrix fits above `bottom` pixels of text
function fitDistance(bottom) {
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const need = 9.7;
  const free = Math.max(H - bottom, H * 0.3);
  return Math.max((need / (2 * tan)) * (H / free), need / (2 * tan * camera.aspect));
}

// ── the intro, as a function of time so any moment can be shown on its own
const T = { leave: 3, hit: 10.2, ger: 17, end: 25.2 };
const STAR = V(-95, 72, -230);
const CAM_SPACE = V(12, -10, -60);
const HIT = world.earth.position.clone().add(
  CAM_SPACE.clone().sub(world.earth.position).add(V(-22, 24, 0)).normalize().multiplyScalar(world.EARTH_R));
const BEND = V(-30, 40, -130);
// the light comes down over Mongolia
world.aimEarth(47, 104, HIT.clone().sub(world.earth.position));
const FALL_FROM = V(-90, 60, -160);
const ABOVE_TOONO = V(0, 5.2, 0);

function lightAt(t) {
  if (t < T.hit) {
    const k = seg(t, T.leave, T.hit) ** 2.2;
    return STAR.clone().multiplyScalar((1 - k) ** 2).addScaledVector(BEND, 2 * (1 - k) * k).addScaledVector(HIT, k * k);
  }
  if (t < T.ger) {
    const t0 = Math.max(t, T.hit + 0.3);
    const k = easeOut(seg(t0, T.hit + 0.3, 14.6));
    const p = FALL_FROM.clone().lerp(ABOVE_TOONO, k);
    p.x += Math.sin(k * Math.PI) * 14;
    const d = seg(t0, 14.6, 16.3);
    const a = (t0 - 14.6) * 5.5;
    p.x += Math.cos(a) * 0.95 * (1 - d) * seg(t0, 14.6, 15);
    p.z += Math.sin(a) * 0.95 * (1 - d) * seg(t0, 14.6, 15);
    p.y = lerp(p.y, 2.5, easeInOut(d));
    return p;
  }
  return V(0, 0, lerp(-7, 0.2, easeOut(seg(t, T.ger, 18.6))));
}
// the light now and where it was, for its tail, kept inside one shot
function lightTrail(t, from) {
  return Array.from({ length: world.light.TAIL }, (_, i) => lightAt(Math.max(from, t - i * 0.022)));
}

// the intro says nothing in words: the owner wants the pictures alone to tell it
const CAPTIONS = [];
const caption = $('caption');
const veil = $('veil');
let captionText = '';

// Where the eye should rest in each shot, as a share of the film's width. Where
// the film is wider than its box, the part in view follows these points. Every shot begins with its own pair, so nothing slides across a cut.
const FOCUS = [
  [0, 0.50], [6.29, 0.53],
  [6.29, 0.65], [9.5, 0.64], [13.04, 0.52],
  [13.04, 0.58], [15.3, 0.60], [17.54, 0.57],
  [17.54, 0.75], [20, 0.52], [22, 0.50], [24, 0.54], [26.5, 0.52],
  [26.5, 0.78], [28.7, 0.68], [31, 0.48],
  [31, 0.60], [33, 0.58], [35.5, 0.50],
  [35.5, 0.50], [FILM.length, 0.50],
];
// The film's box and the film inside it. A wide screen is filled; an upright
// one gets a square across its middle. The film is slid with a transform,
// which the phone's graphics chip does by itself, and only when it has moved.
const filmBox = $('filmbox');
const glow = $('filmglow');
const glowPaint = glow.getContext('2d', { alpha: false });
const laid = { box: '', move: '', fade: '' };
function layoutFilm(t) {
  const tall = W < H;
  // a little taller than square: the toono, the ger and both animals fit whole with room to spare
  const boxH = tall ? Math.min(H, Math.round(W * 1.15)) : H;
  const top = Math.round((H - boxH) / 2);
  const vidH = Math.max(boxH, (W * 9) / 16);
  const vidW = (vidH * 16) / 9;
  const box = `${W}|${boxH}|${top}`;
  if (box !== laid.box) {
    laid.box = box;
    filmBox.classList.toggle('filmbox--tall', tall);
    glow.hidden = !tall;
    filmBox.style.width = `${W}px`;
    filmBox.style.height = `${boxH}px`;
    filmBox.style.top = `${top}px`;
    film.style.width = `${vidW}px`; film.style.height = `${vidH}px`;
  }
  let focus = 0.5;
  for (let i = 0; i < FOCUS.length - 1; i += 1) {
    const [a, from] = FOCUS[i]; const [b, to] = FOCUS[i + 1];
    if (t >= a && t < b) { focus = lerp(from, to, (t - a) / (b - a)); break; }
  }
  const x = -Math.min(Math.max(focus * vidW - W / 2, 0), vidW - W);
  const y = -(vidH - boxH) / 2;
  laid.geo = { vidW, vidH, x, y: top + y, boxTop: top, boxH };
  laid.focus = focus;
  const move = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  if (move !== laid.move) { laid.move = move; film.style.transform = move; }
}

// The camera that shows the code's matrix exactly where the clip's last frame
// shows it: same centre on the screen, same size. The scene takes over from the
// clip in this view and then eases to its own.
function matchClip() {
  const { vidW, vidH, x, y } = laid.geo ?? { vidW: W, vidH: H, x: 0, y: 0 };
  const sx = x + CLIP.cx * vidW;
  const sy = y + CLIP.cy * vidH;
  const rpx = CLIP.r * vidH;
  const d = (R_WORLD * (H / 2)) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * rpx);
  return { d, side: W / 2 - sx, bottom: 2 * (H / 2 - sy) };
}
const R_WORLD = 4;

// the scene is out of sight while the film covers it, and is left alone then
const covered = () => state === 'intro' && introT < SCENE.from - 0.3;

// the film, and after it the scene, at second `t` of the song
function filmAt(t) {
  const fade = (1 - seg(t, SCENE.from, SCENE.to)).toFixed(3);
  if (fade !== laid.fade) { laid.fade = fade; filmBox.style.opacity = fade; glow.style.opacity = fade; }
  drawGlow();
  layoutFilm(Math.min(t, FRAMED));
  veil.style.background = '#03050b';
  veil.style.opacity = (1 - seg(t, 0, 1)).toFixed(3);
  if (t < SCENE.from - 0.3) return;
  sceneUnderClip();
}
// The screen above and below the film's box on an upright screen carries on the
// film's own edge: the colours along the top edge of the picture rise from it and
// sink into the dark, those along the bottom edge fall from it. Colour only, no
// shapes: the film's edge strip is averaged down to a few patches (halving step by
// step, so every pixel of the strip counts) and laid out as one smooth field. The
// colours are taken a few times a second and the field passes evenly from each
// taking to the next, so a cut or a twinkling star does not make it flicker. (Each
// frame is one blend of two exact takings: easing by painting faintly over the last
// frame again and again loses the colour in the rounding, and it goes grey and pink.)
const EDGE = { share: 0.09, across: 4, every: 0.12, dark: 0.92 };
const tiny = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { alpha: false }); };
const edgeSteps = [[96, 8], [48, 4], [24, 2], [12, 1]].map(([w, h]) => tiny(w, h));
const pairOf = () => ({ was: tiny(EDGE.across, 1), next: tiny(EDGE.across, 1) });
const edgeHeld = { top: pairOf(), bottom: pairOf(), at: 0 };
// the patches are spread in two steps (here, then by the browser over the screen):
// spread in one, the places where one patch hands over to the next show as upright bands
const edgeWide = tiny(10, 2);
function edgeColour(held, sx, sy, sw, sh, first) {
  edgeSteps[0].drawImage(film, sx, sy, sw, sh, 0, 0, 96, 8);
  for (let i = 1; i < edgeSteps.length; i += 1) {
    const from = edgeSteps[i - 1].canvas; const to = edgeSteps[i].canvas;
    edgeSteps[i].drawImage(from, 0, 0, from.width, from.height, 0, 0, to.width, to.height);
  }
  [held.was, held.next] = [held.next, held.was];
  held.next.drawImage(edgeSteps[edgeSteps.length - 1].canvas, 0, 0, 12, 1, 0, 0, EDGE.across, 1);
  if (first) held.was.drawImage(held.next.canvas, 0, 0);
}
function drawGlow() {
  if (glow.hidden || film.readyState < 2 || !laid.geo) return;
  const { vidW, vidH, x, y, boxTop, boxH } = laid.geo;
  const scale = film.videoHeight / vidH;                 // film pixels per screen pixel
  const sx = -x * scale; const sw = W * scale;
  const sy = (boxTop - y) * scale; const sh = boxH * scale;
  const strip = sh * EDGE.share;
  const now = performance.now() / 1000;
  if (!edgeHeld.at || now - edgeHeld.at >= EDGE.every) {
    edgeColour(edgeHeld.top, sx, sy, sw, strip, !edgeHeld.at);
    edgeColour(edgeHeld.bottom, sx, sy + sh - strip, sw, strip, !edgeHeld.at);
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
  const a = boxTop / H; const b = (boxTop + boxH) / H;
  const shade = glowPaint.createLinearGradient(0, 0, 0, h);
  const dark = (v) => `rgba(3,5,11,${(v * EDGE.dark).toFixed(3)})`;
  // (eased at both ends, so neither the film's edge nor the screen's shows as a line)
  for (const [at, v] of [[0, 1], [0.35, 0.9], [0.65, 0.58], [0.88, 0.18], [1, 0]]) {
    shade.addColorStop(a * at, dark(v));
    shade.addColorStop(1 - (1 - b) * at, dark(v));
  }
  glowPaint.fillStyle = shade;
  glowPaint.fillRect(0, 0, w, h);
}
// the scene, waiting under the clip in the clip's own view
function sceneUnderClip() {
  world.space.visible = world.steppe.visible = false;
  scene.fog = null;
  world.light.set([V(0, 0, 0)], 0.4, 0);
  const m = matchClip();
  camera.position.set(0, 0, m.d);
  camera.lookAt(0, 0, 0);
  camera.setViewOffset(W, H, m.side, m.bottom / 2, W, H);
  world.interior.userData.setFade(1);
  matrix.group.visible = true;
  matrix.dim.value = 1;
  matrix.drawBlank(1);
  matrix.setGather(1);
  matrix.setFigure(0, 0);
  caption.style.opacity = '0';
}

// The first intro, built in code: a light leaves the stars for the Earth and a
// ger. The film has taken its place; only its last moment is still used, as
// the state the form begins from.
function introAt(t) {
  const shot = t < T.hit ? 'space' : t < T.ger ? 'steppe' : 'ger';
  world.space.visible = shot === 'space';
  world.steppe.visible = shot === 'steppe';
  scene.fog = shot === 'steppe' ? world.fog : null;
  camera.clearViewOffset();

  if (shot === 'space') {
    const k = easeInOut(seg(t, 2.5, T.hit));
    camera.position.copy(V(0, 0, 0).lerp(CAM_SPACE, k));
    const light = lightAt(t);
    camera.lookAt(light.clone().lerp(HIT, 0.5 * smooth(seg(t, 3, 7.5))));
    const size = lerp(2.2, 9, easeOut(seg(t, 1.4, 3))) * (1 + 0.12 * Math.sin(t * 5)) * lerp(1, 0.55, seg(t, 6, T.hit));
    world.light.set(lightTrail(t, 0), size, seg(t, 0.2, 1.4));
    world.atmoUniforms.uI.value = 0.55 + 0.45 * seg(t, 4, 9);
    world.skyMat.color.setScalar(1.9);
    world.interior.userData.setFade(1);
    matrix.group.visible = false;
  } else if (shot === 'steppe') {
    const k = easeInOut(seg(t, T.hit, 16.2));
    const dive = easeIn(seg(t, 16.1, T.ger));
    camera.position.copy(V(-8, 11, 40).lerp(V(0, 8.6, 4.4), k).lerp(V(0, 4.1, 0.9), dive));
    camera.lookAt(V(-3, 8.5, 0).lerp(V(0, 2.76, 0), smooth(seg(t, T.hit, 14.5))));
    const inside = seg(t, 15.9, 16.6);
    world.light.set(lightTrail(t, T.hit + 0.3), lerp(2.6, 0.3, easeOut(seg(t, T.hit, 14.6))), seg(t, T.hit + 0.3, T.hit + 1) * (1 - inside), 3);
    const { fire, topLight } = world.ger.userData;
    fire.material.opacity = 0.6 + 0.4 * inside;
    fire.material.color.setRGB(1.5, 0.8, 0.32).multiplyScalar(1 + 2.4 * inside);
    topLight.intensity = 3 + 40 * inside;
    world.skyMat.color.setScalar(1.55);
    world.interior.userData.setFade(1);
    matrix.group.visible = false;
  } else {
    const d = fitDistance(0);
    const k = easeInOut(seg(t, T.ger, 23.4));
    camera.position.copy(V(1.1, -1.6, d * 0.9).lerp(V(0, 0, d), k));
    camera.lookAt(0, 0, 0);
    camera.rotateZ(0.24 * (1 - k));
    world.light.set(lightTrail(t, T.ger), 0.9 * (1 + 0.14 * Math.sin(t * 4)), 1 - seg(t, 22.4, 24.2), 3.4);
    world.interior.userData.setFade(smooth(seg(t, 20.8, 23.6)));
    world.skyMat.color.setScalar(lerp(1.7, 1.25, seg(t, 21, 24.5)));
    matrix.group.visible = true;
    matrix.dim.value = 1;
    matrix.drawBlank(seg(t, 20.2, 24.7));
    matrix.setFigure(0, 0);
  }

  // a flash where the light meets the Earth, warm firelight on the way into the ger
  const flash = Math.min(seg(t, 9.5, T.hit), 1 - seg(t, T.hit, 11.3));
  const fire = Math.min(seg(t, 16.4, T.ger), 1 - seg(t, T.ger, 18.2));
  veil.style.background = fire > 0 ? '#ffd9a8' : '#e2ecff';
  veil.style.opacity = Math.max(flash, fire, 1 - seg(t, 0, 1.2)).toFixed(3);
  if (t < 1.2) veil.style.background = '#03050b';

  const line = CAPTIONS.find(([a, b]) => t >= a && t <= b);
  if (line && captionText !== line[2]) { captionText = line[2]; caption.textContent = captionText; }
  caption.style.opacity = line ? Math.min(seg(t, line[0], line[0] + 0.9), 1 - seg(t, line[1] - 0.9, line[1])).toFixed(3) : '0';
}

// ── after the intro
const form = $('form'); const amin = $('amin'); const journey = $('journey'); const reading = $('reading'); const form2 = $('form2'); const home = $('home'); const report = $('report'); const calc = $('calc');
const show = (el) => { el.hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on'))); };
const hide = (el) => { el.classList.remove('on'); el.hidden = true; };

let state = 'intro';
let introT = query.has('t') ? Number(query.get('t')) : 0;
const held = query.has('t');
let time = 0; let stateStart = 0;
let gender = '';
let person = null; // { matrix, name, who, entry }
const view = { bottom: 0, wantBottom: 0, side: 0, wantSide: 0, pos: V(0, 0, 13), look: V(0, 0, 0), figure: 0, wantFigure: 0, wantDim: 1, hasFigure: false, morph: 1,
  mid: { pos: V(0, 0, 13), look: V(0, 0, 0), side: 0, bottom: 0 }, mid2: { pos: V(0, 0, 13), look: V(0, 0, 0), side: 0, bottom: 0 } };
// seconds after the amin too opens: the figure has formed by 2.8, stays, then winds
// into one star and opens as the number
const FIGURE_HOLD = { from: 5.6, to: 10.0 };
const pointer = { x: 0, y: 0 };

function enter(next) {
  state = next;
  stateStart = time;
  matrix.focus = null;
  matrix.setBeam(null);
  matrix.setMarker(null);
  current = null;
  for (const el of [home, form, amin, journey, reading, form2, report, calc]) hide(el);
  $('skip').hidden = next !== 'intro';
  caption.style.opacity = '0';
  veil.style.opacity = '0';
  if (next === 'home') { show(home); home.scrollTop = 0; view.wantFigure = 0; view.wantDim = 1; }
  if (next === 'form') { mode = 'person'; setStep(1); show(form); view.wantFigure = 0; view.wantDim = 1; }
  if (next === 'partner') { show(form2); view.wantFigure = 0; view.wantDim = 1; }
  if (next === 'reveal') { view.wantFigure = 0; view.wantDim = 1; showCalc(); }
  if (next === 'report') { show(report); report.scrollTop = 0; view.wantFigure = 0; view.wantDim = 1; }
  if (next === 'amin') { show(amin); view.wantFigure = 1; view.wantDim = 0.14; }
  if (next === 'journey') {
    $('own').hidden = mode !== 'couple';
    $('pair').hidden = mode === 'couple';
    // one person's matrix stands without words; a couple's says whose it is
    $('hint').textContent = mode === 'couple' ? `${couple.names.join(' + ')} · хосын матриц` : '';
    $('hint').hidden = mode !== 'couple';
    show(journey);
    view.wantFigure = 0; view.wantDim = 1;
  }
}

const lift = () => { $('loader').classList.add('gone'); setTimeout(() => { $('loader').hidden = true; }, 600); };
let filmOver = false;   // the film has played out, or cannot be played
let started = false;    // the reader has tapped the start screen
let tail = null;         // when the film ended, and the second it ended on

function endIntro() {
  film.pause();
  filmBox.hidden = true;
  glow.hidden = true;
  lift();
  matrix.setGather(1);
  matrix.setHeart(1);
  introAt(T.end);
  world.light.set([V(0, 0, 0)], 0.4, 0);
  world.space.visible = world.steppe.visible = false;
  scene.fog = null;
  // start from the clip's own view and ease from there to the form's. Skipped before
  // the clip showed its matrix there is no such view to start from: on an upright phone
  // the matrix then came in from the left edge, so it starts in the middle instead.
  const skipped = !noIntro && introT < SCENE.from - 0.3;
  const m = skipped ? { d: fitDistance(0), side: 0, bottom: 0 } : matchClip();
  view.pos.set(0, 0, m.d);
  view.look.set(0, 0, 0);
  view.side = m.side;
  view.bottom = m.bottom;
  settleView();
  // the frame drawn now must already be in the clip's view: introAt above leaves the
  // camera where the old code-built intro ended, and one frame of that made the
  // matrix jump and come back as the film handed over
  camera.position.copy(view.pos);
  camera.lookAt(view.look);
  camera.setViewOffset(W, H, view.side, view.bottom / 2, W, H);
  handedOver = noIntro || skipped ? null : time;
  enter(query.has('skip') ? 'form' : 'home');
}
let handedOver = null;   // when the film handed over to the scene
// the view's halfway point stands where the view is, so the next move sets off from rest
function settleView() {
  for (const m of [view.mid, view.mid2]) { m.pos.copy(view.pos); m.look.copy(view.look); m.side = view.side; m.bottom = view.bottom; }
}

const sentences = (text, n) => text.split(/(?<=[.!?])\s+/).slice(0, n).join(' ');

// While the numbers arrive on the matrix, what has been worked out is told line by line
// (salkhi-us.merge.mn does the same while it counts): the last line comes as they end.
function showCalc() {
  const lines = mode === 'couple'
    ? [`${couple.names.join(' ба ')}`, `Амин тоо: ${couple.a} ба ${couple.b}`, `Тайллын ${route().length} бүлэг бэлэн боллоо`]
    : [`Төрсөн өдөр: ${person.birth.replace(/-/g, '.')}`, `Амин тоо: ${numberName(person.n)}`, `Таны дүр: ${FIGURES[person.n].name}`,
      `Тайллын ${route().length} бүлэг бэлэн боллоо`];
  $('calc-title').textContent = mode === 'couple' ? 'Хосын матрицыг бодож байна' : 'Матрицыг тань бодож байна';
  const step = (REVEAL_T - 1.6) / lines.length;
  $('calc-list').replaceChildren(...lines.map((text, k) => {
    const li = document.createElement('li');
    li.textContent = text;
    li.style.setProperty('--at', `${(0.9 + k * step).toFixed(2)}s`);
    if (k === lines.length - 1) li.className = 'last';
    return li;
  }));
  show(calc);
}
async function submit() {
  const [year, month, day] = ['year', 'month', 'day'].map((id) => Number($(id).value.trim()));
  const error = $('error');
  error.textContent = '';
  if (!isValidDate(year, month, day)) { error.textContent = 'Төрсөн он, сар, өдрөө зөв оруулна уу.'; return; }
  if (!gender) { error.textContent = 'Хүйсээ сонгоно уу.'; return; }
  const m = computeMatrix({ year, month, day }, 'hand');
  const n = m.points.centre;
  const read = (path) => fetch(textUrl(path)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // the portrait of the amin too, and what its energy means in general
  // the figure of the number in stars, where its picture is made: 7.2 units square fills the ring
  // (?fig=N shows the figure of another number, for looking at a picture whose number
  // no birth date gives as an amin too: 1, 2, 15, 17, 19 and 21 only come at other points)
  const fig = Number(query.get('fig')) || n;
  const [texts, energy, stars] = await Promise.all([read(`by-gender/${gender}/portrait`), read(`numbers/${n}`),
    PICTURES.has(fig) ? figurePoints(asset(`figures/${fig}.jpg`), FIGURE_STARS, 7.2) : null]);
  const entry = texts?.texts?.[n];
  const character = String(energy?.sections?.character ?? '').split(/\n\n+/).filter(Boolean);
  const name = $('name').value.trim();
  const stamp = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('.');
  // the journey's texts (several megabytes) wait until the figure has formed, so on a
  // phone they never compete with its picture; asking for the journey loads them at once
  tier = vipTier; // a new reading starts free (an admin opening a booking sees it all)
  const birth = [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
  person = { birth, m, n, portrait: entry, keywords: energy?.keywords ?? [], character, gender, texts: null };
  const asked = person;
  setTimeout(() => { if (person === asked) personTexts(); }, 12000);
  matrix.setMatrix(m);
  matrix.setFigurePoints(stars);
  view.hasFigure = Boolean(stars);
  $('who').textContent = [$('father').value.trim(), name, stamp].filter(Boolean).join(' · ');
  $('amin-kicker').textContent = name ? `${name}, таны амин тоо` : 'Таны амин тоо';
  $('amin-title').textContent = entry?.title ?? TALENTS[n].name;
  $('amin-name').textContent = `${n} · ${TALENTS[n].name}`;
  $('amin-figure').textContent = FIGURES[n].name;
  $('amin-figure-story').textContent = FIGURES[n].story;
  $('amin-figure-story').classList.add('short');
  $('amin-figure-more').textContent = 'Дэлгэрэнгүй';
  $('amin-figure-more').setAttribute('aria-expanded', 'false');
  // first what the energy means, not a scene from the portrait: that is read in the journey
  $('amin-keys').textContent = person.keywords.join(' · ');
  // what the energy means, then the figure of the number, then the person
  $('amin-text').textContent = TALENTS[n].text;
  $('amin-more').textContent = character[0] ? sentences(character[0], 2) : '';
  enter('reveal');
}

// The form asks one thing to a screen: who the reading is for, then the birth date.
let step = 1;
const stepReady = () => (step === 1 ? Boolean(gender) : ['year', 'month', 'day'].every((id) => $(id).value.trim()));
const markReady = () => $('wnext').classList.toggle('wait', !stepReady());
function setStep(n) {
  form.style.setProperty('--dx', n < step ? '-16px' : '16px');
  step = n;
  for (const el of form.querySelectorAll('.birth__step')) {
    const on = Number(el.dataset.step) === n;
    el.classList.toggle('on', on);
    el.inert = !on;
  }
  $('wcount').textContent = `${n} / 2`;
  $('wnext').textContent = n === 2 ? 'Матрицаа нээх' : 'Үргэлжлүүлэх';
  $('error').textContent = '';
  markReady();
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (step === 2) { submit(); return; }
  if (!gender) { $('error').textContent = 'Хүйсээ сонгоно уу.'; return; }
  setStep(2);
  $('year').focus({ preventScroll: true });
});
$('wback').addEventListener('click', () => { if (step === 2) setStep(1); else enter('home'); });
for (const button of home.querySelectorAll('[data-open]')) button.addEventListener('click', () => enter('form'));
// The twenty-two figures as a deck of cards on the home page. A card is the number in
// its plate, the picture and the name, in a gold frame; a press opens it large, with
// who the figure was and what the number means.
function figureCard(n, large) {
  // (the page's own `make` is set up further down, after this deck is built)
  const make = (tag, cls, text) => { const el = document.createElement(tag); el.className = cls; el.textContent = text; return el; };
  const card = document.createElement(large ? 'div' : 'button');
  card.className = 'tcard';
  if (!large) card.type = 'button';
  // each card lies a little askew, always the same way for the same number
  card.style.setProperty('--r', `${(((n * 37) % 11) - 5) * 0.22}deg`);
  const frame = make('span', 'tcard__frame', '');
  const img = document.createElement('img');
  img.src = asset(large ? `figures/${n}.jpg` : `figures/t/${n}.webp`);
  img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
  const name = FIGURES[n].name;
  frame.append(make('i', 'tcard__num', String(n)), img, make('b', `tcard__name${name.length > 14 ? ' long' : ''}`, name));
  card.append(frame);
  if (!large) { card.append(make('span', 'tcard__cap', TALENTS[n].name)); card.setAttribute('aria-label', `${n}, ${name}`); }
  return card;
}
const cardView = $('cardview');
let cardFrom = null;
function openCard(n, from) {
  cardFrom = from;
  $('cardview-card').replaceChildren(figureCard(n, true));
  $('cardview-kicker').textContent = `${n} · ${TALENTS[n].name}`;
  $('cardview-name').textContent = FIGURES[n].name;
  $('cardview-lead').textContent = TALENTS[n].text;
  $('cardview-story').textContent = FIGURES[n].story;
  cardView.hidden = false;
  cardView.querySelector('.cardview__box').scrollTop = 0;
  requestAnimationFrame(() => requestAnimationFrame(() => cardView.classList.add('on')));
  $('cardview-close').focus({ preventScroll: true });
}
function closeCard() {
  if (cardView.hidden) return;
  cardView.classList.remove('on');
  setTimeout(() => { if (!cardView.classList.contains('on')) cardView.hidden = true; }, 350);
  cardFrom?.focus({ preventScroll: true });
}
for (let n = 1; n <= 22; n += 1) {
  const card = figureCard(n, false);
  card.addEventListener('click', () => openCard(n, card));
  $('home-figures').append(card);
}
$('cardview-close').addEventListener('click', closeCard);
cardView.addEventListener('click', (e) => { if (e.target === cardView) closeCard(); });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); });
$('cardview-go').addEventListener('click', () => { closeCard(); cardFrom = null; enter('form'); });
// the date is typed in one go: digits only, a full part passes on to the next one, and
// deleting in an empty part steps back
for (const ids of [['year', 'month', 'day', 'wnext'], ['year2', 'month2', 'day2', 'name2']]) {
  ids.slice(0, 3).forEach((id, k) => {
    const input = $(id);
    input.addEventListener('input', () => {
      const digits = input.value.replace(/\D/g, '').slice(0, input.maxLength);
      if (digits !== input.value) input.value = digits;
      markReady();
      // a month or a day is full at two digits, or at one that cannot start a longer number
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
$('skip').addEventListener('click', endIntro);
// the song of the site, opened and closed by the visitor
// while the film runs the song keeps to the film's second, afterwards it goes its own way
const sound = createSound($('sound'), asset('urianhai-udgan.mp3'), {
  position: () => (state === 'intro' && !held ? introT : null),
  after: FILM.end,
  waitForStart: !noIntro && !held,   // the start screen's tap opens it with the film
});
$('go').addEventListener('click', () => { enter('journey'); goTo(route()[0]); });
$('overview').addEventListener('click', () => enter('journey'));
$('again').addEventListener('click', () => enter('form'));
$('again2').addEventListener('click', () => enter('form'));
window.addEventListener('pointermove', (e) => { pointer.x = (e.clientX / W) * 2 - 1; pointer.y = (e.clientY / H) * 2 - 1; });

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
const placeName = (key) => PLACE[key] ?? `${POINT_AGES[key]} нас · ${POINT_MEANINGS[key].word}`;
// The small numbers on the lines have no name of their own («the upper middle number»
// says only where it stands, and the little map beside it shows that): they are named
// by what is read there.
const UNNAMED = ['top.mid', 'top.inner', 'right.mid', 'right.inner', 'bottom.mid', 'bottom.inner', 'left.mid', 'left.inner'];
function placeTitle(key, texts) {
  const read = UNNAMED.includes(key) ? chaptersAt(key).map((c) => nameOf(c, texts)) : [];
  return read.length ? read.slice(0, 2).join(' · ') : placeName(key);
}
// a little map of the matrix with the places of a stop lit: where on the matrix it is read
const SVG = 'http://www.w3.org/2000/svg';
function placeIcon(keys, ring = false) {
  const R = matrix.seats.top.at.y;
  const at = (key) => { const p = matrix.seats[key]?.at; return p ? [p.x / R, -p.y / R] : null; };
  const pts = (list) => list.map((key) => at(key).map((v) => v.toFixed(3)).join(',')).join(' ');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '-1.3 -1.3 2.6 2.6');
  svg.setAttribute('class', `where${ring ? ' where--ring' : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  const lit = keys.map(at).filter(Boolean);
  svg.innerHTML = `<circle class="where__ring" r="1"/><polygon points="${pts(['left', 'top', 'right', 'bottom'])}"/><polygon points="${pts(['tl', 'tr', 'br', 'bl'])}"/>`
    + `<path d="M-1 0H1M0-1V1"/>${lit.map(([x, y]) => `<circle class="where__dot" cx="${x.toFixed(3)}" cy="${y.toFixed(3)}" r="0.17"/>`).join('')}`;
  return svg;
}
const stopIcon = (stop) => placeIcon(stop.seats, stop.kind === 'age');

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
  const section = block(`Үйлийн үрийн гурван тоо ${shown} · ${name}`, 'Доод шугамын гурван тоо хамтдаа: 60 нас, доод дунд тоо, доод дотор тоо',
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
function pay(level) {
  tier = Math.max(tier, level);
  const next = wanted ?? current;
  const then = afterPay;
  closeOffer();
  reportKey = '';
  if (then) { then(); return; }
  // the document is drawn again with what is now open; the part asked for opens if the payment reached it
  if (state === 'report') {
    buildReport().then((texts) => {
      if (!next || !sections.has(next) || isClosed(next)) return;
      openSection(next, texts);
      sections.get(next).scrollIntoView({ block: 'start' });
    });
    return;
  }
  if (next && !isClosed(next)) goTo(next);
}
// The way into the paid parts is a window that comes up when the reader goes on to
// something closed: the two packages side by side, each with all it opens. The page
// behind stays as it was, so closing the window loses nothing.
let wanted = null;   // the stop the reader was going to when the window came up
let afterPay = null; // or what the reader was about to do (the couple's reading)
async function offer(level, stop = null) {
  wanted = stop;
  gateTexts ??= await (mode === 'couple' ? couple.texts : personTexts());
  $('offer-body').replaceChildren(lockBlock(null, level));
  const el = $('offer');
  el.hidden = false;
  el.scrollTop = 0; $('offer-box').scrollTop = 0;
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
// closed chapters of a stop that is partly open: their names in one quiet line, and one
// way on (not a whole price list under every text)
function moreBlock(titles, level) {
  const more = make('div', 'more', '');
  more.append(make('p', '', titles.join(' · ')));
  const button = make('button', 'cta cta--small', 'Цааш унших');
  button.type = 'button';
  button.addEventListener('click', () => offer(level, current));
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
    const ages = topic === 'Амьдралын үеүд' ? `${stops.map((stop) => POINT_AGES[stop.id]).join(', ')} нас` : '';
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
  const name = Object.assign(document.createElement('input'), { type: 'text', maxLength: 80, value: $('name').value.trim() });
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
    const deep = all ? { ...all.neutral, ...(gender ? all[gender] : {}) } : null;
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
      const title = ch.id === 'decades' ? `${age} наснаас ${age + 10} нас хүртэл` : nameOf(ch, texts);
      const rewritten = own(ch.id);
      if (needOf(ch.id) > tier) { locked.push([title, needOf(ch.id)]); return null; }
      return rewritten ? mdBlock(title, '', rewritten) : block(title, ch.asks, fieldRows(texts.chapters[ch.id][n]));
    }).filter(Boolean);
    const decadeTitle = `${age} наснаас ${age + 10} нас хүртэл`;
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

let current = null; // the part of the reading that is open and was last touched
// what is still closed to this reader (places and the age chapter close chapter by
// chapter inside their own text; the booking of a meeting is how VIP is bought)
const isClosed = (stop) => mode !== 'couple' && !['place', 'age', 'booking'].includes(stop.kind) && stopNeed(stop) > tier;
function lightStop(stop) {
  matrix.focus = stop && stop.kind !== 'portrait' ? stop.seats : null;
  matrix.setBeam(stop ? stop.beam ?? (stop.seats.length === 2 ? stop.seats : null) : null);
  const agePoint = stop?.kind === 'age' ? currentAge(person.m) : null;
  matrix.setMarker(agePoint ? agePoint.years ?? agePoint.from : null);
}
// ── The reading is one document (owner, 2026-12-04, after salkhi-us.merge.mn): a head
// that says whose it is, then every part in the order of the route, each opened where
// it stands. A closed part says which package opens it; the packages close the page
// and stay within reach in a bar at the foot of the screen.
let reportKey = '';
const sections = new Map(); // stop → its section
function openSection(stop, texts) {
  const sec = sections.get(stop);
  if (!sec) return;
  current = stop;
  lightStop(stop);
  const body = sec.querySelector('.rsec__body');
  if (!body.childElementCount) {
    const [kicker, title, blocks] = stopContent(stop, texts);
    if (mode !== 'couple') {
      const numbers = stopLabel(stop, texts)[1];
      if (numbers) {
        const hero = make('div', 'hero', '');
        const art = stopArt(stop, numbers, texts, 3);
        hero.append(art);
        const own = [...new Set((numbers.match(/\d+/g) ?? []).map(Number))];
        const names = art.names ?? (own.length === 1 && FIGURES[own[0]] ? [FIGURES[own[0]].name] : []);
        hero.append(make('small', 'hero__names', names.join(' · ')));
        body.append(hero);
      }
    }
    if (kicker) body.append(make('p', 'kicker', kicker));
    body.append(...blocks);
    // a first heading that only repeats the part's name is left out
    const same = (text) => String(text ?? '').replace(/[-·\s]+/g, ' ').trim().toLowerCase();
    const head = body.querySelector(':scope > .chapter:first-of-type > h3, :scope > section:first-of-type > h3');
    const name = sec.querySelector('.rsec__name').firstChild.textContent;
    if (head && [title, name].some((t) => same(head.textContent) === same(t))) head.hidden = true;
  }
  body.hidden = false;
  sec.classList.add('open');
  sec.querySelector('.rsec__head').setAttribute('aria-expanded', 'true');
}
function closeSection(stop) {
  const sec = sections.get(stop);
  sec.querySelector('.rsec__body').hidden = true;
  sec.classList.remove('open');
  sec.querySelector('.rsec__head').setAttribute('aria-expanded', 'false');
  if (current === stop) { current = null; lightStop(null); }
}
function reportHead() {
  const out = [make('p', 'report__brand', 'Хувь тавилангийн матриц')];
  const facts = make('dl', 'report__facts', '');
  const fact = (label, value, strong = false) => {
    if (!value) return;
    const dd = make('dd', '', '');
    dd.append(strong ? make('b', '', value) : value);
    facts.append(make('dt', '', label), dd);
  };
  if (mode === 'couple') {
    out.push(make('h1', '', 'Хосын матрицын тайлал'));
    fact('Хос', couple.names.join(' ба '), true);
    fact('Амин тоо', `${numberName(couple.a)} ба ${numberName(couple.b)}`);
  } else {
    out.push(make('h1', '', 'Матрицын тайлал'));
    fact('Нэр', [$('father').value.trim(), $('name').value.trim()].filter(Boolean).join(' '), true);
    fact('Төрсөн', person.birth.replace(/-/g, '.'));
    fact('Амин тоо', numberName(person.n));
    fact('Дүр', FIGURES[person.n].name);
  }
  out.push(facts);
  return out;
}
async function buildReport() {
  const key = [mode, person?.birth, person?.gender, mode === 'couple' ? `${couple.a}+${couple.b}` : '', tier].join('|');
  const texts = await (mode === 'couple' ? couple.texts : personTexts());
  gateTexts = texts;
  if (key === reportKey) return texts;
  reportKey = key;
  const sheet = $('report-sheet');
  sheet.replaceChildren(...reportHead());
  sections.clear();
  const stops = route();
  let group = '';
  for (const stop of stops) {
    if (stop.group !== group) { group = stop.group; sheet.append(make('h2', '', group)); }
    const [name, numbers] = stopLabel(stop, texts);
    const closed = isClosed(stop);
    const sec = make('section', `rsec${closed ? ' closed' : ''}`, '');
    const head = make('button', 'rsec__head', '');
    head.type = 'button';
    head.setAttribute('aria-expanded', 'false');
    const label = make('span', 'rsec__name', name);
    if (numbers) label.append(make('small', '', numbers.replace(/-/g, ' · ')));
    head.append(stopIcon(stop), label, make('span', 'rsec__mark', closed ? TIERS[stopNeed(stop)] : ''));
    const body = make('div', 'rsec__body', '');
    body.hidden = true;
    head.addEventListener('click', () => {
      if (closed) { offer(stopNeed(stop), stop); return; }
      if (sec.classList.contains('open')) closeSection(stop); else openSection(stop, texts);
    });
    sec.append(head, body);
    sections.set(stop, sec);
    sheet.append(sec);
  }
  const open = stops.filter((stop) => stopNeed(stop) <= tier).length;
  // what is still closed, package by package, closes the document
  if (mode !== 'couple' && tier < 2) sheet.append(make('h2', '', 'Тайллын багцууд'), lockBlock(null, tier + 1));
  const end = make('div', 'report__end', '');
  const way = (text, act) => { const b = make('button', 'ghost', text); b.type = 'button'; b.addEventListener('click', act); end.append(b); };
  if (mode === 'couple') way('Өөрийн матриц', backToPerson);
  else way('Хосын тохирол', () => $('pair').click());
  way('Өөр өдөр', () => enter('form'));
  sheet.append(end);
  // the bar at the foot of the screen, while something is still closed
  const bar = $('report-bar');
  bar.hidden = mode === 'couple' || tier >= 2;
  $('report-bar-text').textContent = `Таны тайллын ${stops.length} бүлгээс ${open} нь нээлттэй байна`;
  return texts;
}
$('report-bar-go').addEventListener('click', () => offer(tier + 1));
$('report-back').addEventListener('click', () => goTo(null));
// to a part of the reading: the document comes up, the part opens and is brought into view
async function goTo(stop) {
  if (stop && mode !== 'couple' && !person) return; // pressed before the matrix is worked out
  if (!stop) { current = null; lightStop(null); if (state === 'report') enter('journey'); return; }
  if (stop !== CONTENTS && isClosed(stop)) { offer(stopNeed(stop), stop); return; }
  closeOffer();
  if (state !== 'report') enter('report');
  const texts = await buildReport();
  if (state !== 'report') return;
  if (stop === CONTENTS) { report.scrollTo({ top: $('report-sheet').offsetTop - 70, behavior: 'smooth' }); return; }
  openSection(stop, texts);
  // the first part is read from the head of the document, any other from its own name
  if (stop !== route()[0]) requestAnimationFrame(() => sections.get(stop)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
const travel = (step) => goTo(route()[(Math.max(0, route().indexOf(current)) + step + route().length) % route().length]);
// the stop that reads one seat: its own stop, or in a couple matrix the zone that reads that place alone
const placeStop = (key) => route().find((stop) => (stop.kind === 'place' && stop.id === key)
  || (stop.kind === 'zone' && stop.zone.at.length === 1 && stop.zone.at[0] === key)) ?? null;
$('start').addEventListener('click', () => goTo(route()[0]));
$('prev').addEventListener('click', () => travel(-1));
$('next').addEventListener('click', () => travel(1));
$('close').addEventListener('click', () => goTo(null));
$('contents').addEventListener('click', () => goTo(CONTENTS));
$('contents2').addEventListener('click', () => goTo(CONTENTS));
window.addEventListener('keydown', (e) => {
  if (state !== 'report') return;
  if (e.key === 'Escape' && !$('offer').hidden) { closeOffer(); return; }
  if (e.key === 'Escape') goTo(null);
});
$('scene').addEventListener('click', (e) => {
  if (state !== 'journey') return;
  const stop = placeStop(matrix.pick(e.clientX, e.clientY, camera, W, H, PLACES));
  if (stop !== current) goTo(stop);
});
$('scene').addEventListener('pointermove', (e) => {
  if (state !== 'journey') return;
  $('scene').style.cursor = matrix.pick(e.clientX, e.clientY, camera, W, H, PLACES) ? 'pointer' : '';
});

// ── two people: the couple matrix (both charts added place by place) read
// zone by zone, after the compatibility of the two amin too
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

async function submitPartner() {
  const [year, month, day] = ['year2', 'month2', 'day2'].map((id) => Number($(id).value.trim()));
  const error = $('error2');
  error.textContent = '';
  if (!isValidDate(year, month, day)) { error.textContent = 'Төрсөн он, сар, өдрийг зөв оруулна уу.'; return; }
  const a = person.n;
  const b = computeMatrix({ year, month, day }, 'hand').points.centre;
  couple = {
    m: computeCouple(person.m.date, { year, month, day }, 'all'), a, b,
    names: [$('name').value.trim() || 'Та', $('name2').value.trim() || 'Хос тань'],
    texts: loadCoupleTexts(a, b),
  };
  mode = 'couple';
  matrix.setMatrix(couple.m);
  enter('reveal');
}
function backToPerson() {
  mode = 'person';
  matrix.setMatrix(person.m);
  enter('journey');
}
form2.addEventListener('submit', (e) => { e.preventDefault(); submitPartner(); });
// the couple's reading is part of the paid reading: without it the packages come up first
for (const id of ['pair', 'pair0']) {
  $(id).addEventListener('click', () => {
    if (tier >= 1) { enter('partner'); return; }
    offer(1).then(() => { afterPay = () => enter('partner'); });
  });
}
$('back').addEventListener('click', () => enter('journey'));
$('own').addEventListener('click', backToPerson);

const bottomOf = { form, amin, journey, partner: form2, reveal: calc };
// how fast the view follows: a move is nine tenths done after about 1.3 seconds
const MOVE_RATE = 4.2;
function interactive(dt) {
  const el = bottomOf[state];
  // the chapters of a stop take the right side of a wide screen, the lower part of a narrow one
  const wide = W > 860;
  const reads = current && !reading.hidden;
  // the home page: the matrix stands beside its first words (over them on a narrow
  // screen), and goes back to the middle, dimmed, as the page is scrolled on
  const atHome = state === 'home';
  const top = atHome ? Math.max(0, 1 - home.scrollTop / (H * 0.5)) : 0;
  view.wantBottom = reads ? (wide ? 0 : reading.offsetHeight * 0.9)
    : atHome ? (wide ? 0 : ($('home-text').offsetHeight + 36) * top)
    : el && !el.hidden ? el.offsetHeight + 8 : 0;
  view.wantSide = atHome && wide ? -W * 0.21 * top : 0; // elsewhere the matrix stands in the middle, the text over it
  if (atHome) view.wantDim = 0.22 + 0.78 * top;
  // the document: the matrix stands whole over its head and dims as the page is read on
  const atReport = state === 'report';
  if (atReport) {
    const head = Math.max(0, 1 - report.scrollTop / (H * 0.4));
    report.style.setProperty('--band', (1 - head).toFixed(2));
    view.wantBottom = H * (wide ? 0.5 : 0.48) * head;
    view.wantDim = 0.16 + 0.84 * head;
  }
  // The view follows its goal through two points that each follow the one before in the
  // same way: a move then gathers speed gently, not only sets off from rest, and comes
  // to rest as gently. (With one such point a move of half the screen from stop to stop
  // took three quarters of a second and pulled hardest in its very first frame.)
  // Right after the film the view eases out of the clip's framing more slowly, so the
  // matrix settles into place in one long, calm move as the form comes up.
  const calm = handedOver === null ? 1 : smooth(seg(time - handedOver, 1.2, 3.2));
  const a = 1 - Math.exp(-dt * lerp(2.4, MOVE_RATE, calm));
  const mid = view.mid; const mid2 = view.mid2;
  mid.bottom = lerp(mid.bottom, view.wantBottom, a); mid2.bottom = lerp(mid2.bottom, mid.bottom, a); view.bottom = lerp(view.bottom, mid2.bottom, a);
  mid.side = lerp(mid.side, view.wantSide, a); mid2.side = lerp(mid2.side, mid.side, a); view.side = lerp(view.side, mid2.side, a);
  // a chosen stop is brought close: one place, or two places and the line between them.
  // The portrait keeps the whole matrix, with the amin too in stars over it.
  const portrait = current?.kind === 'portrait';
  if (state === 'journey') { view.wantFigure = portrait ? 1 : 0; view.wantDim = portrait ? 0.14 : 1; }
  const places = !current || portrait || atReport ? [] : matrix.marker ? [matrix.marker] : current.seats.map((key) => matrix.seats[key].at);
  const focus = places.length ? places.reduce((sum, p) => sum.add(p), V(0, 0, 0)).multiplyScalar(1 / places.length) : null;
  const span = focus ? Math.max(...places.map((p) => p.distanceTo(focus))) * 2 : 0;
  const goal = focus
    ? V(focus.x, focus.y, fitDistance(0) * Math.min(1, Math.max(wide ? 0.74 : 0.6, (span + 4.6) / 9.7)))
    // (the distance is set from where the panel will be, not where it is on the way: the
    // matrix then shrinks or grows in one go, in step with its move up or down)
    : V(-pointer.x * 0.45, pointer.y * 0.3, fitDistance(view.wantBottom) * (atHome && wide ? 1.22 : 1));
  mid.pos.lerp(goal, a); mid2.pos.lerp(mid.pos, a); view.pos.lerp(mid2.pos, a);
  mid.look.lerp(focus ? V(focus.x, focus.y, 0) : V(0, 0, 0), a); mid2.look.lerp(mid.look, a); view.look.lerp(mid2.look, a);
  camera.position.copy(view.pos);
  camera.lookAt(view.look);
  camera.setViewOffset(W, H, view.side, view.bottom / 2, W, H);

  matrix.dim.value = lerp(matrix.dim.value, view.wantDim, 1 - Math.exp(-dt * 2.2));
  const step = view.wantFigure > view.figure ? dt / 2.8 : -dt / 1.3;
  view.figure = Math.min(1, Math.max(0, Math.abs(view.wantFigure - view.figure) < Math.abs(step) ? view.wantFigure : view.figure + step));
  // on the amin too a number with a figure shows the figure first: the stars gather
  // into it, it stays a while, then its stars flow on into the number
  const figureFirst = view.hasFigure && state === 'amin';
  view.morph = figureFirst ? seg(time - stateStart, FIGURE_HOLD.from, FIGURE_HOLD.to) : Math.min(1, view.morph + dt / 1.5);
  matrix.setFigure(view.figure, time, view.morph);
  world.skyMat.color.setScalar(1.25);

  const s = time - stateStart;
  if (state === 'form' || state === 'home') { matrix.drawBlank(1); matrix.idle(time); }
  if (state === 'reveal') {
    matrix.reveal(s);
    // one person goes on to the amin too, a couple straight to its first text
    if (s > REVEAL_T && mode === 'couple') { enter('journey'); goTo(route()[0]); } else if (s > REVEAL_T) enter('amin');
  }
  if (state === 'partner') { matrix.reveal(99); matrix.idle(time); }
  if (state === 'amin') matrix.reveal(99);
  if (state === 'journey') { matrix.reveal(99); matrix.idle(time); }

}

// one step of the whole show
function advance(dt) {
  time += dt;
  if (state === 'intro') {
    // The film is the clock while it plays; past its last frame the clock of the wall
    // carries on, as the song does. Song and film start together in one tap and run
    // side by side from files already in memory, so neither is ever moved to meet the
    // other (moving a playing song is heard as a gap).
    if (!held) {
      if (!film.ended) { introT = film.currentTime; tail = null; }
      else {
        tail ??= { at: performance.now(), from: introT };
        introT = tail.from + (performance.now() - tail.at) / 1000;
      }
    }
    filmAt(Math.min(introT, FILM.end));
    if (introT >= FILM.end) endIntro();
  } else {
    interactive(dt);
  }
  if (covered()) return;
  // the painted matrix dims with the code's lines, under the amin too's figure
  backdrop.uniforms.uLight.value = 0.92 * lerp(0.3, 1, matrix.dim.value);
  matrix.apply(proj, time);
  world.tick(time);
}
// the finished frame, then the figure's picture on top of it: the picture keeps its own
// colours, untouched by the bloom and the tone mapping
function draw() {
  composer.render();
  matrix.syncOverlay();
  renderer.autoClear = false;
  renderer.render(matrix.overlay, camera);
  renderer.autoClear = true;
}
// on a phone the figure's story is folded to three lines until asked for
$('amin-figure-more').addEventListener('click', () => {
  const open = $('amin-figure-story').classList.toggle('short') === false;
  $('amin-figure-more').textContent = open ? 'Хураах' : 'Дэлгэрэнгүй';
  $('amin-figure-more').setAttribute('aria-expanded', String(open));
  // the opened story is brought into view inside the panel, which does not grow over the figure
  const story = $('amin-figure-story');
  amin.scrollTo({ top: open ? Math.max(0, story.offsetTop - 70) : 0, behavior: 'smooth' });
});
let last = performance.now();
// ?rec: the show stands still between frames and is moved only by matrixSite.tick,
// so a recording made slower than real time still comes out smooth
const recording = query.has('rec');
// Frames are watched the whole time, not only at the start: the figure of stars and the
// journey cost far more than the form, where the first check used to end. Whenever the
// last 60 frames averaged slower than about 1/45 s, one step of quality goes (see
// lighter): first sharpness down to one pixel per point, then the glow at half size,
// then fewer edge samples. Steps never come back, so the picture does not pump.
let speedFrames = 0; let speedSum = 0;
function watchSpeed(dt) {
  if (recording || covered() || document.hidden || dt > 0.25 || dt <= 0) return;
  speedFrames += 1; speedSum += dt;
  if (speedFrames < 60) return;
  const slow = speedSum / speedFrames > 0.022;
  speedFrames = 0; speedSum = 0;
  if (slow) lighter();
}
// one step lighter; false when nothing is left to give up
function lighter() {
  const now = Math.min(window.devicePixelRatio, ratioCap);
  if (now > 1) { ratioCap = Math.max(1, now - 0.25); resize(); return true; }
  if (!bloomHalf) { bloomHalf = true; resize(); return true; }
  if (samples > 0) {
    samples = samples > 2 ? 2 : 0;
    for (const target of [composer.renderTarget1, composer.renderTarget2]) { target.samples = samples; target.dispose(); }
    return true;
  }
  if (matrix.thinFigure()) return true;
  // last, for a screen drawn without a graphics card: softer, but it moves
  if (now > 0.6) { ratioCap = Math.max(0.6, now - 0.2); resize(); return true; }
  return false;
}
// ?q=N starts N steps lighter (for measuring what each step buys)
for (let k = Number(query.get('q')) || 0; k > 0; k -= 1) lighter();
let restFrom = 0; let restNo = 0;
function frame(now) {
  const dt = (now - last) / 1000;
  advance(recording ? 0 : Math.min(0.05, dt));
  last = now;
  watchSpeed(dt);
  // under the open contents the matrix stands still and dimmed: it is drawn only now and
  // then, so the list scrolls freely on a slow screen
  if (current !== CONTENTS) restFrom = now;
  const resting = now - restFrom > 1500 && (restNo = (restNo + 1) % 8) !== 0;
  // nothing of the scene shows while the film covers it
  if (!covered() && !resting) draw();
  requestAnimationFrame(frame);
}
// for checking by hand or by script: run the show forward without waiting
window.matrixSite = {
  // where the opening stands, for checking: the song's second, and whether the pair's clip runs
  clock: () => ({ introT, state }),
  // where the matrix stands on the screen (its heart and its top point), for checking motion
  probe: () => ({ c: matrix.screen('centre', camera, W, H), t: matrix.screen('top', camera, W, H), state, introT }),
  // how far the song stands from the film, in seconds, while both run
  songOffset: () => (sound.state === 'on' ? sound.audio.currentTime - introT : null),
  tick(seconds) {
    for (let s = 0; s < seconds - 1e-6; s += 1 / 60) advance(Math.min(1 / 60, seconds - s));
    draw();
  },
  step(seconds) {
    if (state === 'intro') endIntro();
    for (let s = 0; s < seconds; s += 1 / 30) advance(1 / 30);
    draw();
    return state;
  },
};

// the scene's first drawing, done ahead (see where it is called): its shaders, every
// number's picture and the sprites that only come later, all sent to the graphics chip
function warmScene() {
  for (const texture of matrix.warm(true)) renderer.initTexture(texture);
  draw();
  matrix.warm(false);
  // and wiped again: the film comes first, and on an upright phone the screen above and
  // below the film's box must be the film's own night, not this drawing left standing
  // (its stars broke off at the box's edge, where the film fades into plain night)
  if (!noIntro) { renderer.setClearColor(FILM_NIGHT, 1); renderer.clear(); }
}
const FILM_NIGHT = '#03050b';   // the colour the film's box fades into (site.css, .filmbox)
// The start screen. The song and the film are loaded whole first, into memory,
// so a phone never stops for the network midway (the ring fills as they come); then
// one tap starts film and song together, the only way a browser lets sound begin.
async function load(url, type, onBytes, onSize) {
  try {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw new Error(String(response.status));
    const size = Number(response.headers.get('content-length'));
    if (size > 0) onSize(size);
    const reader = response.body.getReader();
    const parts = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      onBytes(value.length);
    }
    return URL.createObjectURL(new Blob(parts, { type }));
  } catch {
    return null;   // the files are then played from the network as before
  }
}
function startScreen() {
  const screen = $('opening'); const go = $('opening-go');
  screen.hidden = false;
  lift();
  const sizes = { song: 3.2e6, film: film.src.includes('1080') ? 17e6 : 7e6 };
  const got = { song: 0, film: 0 };
  const show = () => screen.style.setProperty('--p', Math.min(1, (got.song + got.film) / (sizes.song + sizes.film)).toFixed(3));
  const take = (key) => (n) => { got[key] += n; show(); };
  const sized = (key) => (n) => { sizes[key] = n; };
  const loads = Promise.all([
    load(asset('urianhai-udgan.mp3'), 'audio/mpeg', take('song'), sized('song')).then((url) => { if (url) sound.useSource(url); }),
    load(film.src, 'video/mp4', take('film'), sized('film')).then((url) => { if (url) film.src = url; film.load(); }),
  ]);
  return new Promise((resolve) => {
    loads.then(() => {
      screen.style.setProperty('--p', '1');
      screen.classList.add('ready');
      go.disabled = false;
      go.focus({ preventScroll: true });
    });
    go.addEventListener('click', () => {
      // the song is started inside the tap, the only way it may sound; the film (silent,
      // so free to start by itself) the moment the song is really playing, so the two
      // begin on the same beat
      const song = sound.wanted() ? sound.open() : Promise.resolve(false);
      // The film is first started inside the tap too, and held: a phone that saves power
      // or data refuses a film started a moment after the tap, and the opening was then
      // skipped whole. Once started in a tap, the film may be started again freely.
      film.play().catch(() => {});
      film.pause();
      started = true;
      song.catch(() => false).then(() => film.play())
        .catch(() => new Promise((again) => setTimeout(again, 300)).then(() => film.play()))
        .catch(() => { filmOver = true; endIntro(); });
      screen.classList.add('gone');
      setTimeout(() => { screen.hidden = true; }, 900);
      resolve();
    }, { once: true });
  });
}
if (noIntro) { endIntro(); warmScene(); }
else {
  layoutFilm(introT);   // the box has its size before the first frame is drawn
  film.addEventListener('error', () => {
    // the copy held in memory would not play: once more straight from the server
    if (film.src !== film.dataset.file) {
      film.src = film.dataset.file;
      film.load();
      if (started) film.play().catch(() => { filmOver = true; if (state === 'intro') endIntro(); });
      return;
    }
    filmOver = true;
    if (state === 'intro') endIntro();
  });
  if (held) {
    // ?t= holds one moment of the film still
    const hold = () => { film.currentTime = Math.min(introT, FILM.length - 0.05); };
    film.addEventListener('seeked', lift, { once: true });
    if (film.readyState >= 1) hold(); else film.addEventListener('loadedmetadata', hold, { once: true });
  } else {
    // The scene's first drawing builds its shaders and sends its pictures to the
    // graphics chip: a stop of a fifth of a second on a computer, longer on a phone.
    // It is done here, behind the start screen and under the film, so the handover
    // from the clip to the scene has nothing left to build.
    layoutFilm(SCENE.from);
    sceneUnderClip();
    matrix.apply(proj, 0);
    world.tick(0);
    warmScene();
    startScreen();
  }
}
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
    matrix.reveal(99);
    enter('journey');
  }
}
if (query.has('demo')) {
  const [date, g] = query.get('demo').split(',');
  const [y, mo, d] = date.split('-');
  $('year').value = y; $('month').value = Number(mo); $('day').value = Number(d);
  gender = g || 'male';
  await submit();
  const stage = query.get('stage');
  if (query.has('pair')) {
    const [y2, m2, d2] = query.get('pair').split('-');
    $('year2').value = y2; $('month2').value = Number(m2); $('day2').value = Number(d2);
    await submitPartner();
  }
  if (stage) { matrix.reveal(99); enter(stage); }
}
requestAnimationFrame(frame);
