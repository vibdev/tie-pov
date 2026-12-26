import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './style.css';
import { KNOTS } from './knots/catalog';
import type { KnotDef, Program, HandTarget } from './knots/types';
import { Choreo, type Move } from './tie/motion';
import { TieSim } from './tie/sim';
import { Ribbon } from './tie/ribbon';
import { FABRICS, fabricMaterial, tieShadowMaterial, tieUniforms } from './tie/fabric';
import { buildBody, makeShirtMaterial } from './scene/body';
import { buildHead } from './scene/head';
import { woodMaterial } from './scene/wood';
import { LEFT } from './scene/bodyShape';
import { initLook, LOOK_IDS } from './looks';
import { installToneCurve } from './scene/cloth';
import { buildTailoredBody } from './scene/tailor';
import { dressSewn } from './scene/sewn';
import { Thread, stitchedRing } from './scene/thread';

// deep links: #knot=windsor&step=3&view=mirror&lefty=1
const params = new URLSearchParams(location.hash.slice(1));
/** #manual=1: time only advances when a script calls tie.tick(), so captures are exact */
const manual = params.get('manual') === '1';
/** "Sewn In" is how the app looks; #look=atelier|woodblock|blueprint|riso|noir still dress it the old ways */
const sewn = !(LOOK_IDS as readonly string[]).includes(params.get('look') ?? '');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
installToneCurve();

// ---------- renderer / scene ----------
const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a2521');
scene.fog = new THREE.Fog('#2a2521', 1.6, 4.2);
const pmrem = new THREE.PMREMGenerator(renderer);
const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = room;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(70, 1, 0.01, 20);

const hemi = new THREE.HemisphereLight('#fff4e6', '#4a3c30', 1.1);
scene.add(hemi);
const key = new THREE.DirectionalLight('#fff1dc', 2.4);
key.position.set(0.5, 1.6, 1.3);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -0.45;
key.shadow.camera.right = 0.45;
key.shadow.camera.top = 0.45;
key.shadow.camera.bottom = -0.9;
key.shadow.camera.near = 0.5;
key.shadow.camera.far = 4;
key.shadow.bias = -0.0004;
key.shadow.normalBias = 0.0015;
key.shadow.radius = 3;
key.target.position.set(0, -0.2, 0.05);
scene.add(key, key.target);
const fill = new THREE.DirectionalLight('#c9dcff', 0.6);
fill.position.set(-1.2, 0.4, 0.8);
scene.add(fill);

const world = new THREE.Group();
scene.add(world);
const shirt = makeShirtMaterial();
const bodyGroup = sewn ? buildTailoredBody() : buildBody(shirt);
const neck = bodyGroup.getObjectByName('neck')!;
world.add(bodyGroup);
const head = buildHead(woodMaterial);
world.add(head);
/** the shadow under your own chin, where the collar would otherwise look empty */
const shade = bodyGroup.getObjectByName('shade') ?? new THREE.Object3D();
let wall: THREE.Object3D = new THREE.Object3D(); // the room behind you: only the mirror and orbit views see it

if (sewn) {
  dressSewn({ renderer, scene, world, wood: woodMaterial, hemi, key, fill });
  wall = world.getObjectByName('wall')!;
} else {
  // the plain floor the older looks were made for
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 4; x++) {
      const l = 36 + Math.random() * 10;
      g.fillStyle = `hsl(26, 22%, ${l * 0.55}%)`;
      g.fillRect(x * 64 + (y % 2) * 32 - 32, y * 32, 64, 31);
      g.fillRect(x * 64 + (y % 2) * 32 + 224, y * 32, 64, 31);
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.47;
  floor.receiveShadow = true;
  world.add(floor);
}

const tieGroup = new THREE.Group();
world.add(tieGroup);

// ---------- guide: the thread that shows where the wide end goes next ----------
const thread = new Thread();
const guide = thread.group;
tieGroup.add(guide);
/** the same path in the second view, sewn to be read from there and at that size */
const insetThread = new Thread(true);
insetThread.group.visible = false; // only while the second view is drawn
tieGroup.add(insetThread.group);
/** seconds the thread takes to be sewn along the path, just ahead of the tie */
const SEW = 0.95;
let sewClock = Infinity;

// ---------- state ----------
let def: KnotDef = KNOTS[0];
let program!: Program;
let sim!: TieSim;
let choreo!: Choreo;
let ribbon: Ribbon | null = null;
let fabric = FABRICS[0];
function tieMaterial(f: typeof fabric) {
  const m = fabricMaterial(f, renderer.capabilities.getMaxAnisotropy(), sewn);
  if (sewn) { m.envMap = room; m.envMapIntensity = 0.2; } // the older looks light the whole scene with it instead
  return m;
}
let tieMat = tieMaterial(fabric);
let step = 0;
/** one demonstrated move into step `to`; `wait` is a short lead-in so the learner reads the card and sees the path first */
type Anim = { from: number; to: number; t: number; wait: number; dur: number; move: Move };
let anim: Anim | null = null;
/** auto-advance through the remaining steps */
let playing = false;
/** the current move is frozen mid-way */
let paused = false;
let pausedWasPlaying = false;
let holdTimer = 0;
let speed = 1;
let lefty = false;
let showNotation = false;
let showGuide = true;
/** show the current move again and again until the learner goes on (hands are busy with a real tie) */
let loop = false;
let view: 'pov' | 'mirror' | 'orbit' = 'pov';

// ---------- knot thumbnails for the picker ----------
// Each finished knot is tied by the real engine and photographed from the mirror viewpoint, in the
// current fabric. One per frame, drawn to the canvas just before the main render so nothing flickers.
const THUMB = 112;
const thumbs = new Map<string, string>();
const thumbKey = (k: KnotDef) => `${k.id}|${fabric.id}|${lefty}`;
const thumbCam = new THREE.PerspectiveCamera(26, 1, 0.01, 10);
const thumbCanvas = document.createElement('canvas');
thumbCanvas.width = thumbCanvas.height = THUMB;
const thumbCtx = thumbCanvas.getContext('2d')!;
let thumbQueue: KnotDef[] = [];
function queueThumbs() { thumbQueue = KNOTS.filter((k) => !thumbs.has(thumbKey(k))); }

function renderThumb(k: KnotDef) {
  const prog = k.build(lefty);
  const sm = new TieSim(prog);
  const split = tieUniforms.uSplit.value, sheer = tieUniforms.uSheer.value.z, tuck = tieUniforms.uTuck.value;
  tieUniforms.uSheer.value.z = tieUniforms.uTuck.value = 0;
  tieUniforms.uSplit.value = prog.splitS ?? prog.total / 2;
  new Choreo(prog, sm).settle(prog.steps.length - 1, 200);
  const rb = new Ribbon(sm, prog.width, tieMat);
  for (let i = 0; i < 16; i++) rb.update();

  const hidden: [THREE.Object3D, boolean][] = [ribbon!.mesh, guide, head, neck, wall, shade, ...grabMarkers].map((o) => [o, o.visible]);
  ribbon!.mesh.visible = guide.visible = false;
  for (const m of grabMarkers) m.visible = false;
  head.visible = neck.visible = wall.visible = true;
  shade.visible = false;
  const sx = world.scale.x;
  world.scale.x = -1; // as seen in a mirror
  tieGroup.add(rb.mesh);
  world.updateMatrixWorld(true);

  const kc = tieGroup.localToWorld(prog.knotCenter.clone());
  const W = renderer.domElement.width, H = renderer.domElement.height;
  thumbCam.aspect = W / H;
  // frame a square of half-height `r` around the knot, whatever the canvas shape
  const r = k.kind === 'bow' ? 0.08 : 0.068;
  const sq = Math.min(W, H);
  const halfV = r * (H / sq);
  thumbCam.fov = (2 * Math.atan(halfV / 0.32) * 180) / Math.PI;
  thumbCam.position.set(kc.x, kc.y + 0.012, kc.z + 0.32);
  thumbCam.lookAt(kc.x, kc.y - 0.012, kc.z);
  thumbCam.updateProjectionMatrix();
  renderer.render(scene, thumbCam);
  thumbCtx.drawImage(renderer.domElement, (W - sq) / 2, (H - sq) / 2, sq, sq, 0, 0, THUMB, THUMB);

  tieUniforms.uSplit.value = split;
  tieUniforms.uSheer.value.z = sheer;
  tieUniforms.uTuck.value = tuck;
  tieGroup.remove(rb.mesh);
  rb.dispose();
  world.scale.x = sx;
  for (const [o, v] of hidden) o.visible = v;
  const url = thumbCanvas.toDataURL('image/jpeg', 0.85);
  thumbs.set(thumbKey(k), url);
  const img = document.querySelector<HTMLImageElement>(`#knot-list img[data-id="${k.id}"]`);
  if (img) img.src = url;
}

function loadKnot(d: KnotDef, keepStep = false) {
  def = d;
  program = d.build(lefty);
  if (ribbon) {
    tieGroup.remove(ribbon.mesh);
    ribbon.dispose();
  }
  sim = new TieSim(program);
  choreo = new Choreo(program, sim);
  tieUniforms.uSplit.value = program.splitS ?? program.total / 2;
  ribbon = new Ribbon(sim, program.width, tieMat);
  if (sewn) ribbon.mesh.customDepthMaterial = tieShadowMaterial;
  tieGroup.add(ribbon.mesh);
  step = keepStep ? Math.min(step, program.steps.length - 1) : 0;
  anim = null;
  playing = false;
  paused = false;
  settleAt(step, 180);
  rebuildGuide(step);
  renderUI();
  renderKnotList();
}

/** put the tie straight into a step's finished pose (no demonstration) */
function settleAt(i: number, iters = 90) {
  step = i;
  choreo.settle(i, iters);
}

/** demonstrate the move into step `to`, starting from wherever the tie is now */
function startMove(to: number) {
  const move = choreo.begin(step, to);
  anim = { from: step, to, t: 0, wait: 0.6 / speed, dur: move.dur / speed, move };
  paused = false;
  holdTimer = 0;
  rebuildGuide(to);
  sewClock = calm.matches ? Infinity : 0;
  renderUI(to);
}

/**
 * Navigate to a step. Every step's card, path guide and animation describe the same move:
 * arriving at step N demonstrates move N. Jumps settle instantly on N-1, then demonstrate N.
 */
function goTo(target: number, animate = true) {
  target = Math.max(0, Math.min(program.steps.length - 1, target));
  if (anim) { const to = anim.to; anim = null; settleAt(to, 20); }
  paused = false;
  holdTimer = 0;
  if (!animate) {
    settleAt(target);
    rebuildGuide(target);
    renderUI();
    return;
  }
  if (target === 0) { startMove(0); return; }
  if (target !== step + 1) settleAt(target - 1);
  startMove(target);
}

function finishAnim() {
  if (!anim) return;
  step = anim.to;
  anim = null;
  renderUI();
}

const shownStep = () => (anim ? anim.to : step);

/** the thread for the route the active end travels in step i (only for 'follow the path' moves) */
function rebuildGuide(i: number) {
  sewClock = Infinity;
  const mk = program.steps[i].move;
  if (i < 1 || (mk !== 'lay' && mk !== 'thread')) {
    guide.visible = false;
    return;
  }
  const path = choreo.paths[i];
  const st = program.steps[i].state;
  const [g0, g1] = program.steps[i].guide ?? [program.steps[i - 1].state.cps.length - 1, st.cps.length - 1];
  const s0 = path.ctrlArc[g0], s1 = path.ctrlArc[g1];
  // an end that is pulled through falls on down your front: the thread shows that too
  const falls = mk === 'thread' && st.tailKind === 'front';
  const out = !falls ? 0 : st.cps[st.cps.length - 1].p.y > program.knotCenter.y ? 0.05 : 0.045;
  const width = (s: number) => program.width(s + st.headLen);
  const at = (v: typeof view) => (v === 'pov' ? eyeAt(leans(i)) : new THREE.Vector3(0, -0.04, 0.7));
  thread.sew(path, s0, s1 + out, width, perPixel(program.knotCenter), at(view));
  const h = pipEl.clientHeight;
  if (h) {
    posePip();
    const fine = Math.min(1, Math.max(0.55, h / 214));
    insetThread.fineness = fine;
    insetThread.sew(path, s0, s1 + out, width, ((2 * Math.tan((pipCam.fov * Math.PI) / 360) * pipCam.position.distanceTo(program.knotCenter)) / h) * fine, at(pipShows()));
  }
  guide.visible = showGuide;
}
function updateGuide(dt: number) {
  if (!guide.visible) return;
  if (!(anim && paused)) sewClock += dt * speed;
  thread.sewn = Math.min(1, sewClock / SEW);
  // while the tie moves, the stitches it is passing catch the light
  thread.hand = anim && anim.wait <= 0 && !calm.matches ? Math.min(1, anim.t) : -1;
  insetThread.sewn = thread.sewn;
  insetThread.hand = thread.hand;
}
/** a tuck: the tip goes down behind a band you are looking at from above */
const isTuck = (i: number) => program.steps[i].move === 'thread' && program.steps[i].state.cps.at(-1)!.p.y < program.knotCenter.y;
/**
 * A tie of the right length hides its narrow end behind the wide one. The demonstration tie has some to
 * spare, so once the knot is done the spare is put away: hanging out below, it would look like a mistake.
 */
function tuckSpare() {
  let n = 0;
  if (back > 0) while (n < sim.kinStart && sim.pos[n].y < sim.pos[sim.M - 1].y + 0.05) n++;
  tieUniforms.uTuck.value = sim.s(n) * back;
}
/** on a tuck the wide end hangs right over the opening, so while it waits its turn it goes sheer */
function updateSheer() {
  const s = tieUniforms.uSheer.value;
  s.z = 0;
  if (!anim?.move.waiting || !isTuck(anim.to)) return;
  const e = Math.min(1, Math.max(0, anim.t));
  const [from, to] = anim.move.waiting(e);
  const u = Math.min(1, Math.max(0, (e - 0.1) / 0.22));
  s.set(from, to, u * u * (3 - 2 * u));
}

function updateTie(dt: number) {
  if (anim && paused) return; // freeze everything: held fabric and free ends
  let handState = program.steps[step].state;
  sim.beginFrame();
  if (anim) {
    if (anim.wait > 0) anim.wait -= dt;
    else anim.t += dt / anim.dur;
    anim.move.apply(Math.min(1, Math.max(0, anim.t)));
    handState = program.steps[anim.to].state;
    if (anim.t >= 1) finishAnim();
  } else {
    choreo.pose(step);
    if (playing) {
      holdTimer += dt;
      if (holdTimer > 1.4 / speed) {
        if (step < program.steps.length - 1) goTo(step + 1);
        else { playing = false; renderUI(); }
      }
    } else if (loop && step > 0) {
      holdTimer += dt;
      if (holdTimer > 2.2 / speed) goTo(step);
    }
  }
  sim.step(dt);
  updateSheer();
  tuckSpare();
  ribbon!.update();

  const resolve = (h: HandTarget, which: 'right' | 'left'): THREE.Vector3 | null => {
    if (!h) return null;
    if (h === 'grip') {
      const p = sim.pos[sim.gripIndex].clone();
      return p.add(new THREE.Vector3(0, 0, 0.004));
    }
    if (h === 'knot') {
      const k = program.knotCenter;
      return new THREE.Vector3(k.x + (which === 'left' ? LEFT : -LEFT) * 0.006, k.y - 0.045, k.z + 0.02);
    }
    if (h === 'narrow') {
      // the narrow blade, a hand's width below the knot (it hangs behind the wide blade)
      const k = program.knotCenter;
      let best = 0, bd = Infinity;
      for (let i = 0; i < sim.kinStart; i++) {
        const d = Math.abs(sim.pos[i].y - (k.y - 0.16));
        if (d < bd) { bd = d; best = i; }
      }
      return sim.pos[best].clone().add(new THREE.Vector3(0, 0, 0.012));
    }
    return h.clone();
  };
  const done = stepsBack() === 1; // tied: nothing left to hold
  const rt = done ? null : resolve(handState.right, 'right');
  const lt = done ? null : resolve(handState.left, 'left');
  // a small marker shows where each hand should be holding
  placeMarker(grabMarkers[0], rt, handState.right === 'grip', dt);
  placeMarker(grabMarkers[1], lt, handState.left === 'grip', dt);
}

// ---------- grab markers: where your hands should be holding ----------
const markerTex = stitchedRing();
const grabMarkers = [0, 1].map(() => {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, color: '#fff6e2', depthTest: false, transparent: true, opacity: 0, toneMapped: false }));
  m.renderOrder = 9; // under the thread, so a ring never hides the arrowhead
  m.scale.setScalar(0.014);
  tieGroup.add(m);
  return m;
});
/** metres per css pixel at a point, in the main view: the rings never get too small to spot */
const perPixel = (p: THREE.Vector3) => (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.distanceTo(tieGroup.localToWorld(tmpV.copy(p)))) / window.innerHeight;
const tmpV = new THREE.Vector3();
function placeMarker(m: THREE.Sprite, at: THREE.Vector3 | null, active: boolean, dt: number) {
  const mat = m.material;
  const want = at ? (active ? 1 : 0.9) : 0;
  mat.opacity += (want - mat.opacity) * Math.min(1, dt * 8);
  m.visible = mat.opacity > 0.02;
  if (!at) return;
  if (mat.opacity < 0.05) m.position.copy(at);
  else m.position.lerp(at, Math.min(1, dt * 14));
  if (active && !calm.matches) mat.rotation = clock * -0.7;
  const px = perPixel(m.position);
  m.scale.setScalar(active ? Math.max(0.0095, 34 * px) : Math.max(0.007, 25 * px));
}

// ---------- cameras ----------
const eye = new THREE.Vector3(0, 0.13, 0.15);
/**
 * Tucking and tightening happen on the front of the knot, which you can hardly see from straight above.
 * So for those you do what you would do anyway: put your head forward and look back at it.
 */
const leans = (i: number) => (def.kind === 'tie' && i >= program.steps.length - 2 ? 1 : 0);
const eyeAt = (l: number) => new THREE.Vector3(eye.x, eye.y - 0.012 * l, eye.z + 0.052 * l);
/** the extra tilt that keeps the knot where it was in the picture */
const tiltAt = (l: number) => {
  const k = program.knotCenter, a = eyeAt(l);
  return Math.atan2(a.z - k.z, a.y - k.y) - Math.atan2(eye.z - k.z, eye.y - k.y);
};
let lean = 0;
/** in the mirror, a finished tie is seen from a step back: its length is the last thing to check */
const stepsBack = () => (def.kind === 'tie' && !anim && step === program.steps.length - 1 ? 1 : 0);
let back = 0;
const ease = (v: number, to: number, dt: number, rate: number) => (calm.matches || Math.abs(to - v) < 0.002 ? to : v + (to - v) * Math.min(1, dt * rate));
let yaw = 0;
let pitch = -1.86;
/** user zoom, as offsets from a default that fits the whole knot in the free viewport */
let povZoom = 0;
let mirrorZoom = 0;
/** half-width (m) of the working area the learner must see: bow loops are wider than a necktie knot */
/** share of the window's width that is free for the picture (the dock sits beside it in short, wide windows) */
let freeW = 1;
const fitHalfWidth = () => (def.kind === 'bow' ? 0.115 : 0.09);
/** beside a card the picture is close in, on the knot itself; what runs past it is only shirt */
const closeUp = () => (sideCard.matches ? (def.kind === 'bow' ? 0.68 : 0.66) : 1);
function fitPovFov() {
  const dist = eyeAt(lean).distanceTo(program.knotCenter);
  const tanH = (fitHalfWidth() * closeUp()) / dist;
  // vertical fov whose horizontal extent covers the knot; the free area is what is actually visible
  const v = (2 * Math.atan(tanH / (camera.aspect * freeW)) * 180) / Math.PI;
  return Math.max(50, Math.min(120, v)); // portrait phones need a tall vertical fov for a modest horizontal one
}
function fitMirrorDist() {
  const tanH = Math.tan((34 / 2) * Math.PI / 180) * camera.aspect * freeW;
  return Math.max(0.62, (fitHalfWidth() + 0.035) / tanH + 0.09);
}
const povFov = () => Math.max(24, Math.min(125, fitPovFov() + povZoom));
/** share of the window's height that is free for the picture */
let freeH = 1;
/** far enough to see from collar to belt */
const fullDist = () => 0.385 / (Math.tan((17 * Math.PI) / 180) * freeH) + 0.11;
const mirrorDist = () => Math.max(0.3, Math.min(3.4, THREE.MathUtils.lerp(fitMirrorDist(), fullDist(), back) + mirrorZoom));
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, -0.08, 0.09);
controls.enableDamping = true;
controls.minDistance = 0.15;
controls.maxDistance = 2.5;
controls.enabled = false;

function setView(v: typeof view) {
  view = v;
  document.body.classList.remove('view-pov', 'view-mirror', 'view-orbit');
  document.body.classList.add(`view-${v}`);
  document.querySelectorAll('#view-switch button').forEach((b) => {
    const on = (b as HTMLElement).dataset.view === v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  if (document.getElementById('hint')) showHint();
  world.scale.x = v === 'mirror' ? -1 : 1;
  controls.enabled = v === 'orbit';
  syncPip();
  frameView();
  head.visible = neck.visible = wall.visible = v !== 'pov';
  shade.visible = v === 'pov';
  if (v === 'orbit') {
    camera.position.set(0.32, 0.12, 0.6);
    camera.fov = 40;
    controls.target.set(0, -0.08, 0.09);
  }
  camera.updateProjectionMatrix();
  resew();
}
/** the thread is sewn for the place it is seen from */
function resew() {
  if (!program) return;
  const t = sewClock;
  rebuildGuide(shownStep());
  sewClock = t;
}

const HINTS: Record<'pov' | 'mirror' | 'orbit', string> = {
  pov: 'Drag to look, scroll to zoom.',
  mirror: 'Your left hand is on the left. Scroll to zoom.',
  orbit: 'Walk around it. Drag to turn, right-drag to move, scroll to zoom.',
};
const HINTS_SHORT: Record<'pov' | 'mirror' | 'orbit', string> = {
  pov: 'Drag to look, pinch to zoom.',
  mirror: 'Your left hand is on the left.',
  orbit: 'Drag to turn, pinch to zoom.',
};
let hintTimer = 0;
function showHint() {
  const h = document.getElementById('hint')!;
  h.textContent = window.innerWidth <= 700 || matchMedia('(pointer: coarse)').matches ? HINTS_SHORT[view] : HINTS[view];
  h.classList.remove('gone');
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => h.classList.add('gone'), 5000);
}

function recenter() {
  if (view === 'pov') { yaw = 0; pitch = -1.86; povZoom = 0; }
  else if (view === 'mirror') mirrorZoom = 0;
  else { camera.position.set(0.32, 0.12, 0.6); controls.target.set(0, -0.08, 0.09); }
}
/** dir < 0 zooms in */
function zoom(dir: number, amount = 1) {
  if (view === 'pov') povZoom = Math.max(-40, Math.min(40, povZoom + dir * 6 * amount));
  else if (view === 'mirror') mirrorZoom = Math.max(-0.5, Math.min(0.8, mirrorZoom + dir * 0.09 * amount));
  else {
    const d = camera.position.clone().sub(controls.target);
    d.multiplyScalar(Math.pow(1.15, dir * amount));
    d.setLength(Math.max(controls.minDistance, Math.min(controls.maxDistance, d.length())));
    camera.position.copy(controls.target).add(d);
  }
}

// pointer input: one finger/mouse looks around (POV), two fingers pinch-zoom (all views)
const pointers = new Map<number, { x: number; y: number }>();
let pinchDist = 0;
let lastX = 0, lastY = 0;
const pinchSpan = () => {
  const [a, b] = [...pointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) pinchDist = pinchSpan();
  lastX = e.clientX;
  lastY = e.clientY;
  document.getElementById('hint')!.classList.add('gone');
});
const endPointer = (e: PointerEvent) => {
  pointers.delete(e.pointerId);
  pinchDist = 0;
  // continue looking from the surviving finger, not from where it was before the pinch
  const rest = [...pointers.values()][0];
  if (rest) { lastX = rest.x; lastY = rest.y; }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', endPointer);
canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size >= 2) {
    const d = pinchSpan();
    if (pinchDist > 0 && view !== 'orbit') zoom(Math.sign(pinchDist - d), Math.abs(pinchDist - d) / 40);
    pinchDist = d;
    return;
  }
  if (view !== 'pov') return;
  yaw -= (e.clientX - lastX) * 0.0035;
  pitch -= (e.clientY - lastY) * 0.0035;
  yaw = Math.max(-1.1, Math.min(1.1, yaw));
  pitch = Math.max(-2.05, Math.min(-0.35, pitch));
  lastX = e.clientX;
  lastY = e.clientY;
});
canvas.addEventListener('wheel', (e) => {
  if (view !== 'orbit') zoom(Math.sign(e.deltaY), Math.min(3, Math.abs(e.deltaY) / 200));
}, { passive: true });
document.getElementById('btn-center')!.onclick = recenter;
document.getElementById('btn-zin')!.onclick = () => zoom(-1);
document.getElementById('btn-zout')!.onclick = () => zoom(1);

/** start with the knot already framed, instead of drifting into place */
function openFramed() {
  if (view !== 'orbit') camera.fov = view === 'pov' ? povFov() : 34;
  lean = leans(shownStep());
  back = stepsBack();
  updateCamera(0);
  resew();
}

let clock = 0;
function updateCamera(dt: number) {
  lean = ease(lean, leans(shownStep()), dt, 3);
  back = ease(back, stepsBack(), dt, 2.2);
  if (view === 'pov') {
    const breathe = calm.matches ? 0 : Math.sin(clock * 1.25) * 0.0025;
    const at = eyeAt(lean), p = pitch - tiltAt(lean);
    camera.position.set(at.x, at.y + breathe, at.z + breathe * 0.4);
    const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
    camera.up.set(0, 0.5, 1).normalize();
    camera.lookAt(camera.position.clone().add(dir));
    camera.fov += (povFov() - camera.fov) * Math.min(1, dt * 10);
    camera.updateProjectionMatrix();
  } else if (view === 'mirror') {
    camera.up.set(0, 1, 0);
    camera.position.set(0, -0.04 - 0.24 * back, mirrorDist());
    camera.lookAt(0, -0.075 - 0.2 * back, 0.08);
    camera.fov += (34 - camera.fov) * Math.min(1, dt * 10);
    camera.updateProjectionMatrix();
  } else {
    camera.up.set(0, 1, 0);
    controls.update();
  }
}

// ---------- UI ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function setKnotMenu(open: boolean) {
  $('knots').hidden = !open;
  $('knot-btn').setAttribute('aria-expanded', String(open));
  if (open) {
    const cur = $('knots').querySelector<HTMLElement>('button.on');
    cur?.scrollIntoView({ block: 'nearest' });
    cur?.focus();
  } else if ($('knots').contains(document.activeElement)) $('knot-btn').focus();
}
$('knot-btn').addEventListener('click', (e) => { e.stopPropagation(); setKnotMenu($('knots').hidden === true); });
document.addEventListener('pointerdown', (e) => {
  if (!$('knots').hidden && !$('knots').contains(e.target as Node) && !$('knot-btn').contains(e.target as Node)) setKnotMenu(false);
});

function renderKnotList() {
  $('knot-btn-name').textContent = def.name;
  const ul = $('knot-list');
  ul.innerHTML = '';
  for (const k of KNOTS) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = k === def ? 'on' : '';
    if (k === def) b.setAttribute('aria-current', 'true');
    const dots = Array.from({ length: 5 }, (_, i) => `<i class="${i < k.difficulty ? 'f' : ''}"></i>`).join('');
    const level = ['', 'Beginner', 'Easy', 'Intermediate', 'Tricky', 'Advanced'][k.difficulty];
    const src = thumbs.get(thumbKey(k)) ?? '';
    b.innerHTML = `<img class="thumb" data-id="${k.id}" alt="" ${src ? `src="${src}"` : ''} />${k === KNOTS[0] ? '<span class="start">Start here</span>' : ''}<span class="nm">${k.name}</span><span class="sz">${k.size}</span>
      <span class="dots"><span aria-hidden="true">${dots}</span>${level} · ${k.symmetric ? 'symmetric' : 'asymmetric'}</span>
      <span class="blurb">${k.aka ? `<em>a.k.a. ${k.aka}.</em> ` : ''}${k.blurb}</span>`;
    b.onclick = () => {
      if (k !== def) loadKnot(k);
      setKnotMenu(false);
      $('knot-btn').focus(); // the clicked option was just rebuilt, so hand focus back to the opener
    };
    li.appendChild(b);
    ul.appendChild(li);
  }
}

/** Fink–Mao codes are written for right-handers; mirror them for left-handed mode */
const fmtCode = (c: string) => (lefty ? c.replace(/^[LR]/, (m) => (m === 'L' ? 'R' : 'L')) : c);
let announced = '';

function renderUI(shown = shownStep()) {
  const s = program.steps[shown];
  const last = program.steps.length - 1;
  $('step-num').textContent = `Move ${shown + 1} of ${program.steps.length}`;
  $('step-done').textContent = shown === last && !anim ? 'There. That sits nicely.' : '';
  document.body.classList.toggle('notation', showNotation);
  document.body.classList.toggle('tying', shown > 0); // on small screens the swing tag shrinks after the first move
  if ($('step-title').textContent !== s.title) document.querySelector('.words')!.scrollTop = 0;
  $('step-title').textContent = s.title;
  $('step-text').innerHTML = s.text;
  $('step-tip').innerHTML = (s.tip ?? '').replace(/:<\/b> (\S+) /g, ':</b>&nbsp;$1&nbsp;'); // a red label keeps its first two words with it
  const seqEl = $('knot-seq');
  seqEl.innerHTML = '';
  if (def.sequence) {
    const codes = program.steps.map((st) => st.code).filter(Boolean) as string[];
    const doneCount = program.steps.slice(0, shown + 1).filter((st) => st.code).length;
    const curCode = s.code ? doneCount - 1 : -1;
    codes.forEach((c, i) => {
      const sp = document.createElement('span');
      sp.textContent = fmtCode(c);
      sp.className = i === curCode ? 'cur' : i < doneCount ? 'done' : '';
      seqEl.appendChild(sp);
    });
    seqEl.setAttribute('aria-label', `Sequence: ${codes.map(fmtCode).join(' ')}`);
  } else {
    seqEl.innerHTML = '<span>bow</span>';
  }
  // timeline buttons persist (rebuilt only when the knot changes) so keyboard focus survives
  const tl = $('timeline');
  if (tl.dataset.program !== def.id + lefty) {
    tl.dataset.program = def.id + lefty;
    tl.innerHTML = '';
    program.steps.forEach((_, i) => {
      const b = document.createElement('button');
      b.append(document.createElement('i')); // the button itself; the buttonhole is always there under it
      b.onclick = () => { playing = false; goTo(i); };
      tl.appendChild(b);
    });
  }
  program.steps.forEach((st, i) => {
    const b = tl.children[i] as HTMLButtonElement;
    b.dataset.label = `${i + 1}. ${st.title}`;
    b.setAttribute('aria-label', `Step ${i + 1}: ${st.title}`);
    if (i === shown) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
    b.className = i === shown ? 'cur' : i < shown ? 'done' : '';
  });
  const play = $('btn-play');
  const moving = !!anim && !paused;
  play.querySelector('use')!.setAttribute('href', playing || moving ? '#i-pause' : '#i-play');
  play.setAttribute('aria-label', playing || moving ? 'Pause' : paused ? 'Resume' : shown === last ? 'Play all steps from the start' : 'Play the remaining steps');
  play.title = `${play.getAttribute('aria-label')} (space)`;
  ($('btn-prev') as HTMLButtonElement).disabled = shown === 0;
  const nextBtn = $('btn-next');
  nextBtn.textContent = shown === last ? 'Start over' : 'Next move';
  nextBtn.title = shown === last ? 'Back to the start (R)' : 'Next move (→)';
  ($('btn-replay') as HTMLButtonElement).disabled = shown === 0;
  const say = `Step ${shown + 1} of ${program.steps.length}: ${s.title}. ${`${s.text} ${s.tip ?? ''}`.replace(/<[^>]+>/g, '')}`;
  if (say !== announced) { announced = say; $('live').textContent = say; }
  frameView(); // the card's height can change with the text
}

function next() { playing = false; if (shownStep() >= program.steps.length - 1) restart(); else goTo(shownStep() + 1); }
function prev() { playing = false; goTo(shownStep() - 1); }
function replay() { playing = false; goTo(shownStep()); }
function restart() { playing = false; goTo(0, false); }
function keyNext() { if (shownStep() < program.steps.length - 1) next(); }
$('btn-next').onclick = next;
$('btn-prev').onclick = prev;
$('btn-replay').onclick = replay;
$('btn-play').onclick = togglePlay;
/** ▶ plays every remaining step; ❚❚ freezes the current move exactly where it is */
function togglePlay() {
  if (playing || (anim && !paused)) {
    pausedWasPlaying = playing;
    playing = false;
    paused = !!anim;
  } else if (anim && paused) {
    paused = false;
    playing = pausedWasPlaying;
  } else {
    playing = true;
    goTo(step >= program.steps.length - 1 ? 0 : step + 1);
  }
  renderUI();
}
$('legend-btn').onclick = () => {
  const l = $('legend');
  l.hidden = !l.hidden;
  $('legend-btn').setAttribute('aria-expanded', String(!l.hidden));
};
// settings is a popover: any click outside it puts it away
document.addEventListener('pointerdown', (e) => {
  const st = $<HTMLDetailsElement>('settings');
  if (st.open && !st.contains(e.target as Node)) st.open = false;
});
document.querySelectorAll<HTMLButtonElement>('#view-switch button').forEach((b) => (b.onclick = () => setView(b.dataset.view as typeof view)));

$<HTMLInputElement>('opt-notation').onchange = (e) => { showNotation = (e.target as HTMLInputElement).checked; renderUI(); };
$<HTMLInputElement>('opt-guide').onchange = (e) => { showGuide = (e.target as HTMLInputElement).checked; rebuildGuide(shownStep()); };
$<HTMLInputElement>('opt-lefty').onchange = (e) => {
  lefty = (e.target as HTMLInputElement).checked;
  tieGroup.scale.x = lefty ? -1 : 1;
  loadKnot(def, true);
  queueThumbs();
};
$<HTMLInputElement>('opt-loop').onchange = (e) => { loop = (e.target as HTMLInputElement).checked; holdTimer = 0; };
$<HTMLInputElement>('opt-speed').oninput = (e) => (speed = parseFloat((e.target as HTMLInputElement).value));

const sw = $('swatches');
for (const f of FABRICS) {
  const b = document.createElement('button');
  const cloth = document.createElement('i');
  cloth.style.background = f.swatch;
  b.append(cloth);
  b.title = f.name;
  b.setAttribute('aria-label', f.name);
  b.setAttribute('aria-pressed', String(f === fabric));
  b.className = f === fabric ? 'on' : '';
  b.onclick = () => {
    fabric = f;
    tieMat.dispose();
    tieMat = tieMaterial(f);
    if (ribbon) ribbon.mesh.material = tieMat;
    queueThumbs();
    renderKnotList();
    sw.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
  };
  sw.appendChild(b);
}

window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement;
  // let native controls keep their own keys
  if (t.closest('input, select, textarea, [contenteditable="true"]')) return;
  const onButton = !!t.closest('button, summary, a');
  if (e.key === 'ArrowRight') keyNext();
  else if (e.key === 'ArrowLeft') prev();
  else if (e.key === ' ' && !onButton) { e.preventDefault(); togglePlay(); }
  else if (e.key === '1') setView('pov');
  else if (e.key === '2') setView('mirror');
  else if (e.key === '3') setView('orbit');
  else if (e.key === 'Escape') { setKnotMenu(false); $<HTMLDetailsElement>('settings').open = false; }
  else if (e.key.toLowerCase() === 'a') replay();
  else if (e.key.toLowerCase() === 'k') setKnotMenu($('knots').hidden === true);
  else if (e.key.toLowerCase() === 'r') restart();
  else if (e.key.toLowerCase() === 'c') recenter();
  else if (e.key === '+' || e.key === '=') zoom(-1);
  else if (e.key === '-') zoom(1);
  else return;
});

// ---------- loop ----------
/**
 * The knot is framed in the space above the dock, so it is never under the card. The shift is eased:
 * the card grows and shrinks a little with its text and the picture should not jump when it does.
 */
let viewDx = 0, viewDy = 0, viewDxTarget = 0, viewDyTarget = 0;
/** the card stands at the right (desktop, or a phone on its side) instead of under the picture */
const sideCard = matchMedia('(min-width: 961px), (max-height: 560px) and (min-width: 540px)');
/** iPhone Duo opened: the tie has the left page to itself (the same query as in style.css) */
const book = matchMedia('(min-width: 900px) and (max-width: 1000px) and (min-height: 481px) and (max-height: 720px) and (pointer: coarse)');
function frameView(snap = false) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const box = (id: string) => document.getElementById(id)!.getBoundingClientRect(); // all zeros when not displayed
  const card = box('stepcard'), band = box('timeline'), mirror = box('pip');
  viewDxTarget = viewDyTarget = 0;
  freeW = freeH = 1;
  if (card.height && book.matches) {
    freeW = 0.44;
    viewDxTarget = -w / 4;
    viewDyTarget = view === 'pov' ? 0.03 * h : 0;
  } else if (card.height && sideCard.matches) {
    // the picture gets the room between the oval mirror and the card, above the button band
    const x0 = mirror.width ? mirror.right * 0.9 : 0;
    const tape = box('cam-tools');
    const x1 = tape.width && tape.left < card.left ? tape.left : card.left; // on a phone's side the tape is on this side too
    freeW = (x1 - x0) / w;
    freeH = band.top / h;
    viewDxTarget = (x0 + x1) / 2 - w / 2;
    viewDyTarget = band.top / 2 - h / 2 + (view === 'pov' ? 0.02 * h : 0);
  } else if (card.height) {
    const y0 = box('knot-btn').bottom;
    viewDyTarget = (y0 + card.top) / 2 - h / 2;
    freeH = (card.top - y0) / h;
  }
  if (snap) { viewDx = viewDxTarget; viewDy = viewDyTarget; applyViewOffset(); }
}
function applyViewOffset() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (Math.abs(viewDx) > 1 || Math.abs(viewDy) > 1) camera.setViewOffset(w, h, -viewDx, -viewDy, w, h);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
let settleTimers: number[] = [];
let sizedW = 0, sizedH = 0;
function resize() {
  const w = sizedW = canvas.clientWidth, h = sizedH = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  frameView(true);
  resew();
  // when a phone is turned or unfolded, Safari moves its bars and safe areas after the last resize event
  settleTimers.forEach(clearTimeout);
  settleTimers = [100, 450].map((ms) => window.setTimeout(() => frameView(true), ms));
}
window.addEventListener('resize', resize);
resize();
document.fonts.ready.then(() => frameView()); // the card changes height when its own type arrives

// ---------- the second view ----------
// Beside the instructions sits the view you are *not* in: the mirror while you tie from your own
// eyes, your own eyes while you watch the mirror. It is the same scene drawn a second time (plainly,
// whatever look is on) into the canvas under a frame element, which is also the button that swaps.
const pipEl = $<HTMLButtonElement>('pip');
const pipCam = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
const pipBack = new THREE.Color('#2a2521');
let pipFrame = 0, pipOf = '';
const pipRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
const pipQuadCam = new THREE.Camera();
const pipScene = new THREE.Scene();
pipScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { map: { value: pipRT.texture } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D map; varying vec2 vUv;
    void main() {
      vec2 q = vUv * 2.0 - 1.0;
      if (dot(q, q) > 1.0) discard;
      gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  depthTest: false, depthWrite: false,
})));
const pipShows = () => (view === 'mirror' ? 'pov' : 'mirror');
let showPip = params.has('pip') ? params.get('pip') === '1' : params.get('ui') !== '0';
$<HTMLInputElement>('opt-pip').checked = showPip;
$<HTMLInputElement>('opt-pip').onchange = (e) => { showPip = (e.target as HTMLInputElement).checked; syncPip(); };
pipEl.onclick = () => setView(pipShows());
function syncPip() {
  pipEl.hidden = !showPip;
  const pov = pipShows() === 'pov';
  pipEl.firstElementChild!.textContent = pov ? 'Your own eyes' : 'In the mirror';
  pipEl.title = pov ? 'Through your own eyes · click to switch to it (1)' : 'How it looks in the mirror · click to switch to it (2)';
  pipEl.setAttribute('aria-label', pov ? 'Your own view: switch to it' : 'Mirror view: switch to it');
}
/** stand the second camera where it belongs for the step being shown (in the unmirrored world: it is on the centre line) */
function posePip() {
  const w = pipEl.clientWidth, h = pipEl.clientHeight, k = program.knotCenter;
  pipCam.aspect = w / h;
  if (pipShows() === 'pov') {
    const at = eyeAt(lean), p = -1.86 - tiltAt(lean);
    pipCam.fov = Math.max(50, Math.min(120, (2 * Math.atan(fitHalfWidth() / at.distanceTo(k) / pipCam.aspect) * 180) / Math.PI));
    pipCam.position.copy(at);
    pipCam.up.set(0, 0.5, 1).normalize();
    pipCam.lookAt(at.x, at.y + Math.sin(p), at.z + Math.cos(p));
  } else {
    pipCam.fov = 30;
    const t = Math.tan((pipCam.fov / 2) * Math.PI / 180);
    const half = (fitHalfWidth() + 0.012) * (w / h < 0.7 ? 0.68 : 1); // a narrow frame crops the shoulders rather than shrinking the knot
    const dist = THREE.MathUtils.lerp(Math.max(half / (t * (w / h)), 0.105 / t), 0.4 / t, back);
    const y = THREE.MathUtils.lerp(k.y, -0.3, back);
    pipCam.up.set(0, 1, 0);
    pipCam.position.set(k.x, y - 0.01, k.z + dist);
    pipCam.lookAt(k.x, y - 0.03, k.z);
  }
  pipCam.updateProjectionMatrix();
}
function renderPip() {
  if (pipEl.hidden) return;
  const r = pipEl.getBoundingClientRect();
  const b = parseFloat(getComputedStyle(pipEl).borderTopWidth) - 1; // the frame's border covers the square corners of the picture
  const w = r.width - 2 * b, h = r.height - 2 * b;
  if (w < 8 || h < 8) return;
  const pov = pipShows() === 'pov';
  const shown: [THREE.Object3D, boolean][] = [head, neck, wall, shade, guide, ...grabMarkers].map((o) => [o, o.visible]);
  const sx = world.scale.x;
  head.visible = neck.visible = wall.visible = !pov;
  shade.visible = pov;
  insetThread.group.visible = guide.visible;
  guide.visible = false;
  if (!pov) for (const m of grabMarkers) m.visible = false;
  world.scale.x = pov ? 1 : -1;
  world.updateMatrixWorld(true);
  posePip();
  // drawn into its own picture, then laid into the canvas as an oval, so the mirror can be round.
  // It is refreshed every other frame, which nobody can see and phones are glad of.
  const dpr = renderer.getPixelRatio();
  const W = Math.round(w * dpr), H = Math.round(h * dpr);
  const stale = pipRT.width !== W || pipRT.height !== H || pipOf !== view;
  if (stale || manual || pipFrame++ % 2 === 0) {
    if (stale) pipRT.setSize(W, H);
    pipOf = view;
    const bg = scene.background;
    scene.background ??= pipBack; // the illustrated looks draw their own backdrop; the inset needs one
    insetThread.viewHeight = h;
    renderer.setRenderTarget(pipRT);
    renderer.render(scene, pipCam);
    renderer.setRenderTarget(null);
    scene.background = bg;
  }
  world.scale.x = sx;
  world.updateMatrixWorld(true);
  insetThread.group.visible = false;
  for (const [o, v] of shown) o.visible = v;

  const size = renderer.getSize(new THREE.Vector2());
  renderer.setViewport(r.left + b, size.y - r.bottom + b, w, h);
  renderer.autoClear = false;
  renderer.render(pipScene, pipQuadCam);
  renderer.autoClear = true;
  renderer.setViewport(0, 0, size.x, size.y);
}
// #lefty=1: open in left-handed mode, as the left-handed page's link does
if (params.get('lefty') === '1') {
  lefty = $<HTMLInputElement>('opt-lefty').checked = true;
  tieGroup.scale.x = -1;
}
const startKnot = KNOTS.find((k) => k.id === params.get('knot')) ?? KNOTS[0];
setView((params.get('view') as typeof view) ?? 'pov');
loadKnot(startKnot);
if (params.get('step')) goTo(parseInt(params.get('step')!, 10), false);
if (params.get('ui') === '0') {
  document.querySelectorAll<HTMLElement>('aside,#dock,#settings,#hint,#knot-btn,#cam-tools').forEach((e) => (e.style.display = 'none'));
  document.documentElement.style.setProperty('--band', '0px');
}
resize();
openFramed();
if (params.get('cam')) {
  const [x, y, z] = params.get('cam')!.split(',').map(Number);
  setView('orbit');
  camera.position.set(x, y, z);
  controls.target.set(0, y - 0.03, 0.09);
}
// experimental art directions: #look=atelier|woodblock|blueprint|riso|noir
const look = initLook(params.get('look'), { renderer, scene, world, bodyGroup, head, neck, shirt, skin: woodMaterial, hemi, key, fill, overlay: [guide, ...grabMarkers], knotName: () => def.name });
if (params.get('fabric')) {
  const f = FABRICS.find((x) => x.id === params.get('fabric'));
  if (f) (sw.children[FABRICS.indexOf(f)] as HTMLButtonElement).click();
}

let last = performance.now();
let frames = 0;
function frame(now: number) {
  if (frames === 3) document.body.classList.add('ready'); // the scene has drawn: lift the loading screen
  if (++frames > 20 && thumbQueue.length && !manual) renderThumb(thumbQueue.shift()!);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (manual) { requestAnimationFrame(frame); return; }
  tick(dt);
  requestAnimationFrame(frame);
}
function tick(dt: number) {
  // Safari can finish turning or unfolding without a last resize event, so go by the canvas itself
  if (canvas.clientWidth !== sizedW || canvas.clientHeight !== sizedH) resize();
  clock += dt;
  if (Math.abs(viewDyTarget - viewDy) > 0.5 || Math.abs(viewDxTarget - viewDx) > 0.5) {
    viewDx += (viewDxTarget - viewDx) * Math.min(1, dt * 8);
    viewDy += (viewDyTarget - viewDy) * Math.min(1, dt * 8);
    applyViewOffset();
  }
  updateTie(dt);
  updateGuide(dt);
  updateCamera(dt);
  thread.viewHeight = window.innerHeight;
  if (look?.render) look.render(camera);
  else renderer.render(scene, camera);
  renderPip();
  queueThumbs();
}
requestAnimationFrame(frame);

// for debugging / screenshots
(window as unknown as { tie: unknown }).tie = { goTo, setView, tick: (dt: number, n = 1) => { for (let i = 0; i < n; i++) tick(dt); }, get step() { return step; }, get sim() { return sim; }, get ribbon() { return ribbon; }, get anim() { return anim; }, guideVisible: () => guide.visible, get paused() { return paused; },
  /** fraction of tie samples (and hand pinch points) inside the visible canvas, for framing checks */
  cam: () => (p: THREE.Vector3) => tieGroup.localToWorld(p.clone()).project(camera),
  onScreen: () => {
    const k = program.knotCenter;
    const local = [...sim.pos, ...grabMarkers.filter((m) => m.visible).map((m) => m.position)].filter((p) => p.distanceTo(k) < 0.12 && p.y < 0.015); // the work area; excludes an end parked over the shoulder
    const inside = local.filter((p) => { const q = tieGroup.localToWorld(p.clone()).project(camera); return Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1; });
    return inside.length / local.length;
  } };
