import * as THREE from 'three';
import { canvasTexture } from './cloth';
import { paintBoards, paintedWall } from './tailor';

/**
 * The rest of the room: painted boards all round, a skirting board, a plain ceiling, and the paned window
 * the sun comes through. It is a quiet background, so nothing here is lit or casts a shadow: the light is
 * worked out once and painted on. Every surface shows its inside only, so a camera that backs out through
 * a wall still sees the room.
 */

const FLOOR = -1.47, CEIL = 2.25, BACK = -1.0;
/** the side walls run on behind the back wall, which vanishes when you look from behind it */
const REAR = -2.75, FRONT = 2.75;
/** the far wall, where the light lands, and the wall with the window in it, on the wearer's left */
const FAR = -2.2, LIGHT = 1.75;
/** the walls across the room and the ceiling run on this far past the corners, for a camera out beyond a side wall */
const PAST = 1.65, X0 = FAR - PAST, X1 = LIGHT + PAST;
/** a board is as wide as on the back wall */
const BOARD = 0.275;

/**
 * The window opening. The sun's line runs from the collar up through (1.75, 1.54, 1.10): that is its middle,
 * and light through its top and bottom rows of panes reaches the crown of the head and the belt.
 */
const WIN = { z0: 0.36, z1: 1.8, y0: -0.3, y1: 1.92, cols: 3, rows: 3, deep: 0.13 };

type RGB = [number, number, number];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

class Panels {
  /** the wall that what is added next belongs to: its inward normal (x, z) and where it stands. Seen from behind that wall, it is hidden with it. */
  wall: RGB = [0, 0, -1];
  private side: number[] = [];
  private pos: number[] = []; private uv: number[] = []; private col: number[] = []; private idx: number[] = [];
  /** a flat panel from `o` along `a` and `b`; it faces a × b */
  add(o: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, shade: (p: THREE.Vector3) => RGB, na = 1, nb = 1, uv?: (p: THREE.Vector3) => [number, number]) {
    const at = this.pos.length / 3;
    for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) {
      const p = o.clone().addScaledVector(a, i / na).addScaledVector(b, j / nb);
      this.side.push(...this.wall); this.pos.push(p.x, p.y, p.z); this.col.push(...shade(p)); this.uv.push(...(uv ? uv(p) : [0, 0] as [number, number]));
      if (i < na && j < nb) { const k = at + j * (na + 1) + i; this.idx.push(k, k + 1, k + na + 1, k + 1, k + na + 2, k + na + 1); }
    }
  }
  mesh(map: THREE.Texture | null) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('side', new THREE.Float32BufferAttribute(this.side, 3));
    g.setIndex(this.idx);
    const m = new THREE.MeshBasicMaterial({ map, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 side;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec3 cam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;\nif (dot(cam.xz, side.xy) < side.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
    };
    return new THREE.Mesh(g, m);
  }
}

/** corners gather a little shadow */
const corner = (...d: number[]) => d.reduce((s, x) => s * (1 - 0.3 * Math.exp(-Math.abs(x) / 0.28)), 1);
const grey = (k: number): RGB => [k, k, k];
const tint = (hex: string, k: number): RGB => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

/** where the real sun, shining through its paned mask, reaches the far wall: it carries on from the pool on the floor */
function sunOnFarWall(sun: THREE.SpotLight, w: number, h: number) {
  const eye = new THREE.PerspectiveCamera((sun.angle * 360) / Math.PI, 1, 0.1, 10);
  eye.position.copy(sun.position);
  eye.lookAt(sun.target.position);
  eye.updateMatrixWorld();
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!, im = g.createImageData(w, h), p = v(0, 0, 0);
  const soft = (x: number, a: number, b: number) => THREE.MathUtils.smoothstep(x, a - 14, a + 14) * (1 - THREE.MathUtils.smoothstep(x, b - 14, b + 14));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    p.set(FAR, CEIL - ((j + 0.5) / h) * (CEIL - FLOOR), FRONT - ((i + 0.5) / w) * (FRONT - REAR)).project(eye);
    if (Math.abs(p.x) > 1.3 || Math.abs(p.y) > 1.3 || p.z > 1) continue;
    const x0 = p.x * 256, y0 = -p.y * 256, co = Math.cos(0.32), si = Math.sin(0.32); // the mask is turned a little: see windowGobo
    const x = x0 * co - y0 * si + 256, y = x0 * si + y0 * co + 256;
    let a = 0;
    for (let k = 0; k < 3; k++) for (let q = 0; q < 3; q++) a = Math.max(a, soft(x, 34 + k * 150, 172 + k * 150) * soft(y, 24 + q * 155, 167 + q * 155));
    im.data.set([255, 226, 168, 255 * a], (j * w + i) * 4);
  }
  g.putImageData(im, 0, 0);
  return c;
}

export function buildRoom(sun: THREE.SpotLight) {
  const room = new THREE.Group();
  const H = CEIL - FLOOR, D = FRONT - REAR;

  // ---- boards: the front wall, and the window wall round its opening, which is in its own shade
  const tile = canvasTexture(64, 4, (g) => paintBoards(g, 64, 4), true);
  const boards = new Panels();
  boards.add(v(X1, FLOOR, FRONT), v(X0 - X1, 0, 0), v(0, H, 0),
    (p) => grey(0.9 * corner(p.x - FAR, LIGHT - p.x, p.y - FLOOR, CEIL - p.y)), 32, 10, (p) => [-p.x / BOARD, p.y]);
  // the back wall itself is 4.4 m wide
  for (const [a, b] of [[X0, -2.2], [2.2, X1]]) boards.add(v(a, FLOOR, BACK), v(b - a, 0, 0), v(0, H, 0), (p) => grey(corner(p.y - FLOOR, CEIL - p.y)), 1, 10, (p) => [p.x / BOARD, p.y]);
  const shade = (p: THREE.Vector3) => grey(0.62 * corner(FRONT - p.z, p.y - FLOOR, CEIL - p.y, p.z > BACK ? p.z - BACK : 1));
  const strip = (z0: number, z1: number, y0: number, y1: number) =>
    boards.add(v(LIGHT, y0, z0), v(0, 0, z1 - z0), v(0, y1 - y0, 0), (p) => shade(p), Math.ceil((z1 - z0) / 0.25), Math.ceil((y1 - y0) / 0.25), (p) => [p.z / BOARD, p.y]);
  strip(REAR, BACK, FLOOR, CEIL);
  strip(BACK, WIN.z0, FLOOR, CEIL);
  strip(WIN.z1, FRONT, FLOOR, CEIL);
  strip(WIN.z0, WIN.z1, FLOOR, WIN.y0);
  strip(WIN.z0, WIN.z1, WIN.y1, CEIL);

  // ---- the far wall, with the last of the sun along the bottom of it
  const W = 1024, h = Math.round((W * H) / D);
  const lit = canvasTexture(W, h, (g) => {
    paintBoards(g, W, h, (W * BOARD) / D);
    g.globalCompositeOperation = 'soft-light';
    const light = sunOnFarWall(sun, W / 4, Math.round(h / 4));
    for (let k = 0; k < 2; k++) g.drawImage(light, 0, 0, W, h);
  });
  const far = new Panels();
  far.add(v(FAR, FLOOR, FRONT), v(0, 0, -D), v(0, H, 0), (p) => grey(corner(FRONT - p.z, p.y - FLOOR, CEIL - p.y, p.z > BACK ? p.z - BACK : 1)), 22, 10, (p) => [(FRONT - p.z) / D, (p.y - FLOOR) / H]);

  // ---- plain paint: ceiling, skirting, and the window's joinery and daylight
  const plain = new Panels();
  plain.wall = [0, 0, -1]; // never hidden with a wall
  plain.add(v(X0, CEIL, REAR), v(X1 - X0, 0, 0), v(0, 0, D), (p) => tint('#cfc6b0', 0.92 * corner(p.x - FAR, LIGHT - p.x, FRONT - p.z)), 24, 12);
  const BASE = 0.15, T = 0.02;
  /** a length of skirting: from `o` along `a`, standing out from the wall by `n` */
  const skirting = (o: THREE.Vector3, a: THREE.Vector3, n: THREE.Vector3, k: number) => {
    const f = o.clone().addScaledVector(n, T);
    plain.wall = [n.x, n.z, n.dot(o)];
    plain.add(f, a, v(0, BASE, 0), (p) => tint('#d3cab3', k * (0.8 + (0.2 * (p.y - FLOOR)) / BASE)));
    plain.add(f.clone().setY(FLOOR + BASE), a, n.clone().multiplyScalar(-T), () => tint('#e6ddc6', k));
  };
  skirting(v(X0, FLOOR, BACK), v(X1 - X0, 0, 0), v(0, 0, 1), 0.92);
  skirting(v(X1, FLOOR, FRONT), v(X0 - X1, 0, 0), v(0, 0, -1), 0.86);
  skirting(v(FAR, FLOOR, FRONT), v(0, 0, -D), v(1, 0, 0), 1);
  skirting(v(LIGHT, FLOOR, REAR), v(0, 0, D), v(-1, 0, 0), 0.6);

  const { z0, z1, y0, y1, cols, rows, deep } = WIN, w = z1 - z0, t = y1 - y0, X = LIGHT + deep;
  plain.wall = [-1, 0, -LIGHT];
  // daylight: brighter than paint can be, a touch cooler toward the top
  plain.add(v(X, y0, z0), v(0, 0, w), v(0, t, 0), (p) => { const u = (p.y - y0) / t; return [3.1 - 0.5 * u, 3.0 - 0.2 * u, 2.7 + 0.3 * u]; }, 1, 4);
  // the reveal catches it on the way in
  const day = (p: THREE.Vector3) => tint('#efe7d2', 0.8 + (0.9 * (p.x - LIGHT)) / deep);
  plain.add(v(LIGHT, y0, z0), v(0, 0, w), v(deep, 0, 0), day);
  plain.add(v(LIGHT, y1, z1), v(0, 0, -w), v(deep, 0, 0), day);
  plain.add(v(LIGHT, y0, z0), v(deep, 0, 0), v(0, t, 0), day);
  plain.add(v(LIGHT, y0, z1), v(0, t, 0), v(deep, 0, 0), day);
  // frame and glazing bars: square wood, dark against the light, with a bright edge where it wraps round
  const bar = (za: number, zb: number, ya: number, yb: number, x: number, d: number, k: number) => {
    const face = () => tint('#cfc7b2', k), edge = (p: THREE.Vector3) => tint('#efe7d2', p.x > x + d / 2 ? 1.5 : 0.8);
    plain.add(v(x, ya, za), v(0, 0, zb - za), v(0, yb - ya, 0), face);
    plain.add(v(x, yb, za), v(0, 0, zb - za), v(d, 0, 0), edge);
    plain.add(v(x, ya, zb), v(0, 0, za - zb), v(d, 0, 0), edge);
    plain.add(v(x, ya, zb), v(d, 0, 0), v(0, yb - ya, 0), edge);
    plain.add(v(x, ya, za), v(0, yb - ya, 0), v(d, 0, 0), edge);
  };
  const B = 0.016;
  for (let i = 1; i < cols; i++) bar(z0 + (w * i) / cols - B, z0 + (w * i) / cols + B, y0, y1, X - 0.05, 0.045, 0.66);
  for (let j = 1; j < rows; j++) bar(z0, z1, y0 + (t * j) / rows - B, y0 + (t * j) / rows + B, X - 0.048, 0.043, 0.66);
  const F = 0.045;
  for (const [za, zb, ya, yb] of [[z0, z0 + F, y0, y1], [z1 - F, z1, y0, y1], [z0, z1, y0, y0 + F], [z0, z1, y1 - F, y1]]) bar(za, zb, ya, yb, X - 0.058, 0.05, 0.7);
  // the architrave on the wall, and a sill
  const A = 0.085;
  for (const [za, zb, ya, yb] of [[z0 - A, z0, y0, y1 + A], [z1, z1 + A, y0, y1 + A], [z0, z1, y1, y1 + A]]) bar(za, zb, ya, yb, LIGHT - 0.018, 0.018, 0.6);
  bar(z0 - A - 0.03, z1 + A + 0.03, y0 - 0.045, y0, LIGHT - 0.06, 0.06, 0.66);

  room.add(paintedWall(), boards.mesh(tile), far.mesh(lit), plain.mesh(null));
  return room;
}
