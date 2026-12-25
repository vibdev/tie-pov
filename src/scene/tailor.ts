import * as THREE from 'three';
import { torsoAt, bodyFront } from './bodyShape';
import { Seams, weaveMaterial, canvasTexture } from './cloth';
import { neckGeometry } from './head';
import { woodMaterial } from './wood';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** the torso the tie rests on, with the corners of its profile eased (always inward, clear of the tie) */
function easedTorso(y: number) {
  let a = 0, b = 0, w = 0;
  for (let k = -4; k <= 4; k++) {
    const q = torsoAt(y + k * 0.0045), wk = 5 - Math.abs(k);
    a += q.a * wk; b += q.b * wk; w += wk;
  }
  return { a: a / w, b: b / w };
}

type Surface = (u: number, v: number) => THREE.Vector3;

/** a grid over a surface, with the \`cloth\` coordinates (metres along the cloth) the weave needs */
function clothGrid(f: Surface, nu: number, nv: number, flip = false) {
  const pos: number[] = [], cloth: number[] = [], idx: number[] = [];
  const pts: THREE.Vector3[][] = [];
  for (let j = 0; j <= nv; j++) { pts.push([]); for (let i = 0; i <= nu; i++) pts[j].push(f(i / nu, j / nv)); }
  const down = new Array(nu + 1).fill(0);
  for (let j = 0; j <= nv; j++) {
    let across = 0;
    const row: number[] = [];
    for (let i = 0; i <= nu; i++) { if (i) across += pts[j][i].distanceTo(pts[j][i - 1]); row.push(across); }
    for (let i = 0; i <= nu; i++) {
      if (j) down[i] += pts[j][i].distanceTo(pts[j - 1][i]);
      pos.push(pts[j][i].x, pts[j][i].y, pts[j][i].z);
      cloth.push(row[i] - across / 2, down[i]);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('cloth', new THREE.Float32BufferAttribute(cloth, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** outward normal of a surface by differences; \`out\` says which way is out */
function normalOf(f: Surface, u: number, v: number, sign: number) {
  const e = 0.004;
  const p = f(u, v);
  const a = f(Math.min(1, u + e), v).sub(f(Math.max(0, u - e), v));
  const b = f(u, Math.min(1, v + e)).sub(f(u, Math.max(0, v - e)));
  const n = a.cross(b).normalize();
  if (n.x * p.x + n.z * p.z < 0 && sign) n.negate();
  return n;
}

/**
 * One wing of the collar, as a single piece of cloth: from the point in front, round to the middle of
 * the back. u runs front to back, v from the fold down to the edge.
 */
function collarWing(s: number): Surface {
  const TIP = v3(0.056, -0.064, 0.1145); // the collar point
  const T0 = 0.13;
  return (u, v) => {
    // the fold at the top, which rises a little toward the back
    const th = mix(T0, Math.PI, u);
    const k = sstep(0, 0.17, u);
    const rTop = mix(0.0845, 0.0735, k);
    const top = v3(Math.sin(th) * rTop, mix(0.031, 0.0395, k), Math.cos(th) * rTop);
    // the lower edge: straight from the point back to the shoulder, then round the neck
    const tb = mix(0.86, Math.PI, u);
    const back = v3(Math.sin(tb) * 0.093, -0.009, Math.cos(tb) * 0.0895);
    const bottom = TIP.clone().lerp(back, 1 - Math.pow(1 - Math.min(1, u / 0.34), 2.1));
    const p = top.lerp(bottom, v);
    // a soft roll out of the fold, and a slight belly in the leaf
    const out = v3(Math.sin(th), 0, Math.cos(th));
    p.addScaledVector(out, 0.0042 * Math.sin(Math.PI * Math.min(1, v * 1.25 + 0.02)) * (1 - 0.4 * v));
    p.x *= s;
    return p;
  };
}

/** the outline of the front of a shoe seen from above: half-width along its length */
function shoe(leather: THREE.Material, sole: THREE.Material, lace: THREE.Material) {
  const g = new THREE.Group();
  const L = 0.3;
  const wAt = (t: number) => 0.049 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, 0.06 + 0.94 * t))), 0.42) * (0.86 + 0.2 * sstep(0.3, 0.72, t));
  const hAt = (t: number) => mix(0.085, 0.034, sstep(0.3, 0.86, t)) * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.86) / 0.14), 3)), 0.5);
  const loft = (grow: number, h: (t: number) => number, y0: number) => {
    const pos: number[] = [], idx: number[] = [], N = 28, C = 18;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= C; j++) {
      const t = i / N, a = (j / C) * Math.PI;
      const w = wAt(t) * grow, hh = h(t);
      pos.push(Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.7) * w, y0 + Math.pow(Math.sin(a), 0.75) * hh, (t - 0.42) * L * (grow > 1 ? 1.02 : 1));
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j; idx.push(a, a + 1, a + C + 1, a + 1, a + C + 2, a + C + 1); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  };
  g.add(new THREE.Mesh(loft(1, hAt, 0.012), leather), new THREE.Mesh(loft(1.09, () => 0.014, 0), sole));
  // the toe cap's seam and the laces
  for (const [t, h] of [[0.8, 0.0018]] as const) {
    const cap = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 24, Math.PI), sole);
    cap.scale.set(wAt(t) * 0.99, hAt(t) + h, 0.05);
    cap.position.set(0, 0.012, (t - 0.42) * L);
    g.add(cap);
  }
  for (let i = 0; i < 4; i++) {
    const t = 0.42 + i * 0.065;
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(0.0026, 0.036 - i * 0.002, 3, 6), lace);
    l.rotation.z = Math.PI / 2;
    l.position.set(0, 0.0135 + hAt(t), (t - 0.42) * L);
    g.add(l);
  }
  g.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  return g;
}

/** the shirt you are wearing, cut and sewn. Same torso as the plain body, so the tie rests on it the same way. */
export function buildTailoredBody() {
  const body = new THREE.Group();
  const seams = new Seams();
  const THREAD = '#b08f58';
  const cotton = weaveMaterial('#f6eedd');
  const collarCotton = weaveMaterial('#f8f1e2', { cell: 0.001, crease: 0.00012 });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    body.add(mesh);
    return mesh;
  };
  const wool = new THREE.MeshLambertMaterial({ color: '#33415f' });
  const leather = new THREE.MeshStandardMaterial({ color: '#5a2c17', roughness: 0.36 });
  const soleM = new THREE.MeshLambertMaterial({ color: '#2a1810' });
  const laceM = new THREE.MeshLambertMaterial({ color: '#e9d9b8' });
  const brass = new THREE.MeshStandardMaterial({ color: '#d0a040', roughness: 0.28, metalness: 0.9 });

  // ---- torso
  const torso = (y0: number, y1: number, grow = 0): Surface => (u, v) => {
    const y = mix(y0, y1, v), t = (u - 0.5) * 2 * Math.PI;
    const { a, b } = easedTorso(y);
    return v3(Math.sin(t) * (a + grow), y, Math.cos(t) * (b + grow));
  };
  // The waist sits where a tie of the right length ends: every knot's wide tip comes to rest at y = -0.575.
  add(clothGrid(torso(-0.004, -0.6), 96, 90), cotton);
  const plain = (g: THREE.BufferGeometry) => { g.deleteAttribute('cloth'); return g; };
  add(plain(clothGrid(torso(-0.592, -0.88), 48, 10)), wool);
  add(plain(clothGrid(torso(-0.576, -0.616, 0.006), 64, 2)), leather);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.042, 0.008), brass);
  buckle.position.set(0, -0.596, bodyFront(0, -0.596) + 0.008);
  body.add(buckle);

  const front = (x: number, y: number, lift = 0) => {
    const { a, b } = easedTorso(y);
    const q = Math.max(0, 1 - (x / a) * (x / a));
    return v3(x, y, b * Math.sqrt(q) + lift);
  };
  const frontN = (x: number, y: number) => normalOf((u, v) => front(x + (u - 0.5) * 0.02, y - (v - 0.5) * 0.02), 0.5, 0.5, 1);
  const line = (n: number, f: (t: number) => [number, number], lift = 0.0002) =>
    Array.from({ length: n + 1 }, (_, i) => { const [x, y] = f(i / n); const nn = frontN(x, y); return { p: front(x, y).addScaledVector(nn, lift), n: nn }; });

  // ---- button band down the front: a folded strip, sewn along both edges
  const PW = 0.0165;
  add(clothGrid((u, v) => {
    const x = mix(-PW, PW, u), edge = Math.min(1, Math.min(u, 1 - u) * 14);
    return front(x, mix(-0.012, -0.585, v), 0.0014 * Math.sqrt(edge));
  }, 18, 70), collarCotton, false);
  for (const s of [1, -1]) seams.run(line(80, (t) => [s * (PW - 0.0038), mix(-0.03, -0.575, t)], 0.0014), THREAD);

  // ---- buttons, four holes, cross-stitched in red
  const prof = [[0, 0.0011], [0.0036, 0.0011], [0.0042, 0.0018], [0.0054, 0.002], [0.006, 0.0012], [0.006, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const bGeo = new THREE.LatheGeometry(prof, 28);
  bGeo.rotateX(Math.PI / 2);
  const pearl = new THREE.MeshStandardMaterial({ color: '#f6efe0', roughness: 0.22, side: THREE.DoubleSide });
  const crossStitch = (p: THREE.Vector3, q: THREE.Quaternion) => {
    const n = v3(0, 0, 1).applyQuaternion(q);
    for (const s of [1, -1]) seams.run([-1, 1].map((k) => ({ p: v3(k * 0.0015, k * s * 0.0015, 0.00115).applyQuaternion(q).add(p), n })), '#c8402c', 0.0042, 0.0038, 0.0004);
  };
  for (let y = -0.1; y > -0.55; y -= 0.095) {
    const n = frontN(0, y), p = front(0, y, 0.0014);
    const b = new THREE.Mesh(bGeo, pearl);
    b.position.copy(p);
    b.quaternion.setFromUnitVectors(v3(0, 0, 1), n);
    b.castShadow = b.receiveShadow = true;
    body.add(b);
    crossStitch(p, b.quaternion);
  }

  // ---- breast pocket
  const px0 = 0.062, px1 = 0.146, py0 = -0.152, py1 = -0.262;
  const pocket: Surface = (u, v) => {
    const x = mix(px0, px1, u);
    const y = mix(py0, py1 - 0.012 * (1 - Math.abs(2 * u - 1)), v);
    return front(x, y, 0.0013);
  };
  add(clothGrid(pocket, 14, 14), cotton, false);
  const pocketLine = (pts: [number, number][]) => pts.map(([u, v]) => { const p = pocket(u, v); return { p, n: frontN(p.x, p.y) }; });
  const ramp = (n: number, a: [number, number], b: [number, number]) => Array.from({ length: n + 1 }, (_, i) => [mix(a[0], b[0], i / n), mix(a[1], b[1], i / n)] as [number, number]);
  seams.run(pocketLine([...ramp(12, [0.04, 0.02], [0.04, 0.96]), ...ramp(6, [0.04, 0.96], [0.5, 0.96]), ...ramp(6, [0.5, 0.96], [0.96, 0.96]), ...ramp(12, [0.96, 0.96], [0.96, 0.02])]), THREAD);
  seams.run(ramp(12, [0.04, 0], [0.96, 0]).map(([u]) => { const x = mix(px0, px1, u), y = py0 - 0.016; return { p: front(x, y, 0.0015), n: frontN(x, y) }; }), THREAD);

  // ---- shoulder yoke and armhole seams
  for (const s of [1, -1]) {
    const yoke: { p: THREE.Vector3; n: THREE.Vector3 }[] = [], arm: typeof yoke = [];
    for (let i = 0; i <= 60; i++) {
      const y = mix(-0.024, -0.083, i / 60), { a, b } = easedTorso(y), z = 0.03 + 0.012 * (i / 60);
      const x = s * a * Math.sqrt(Math.max(0, 1 - (z / b) ** 2));
      yoke.push({ p: v3(x, y, z), n: v3(x / (a * a), 0.9 / a * 0.12 + 4, z / (b * b)).normalize() });
    }
    for (let i = 0; i <= 80; i++) {
      const y = mix(-0.074, -0.27, i / 80), x = s * mix(0.168, 0.176, Math.sin((Math.PI * i) / 80)), { a } = easedTorso(y);
      if (Math.abs(x) > a * 0.999) continue;
      arm.push({ p: front(x, y), n: frontN(x, y) });
    }
    seams.run(yoke, THREAD);
    if (arm.length > 2) seams.run(arm, THREAD);
  }

  // ---- neck
  const neck = add(neckGeometry(), woodMaterial, false);
  neck.name = 'neck';
  // from your own eyes there is no neck to see, only the shadow under your chin
  const shade = new THREE.Mesh(new THREE.CircleGeometry(0.0655, 48), new THREE.MeshBasicMaterial({
    map: canvasTexture(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
      r.addColorStop(0, '#a9805f'); r.addColorStop(0.7, '#8f6a4d'); r.addColorStop(1, '#5d432f');
      g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    }),
  }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.024;
  shade.name = 'shade';
  body.add(shade);

  // ---- collar: the stand round the neck, and the folded leaf with real thickness
  const stand: Surface = (u, v) => {
    const t = mix(-0.16, Math.PI * 2 - 0.1, u), r = mix(0.0665, 0.0685, v);
    return v3(Math.sin(t) * r, mix(0.034, -0.01, v), Math.cos(t) * r);
  };
  add(clothGrid(stand, 72, 4), collarCotton);
  {
    // buttoned at the throat, as it is under a tie
    const t = -0.02, p = v3(Math.sin(t) * 0.0677, 0.012, Math.cos(t) * 0.0677), b = new THREE.Mesh(bGeo, pearl);
    b.position.copy(p);
    b.rotation.y = t;
    crossStitch(p, b.quaternion);
    b.castShadow = b.receiveShadow = true;
    body.add(b);
  }
  for (const s of [1, -1]) {
    const f = collarWing(s);
    const TH = 0.0015;
    const inner: Surface = (u, v) => f(u, v).addScaledVector(normalOf(f, u, v, 1), -TH);
    add(clothGrid(f, 48, 18, s < 0), collarCotton);
    add(clothGrid(inner, 48, 18, s > 0), collarCotton);
    // the rolled edges join the two layers; the fold joins the leaf to the stand
    const rim = (a: (t: number) => THREE.Vector3, b: (t: number) => THREE.Vector3, bulge: (t: number) => THREE.Vector3): Surface => (u, v) =>
      a(u).lerp(b(u), v).addScaledVector(bulge(u), 0.0008 * Math.sin(Math.PI * v));
    add(clothGrid(rim((t) => f(t, 1), (t) => inner(t, 1), (t) => f(t, 1).sub(f(t, 0.97)).normalize()), 48, 4), collarCotton, false);
    add(clothGrid(rim((t) => f(0, t), (t) => inner(0, t), (t) => f(0, t).sub(f(0.01, t)).normalize()), 18, 4), collarCotton, false);
    const fold: Surface = (u, v) => {
      const a = f(u, 0), th = mix(0.13, Math.PI, u);
      const b = v3(s * Math.sin(th) * 0.0665, 0.034, Math.cos(th) * 0.0665);
      const p = a.clone().lerp(b, v);
      p.y += 0.0032 * Math.sin(Math.PI * v);
      return p;
    };
    add(clothGrid(fold, 48, 6), collarCotton);
    // topstitching, 5 mm in from the edge
    const inset = 0.0055;
    const on = (u: number, v: number) => ({ p: f(u, v), n: normalOf(f, u, v, 1) });
    const vEdge = (u: number) => 1 - inset / f(u, 0).distanceTo(f(u, 1));
    const uEdge = (v: number) => (inset / f(0, v).distanceTo(f(0.02, v))) * 0.02;
    const u1 = uEdge(0.95);
    seams.run(Array.from({ length: 41 }, (_, i) => { const v = mix(0.04, vEdge(u1), i / 40); return on(uEdge(v), v); }), THREAD);
    seams.run(Array.from({ length: 121 }, (_, i) => { const u = mix(u1, 1, i / 120); return on(u, vEdge(u)); }), THREAD);
  }

  // ---- trousers and shoes: what you see past your own chest
  const legG = new THREE.CylinderGeometry(0.078, 0.066, 0.62, 28);
  for (const s of [1, -1]) {
    const leg = add(legG, wool);
    leg.position.set(s * 0.09, -1.14, 0);
    const sh = shoe(leather, soleM, laceM);
    sh.position.set(s * 0.1, -1.468, 0.05);
    sh.rotation.y = s * 0.12;
    body.add(sh);
  }

  body.add(seams.build());
  return body;
}

// ---------------------------------------------------------------- the room

/** pale oak boards, laid across your view */
export function oakFloor() {
  const W = 2048, H = 1024, boards = 8;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const t = canvasTexture(W, H, (g) => {
    const bh = H / boards;
    for (let b = 0; b < boards; b++) {
      const y = b * bh, cut = rnd() * W;
      for (const [x0, x1] of [[cut - W, cut], [cut, cut + W]]) {
        g.save();
        g.beginPath(); g.rect(x0, y, x1 - x0, bh); g.clip();
        g.fillStyle = `hsl(${33 + rnd() * 4}, ${40 + rnd() * 10}%, ${62 + rnd() * 9}%)`;
        g.fillRect(x0, y, x1 - x0, bh);
        // long, slightly wandering grain
        for (let i = 0; i < 70; i++) {
          const gy = y + rnd() * bh, x = rnd() * W, l = 200 + rnd() * 900, w = (rnd() - 0.5) * 10;
          g.strokeStyle = rnd() > 0.3 ? `rgba(120, 76, 30, ${0.05 + rnd() * 0.13})` : `rgba(255, 238, 205, ${rnd() * 0.2})`;
          g.lineWidth = 0.8 + rnd() * 1.8;
          for (const o of [-W, 0]) {
            g.beginPath(); g.moveTo(x + o, gy); g.bezierCurveTo(x + o + l * 0.3, gy + w, x + o + l * 0.6, gy - w, x + o + l, gy + w * 0.4); g.stroke();
          }
        }
        g.fillStyle = 'rgba(70, 42, 16, 0.55)'; g.fillRect(x1 - 2.5, y, 2.5, bh);
        g.fillStyle = 'rgba(255, 240, 210, 0.35)'; g.fillRect(x0, y + 3, x1 - x0, 2);
        g.restore();
      }
      g.fillStyle = 'rgba(62, 37, 14, 0.78)'; g.fillRect(0, y, W, 3);
    }
  }, true);
  t.repeat.set(8 / 2.3, 8 / 1.15);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.MeshLambertMaterial({ map: t }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.47;
  floor.receiveShadow = true;
  return floor;
}

/** painted boards, `board` pixels wide */
export function paintBoards(g: CanvasRenderingContext2D, w: number, h: number, board = 64) {
  g.fillStyle = '#8fa39a'; g.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += board) {
    const s = g.createLinearGradient(x, 0, x + board, 0);
    s.addColorStop(0, 'rgba(25,40,38,.42)'); s.addColorStop(0.05, 'rgba(255,255,255,.2)'); s.addColorStop(0.14, 'rgba(255,255,255,0)'); s.addColorStop(0.92, 'rgba(20,40,38,.05)'); s.addColorStop(1, 'rgba(20,40,38,.3)');
    g.fillStyle = s; g.fillRect(x, 0, board, h);
  }
}

/** the wall behind you, seen in the mirror: painted boards with the window's light already on them */
export function paintedWall() {
  const t = canvasTexture(1024, 1024, (g) => {
    paintBoards(g, 1024, 1024);
    // the window
    g.save();
    g.filter = 'blur(14px)'; g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255, 226, 168, 1)';
    g.transform(1, -0.2, -0.16, 1, 186, 144); // it comes from the wearer's left, so it falls away to the right
    for (let k = 0; k < 2; k++) for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) g.fillRect(i * 190 + 30, j * 230 - 20, 168, 208);
    g.restore();
  });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ map: t }));
  wall.position.set(0, 0.05, -1.0);
  return wall;
}

/** a paned window, for the sun to shine through */
export function windowGobo() {
  const t = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 512, 512);
    g.filter = 'blur(6px)'; g.fillStyle = '#fff';
    g.translate(256, 256); g.rotate(-0.32); g.translate(-256, -256);
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) g.fillRect(34 + x * 150, 24 + y * 155, 138, 143);
  });
  // it is a blur already: the plainest filtering will do, and it is looked up for every pixel on screen
  t.anisotropy = 1; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}
