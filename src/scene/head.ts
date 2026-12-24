import * as THREE from 'three';

/**
 * The wearer: a tailor's mannequin, carved in pear wood. A calm, featureless head, with only the
 * faintest planes for brow, nose and jaw, on a turned neck with a slim brass collar at the joint.
 * Only ever seen in the mirror and orbit views (in first person you are inside it).
 */

/** a smooth curve through values at 0, 1, 2 … (natural cubic spline: no kinks for the polish to catch) */
function spline(v: number[]) {
  const n = v.length, m = new Array(n).fill(0), c = new Array(n).fill(0), d = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const w = 4 - c[i - 1];
    c[i] = 1 / w;
    d[i] = (6 * (v[i - 1] - 2 * v[i] + v[i + 1]) - d[i - 1]) / w;
  }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  return (x: number) => {
    const i = Math.min(n - 2, Math.max(0, Math.floor(x))), f = x - i, g = 1 - f;
    return g * v[i] + f * v[i + 1] + ((g ** 3 - g) * m[i] + (f ** 3 - f) * m[i + 1]) / 6;
  };
}

/**
 * The head from crown to joint, as a stack of ovals: height at the front and at the back (the ovals tip
 * forward toward the jaw), how far each reaches forward and back, and half its width. Metres.
 */
const OVALS: [yFront: number, yBack: number, front: number, back: number, half: number][] = [
  [0.297, 0.297, -0.012, 0.012, 0],
  [0.2915, 0.2905, 0.02, 0.0455, 0.031],
  [0.2755, 0.273, 0.0475, 0.0735, 0.0535],
  [0.2515, 0.248, 0.0685, 0.0915, 0.0675],
  [0.2235, 0.22, 0.0805, 0.099, 0.0735],
  [0.1945, 0.192, 0.085, 0.0965, 0.0742],
  [0.166, 0.1665, 0.0865, 0.0865, 0.0715],
  [0.1395, 0.145, 0.0865, 0.0735, 0.0668],
  [0.1165, 0.127, 0.0845, 0.0615, 0.0608],
  [0.0975, 0.1115, 0.078, 0.053, 0.0535],
  [0.084, 0.0995, 0.062, 0.0485, 0.0475],
  [0.0775, 0.0905, 0.0445, 0.0475, 0.045],
];
const JOINT = OVALS[OVALS.length - 1];
/** the joint's plane, which tips the way a real neck meets a skull */
const jointY = (z: number) => JOINT[0] + ((JOINT[2] - z) / (JOINT[2] + JOINT[3])) * (JOINT[1] - JOINT[0]);

const bell = (x: number, y: number, x0: number, y0: number, sx: number, sy: number) => Math.exp(-(((x - x0) / sx) ** 2) - ((y - y0) / sy) ** 2);
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** how far the face stands out from the plain form at (x, y): brow, eyes, nose, cheeks and chin, barely there */
function planes(x: number, y: number) {
  const ax = Math.abs(x);
  // the nose is one long plane from the brow, widening a little and dying away softly above the lip
  const ridge = Math.exp(-(Math.pow(ax / (0.0085 + 0.0065 * sstep(0.21, 0.165, y)), 2.2)));
  const nose = 0.0098 * ridge * Math.pow(sstep(0.214, 0.166, y), 1.15) * sstep(0.146, 0.1635, y);
  return nose
    + 0.0016 * bell(ax, y, 0.022, 0.217, 0.026, 0.01)
    - 0.0038 * bell(ax, y, 0.029, 0.1955, 0.022, 0.0155)
    + 0.0016 * bell(ax, y, 0.04, 0.168, 0.02, 0.018)
    + 0.0016 * bell(x, y, 0, 0.1375, 0.024, 0.011)
    + 0.0022 * bell(x, y, 0, 0.1045, 0.02, 0.012);
}

/** a closed form of `rows` rings, each `around` points; the first ring may be a single point */
function loft(rows: number, around: number, at: (u: number, v: number) => THREE.Vector3, shift: THREE.Vector3, pole = false) {
  const pos: number[] = [], block: number[] = [], idx: number[] = [];
  const put = (p: THREE.Vector3) => { pos.push(p.x, p.y, p.z); block.push(p.x + shift.x, p.y + shift.y, p.z + shift.z); };
  if (pole) put(at(0, 0));
  const first = pole ? 1 : 0;
  for (let j = first; j <= rows; j++) for (let i = 0; i < around; i++) put(at(i / around, j / rows));
  const id = (i: number, j: number) => (pole ? 1 : 0) + (j - first) * around + (i % around);
  for (let i = 0; i < around; i++) {
    if (pole) idx.push(0, id(i, 1), id(i + 1, 1));
    for (let j = first; j < rows; j++) idx.push(id(i, j), id(i, j + 1), id(i + 1, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('block', new THREE.Float32BufferAttribute(block, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function headGeometry() {
  // the crown is carried over the top to the other side, so that it closes round and not to a point
  const over = (k: number, s = 1) => { const v = OVALS.map((o) => o[k]); return spline([s * v[2], s * v[1], ...v]); };
  const mid = spline([2, 1, ...OVALS.map((_, i) => i)].map((i) => (OVALS[i][2] - OVALS[i][3]) / 2));
  const deep = spline([-2, -1, ...OVALS.map((_, i) => i)].map((i) => (Math.sign(i) * (OVALS[Math.abs(i)][2] + OVALS[Math.abs(i)][3])) / 2));
  const yF = over(0), yB = over(1), wide = over(4, -1);
  return loft(96, 120, (u, v) => {
    const x = 2 + v * (OVALS.length - 1);
    // more points where the face is
    const a = u * Math.PI * 2, th = a - 0.45 * Math.sin(a);
    const cz = mid(x), dz = deep(x);
    const p = new THREE.Vector3(Math.sin(th) * wide(x), 0, cz + Math.cos(th) * dz);
    const back = (1 - Math.cos(th)) / 2;
    p.y = yF(x) + (yB(x) - yF(x)) * back;
    p.z += planes(p.x, p.y) * sstep(0.015, 0.06, p.z);
    return p;
  }, new THREE.Vector3(0, 0, 0), true);
}

/** the neck, turned from its own block: a slow taper from inside the collar up into the joint */
export function neckGeometry() {
  return loft(20, 64, (u, v) => {
    const a = u * Math.PI * 2, k = Math.pow(1 - v, 1.0);
    const r = 0.0575 + (0.0445 - 0.0575) * sstep(0.12, 0.98, k);
    const z = -0.002 + Math.cos(a) * r;
    const top = jointY(z) + 0.0015;
    return new THREE.Vector3(Math.sin(a) * r, -0.02 + (top + 0.02) * k, z);
  }, new THREE.Vector3(0.03, 0.4, 0.06));
}

export function buildHead(wood: THREE.Material) {
  const head = new THREE.Group();
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = mesh.receiveShadow = true;
    head.add(mesh);
    return mesh;
  };
  add(headGeometry(), wood);

  // the brass collar: a slim bead between two fine steps, lying in the plane of the joint
  const profile = [[0.0425, -0.0032], [0.0466, -0.0032], [0.0472, -0.0026], [0.0472, -0.0019], [0.0481, -0.0013], [0.0486, 0], [0.0481, 0.0013], [0.0472, 0.0019], [0.0472, 0.0026], [0.0466, 0.0032], [0.0425, 0.0032]];
  const ring = add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 72), new THREE.MeshStandardMaterial({ color: '#d0a040', roughness: 0.28, metalness: 0.9 }));
  ring.position.set(0, jointY(-0.002), -0.002);
  ring.rotation.x = Math.atan2(JOINT[1] - JOINT[0], JOINT[2] + JOINT[3]);
  return head;
}
