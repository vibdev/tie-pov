import * as THREE from 'three';
import type { DensePath } from '../tie/path';

/**
 * The move's path, sewn in thick marigold thread. Long stitches where the tie travels over the top,
 * short ones where it travels underneath, a stitched arrowhead where it ends up.
 *
 * It is drawn over the cloth, not in it: the thread stays visible through the knot (that is the point
 * of the short stitches) but not through the whole body. On screen it never gets thinner than a set
 * number of pixels, so it holds up on a phone and at arm's length.
 */

const VERT = /* glsl */ `
attribute vec3 iPos; attribute vec3 iDir;
attribute vec4 iInfo; // half length, order along the path 0..1, kind (0 over, 1 under, 2/3 arrowhead), pitch
uniform float uH, uSewn, uEdge, uFine;
varying vec3 vN; varying float vAlong; varying float vOrder; varying float vFront;
void main() {
  float kind = iInfo.z;
  float grow = clamp((uSewn * 1.12 - iInfo.y) / 0.12, 0.0, 1.0);
  float pop = grow * (1.0 + 0.5 * sin(3.14159 * grow)); // each stitch is pulled snug as it lands
  vec4 c = modelViewMatrix * vec4(iPos, 1.0);
  vec3 d = normalize(mat3(modelViewMatrix) * iDir);
  float m = -c.z * 2.0 / (projectionMatrix[1][1] * uH); // metres per css pixel, here
  float t = m * uFine; // the least a thread may be
  float r = kind < 0.5 ? max(0.00085, 2.8 * t) : kind < 1.5 ? max(0.0007, 2.15 * t) : max(0.00095, 3.1 * t);
  float h = iInfo.x;
  if (kind > 1.5) { // the arrowhead lies flat to the viewer, pointing the way the thread ran
    vec2 p = d.xy; float l = length(p);
    p = l > 0.12 ? p / l : vec2(0.0, 1.0);
    float a = kind < 2.5 ? 0.74 : -0.74;
    vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * -p;
    h = max(0.0036, 8.0 * t);
    d = vec3(q, 0.0);
    c.xyz += d * h;
  } else h = max(r * 0.3, min(h, iInfo.w * 0.5 - r * 1.55 / max(0.25, length(cross(d, normalize(c.xyz)))))); // thicker thread, but the gaps stay open
  r = r * pop + uEdge * max(0.0002, 1.2 * t) * grow;
  vec3 v = normalize(-c.xyz);
  vec3 x = cross(d, v);
  x = dot(x, x) > 1e-4 ? normalize(x) : vec3(1.0, 0.0, 0.0);
  vec3 z = cross(x, d);
  float mid = clamp(position.y, -1.0, 1.0);
  vec3 cap = vec3(position.x, position.y - mid, position.z);
  vec3 n = x * cap.x + d * cap.y + z * cap.z;
  vec3 p = c.xyz + d * (mid * h * grow) + n * r;
  if (uEdge > 0.0) p.y -= 1.1 * m; // the dark edge sits a touch low, like a shadow
  gl_Position = projectionMatrix * vec4(p, 1.0);
  vec4 near = projectionMatrix * vec4(p + v * min(0.185, -c.z * 0.75), 1.0);
  gl_Position.z = near.z / near.w * gl_Position.w;
  if (grow <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vFront = dot(n, v);
  vN = n; vAlong = mid * h / r + cap.y; vOrder = iInfo.y;
}`;

const FRAG = /* glsl */ `
uniform float uEdge, uHand, uInset;
vec3 undevelop(vec3 c) { // the second view is developed like a print after it is drawn: undo that for the thread, so its yellow stays its yellow
  vec3 x = c;
  for (int i = 0; i < 3; i++) x -= (mix(x, x * x * (3.0 - 2.0 * x), 0.4) - c) / (0.6 + 2.4 * x * (1.0 - x));
  c = x;
  return -log(1.0 - min(pow(clamp(c, 0.0, 1.0), vec3(2.2)), 0.985)) / 0.86;
}
varying vec3 vN; varying float vAlong; varying float vOrder; varying float vFront;
void main() {
  if (vFront < 0.0) discard; // culled here, not by winding: the mirror turns every triangle round
  if (uEdge > 0.0) { gl_FragColor = vec4(0.17, 0.05, 0.02, 0.82); }
  else {
    vec3 n = normalize(vN);
    float l = clamp(dot(n, normalize(vec3(-0.35, 0.75, 0.7))), 0.0, 1.0);
    float ply = 0.5 + 0.5 * sin(vAlong * 3.6 + n.x * 2.6); // two strands, twisted
    vec3 c = mix(vec3(0.94, 0.59, 0.08), vec3(1.0, 0.77, 0.19), smoothstep(0.0, 0.6, l));
    c = mix(c, c * vec3(0.9, 0.76, 0.6), 0.5 * smoothstep(0.55, 1.0, ply));
    c = mix(c, vec3(1.0, 0.93, 0.62), 0.55 * pow(l, 6.0));
    float at = 1.0 - smoothstep(0.0, 0.075, abs(vOrder - uHand)); // where the tie is right now
    c = mix(c, vec3(1.0, 0.97, 0.82), 0.65 * at);
    gl_FragColor = vec4(uInset > 0.5 ? undevelop(c) : c, 1.0);
  }
}`;

/** metres from one stitch to the next, unless that is too tight to read on this screen */
const LONG = 0.0102, SHORT = 0.0054;

export class Thread {
  group = new THREE.Group();
  /** css pixel height of the picture being drawn: call before each draw */
  private uH = { value: 900 };
  private uSewn = { value: 1 };
  private uHand = { value: -1 };
  private uFine = { value: 1 };
  private geo = new THREE.InstancedBufferGeometry();

  /** @param inset drawn into the small second view rather than straight to the screen */
  constructor(inset = false) {
    const cap = new THREE.CapsuleGeometry(1, 2, 4, 10, 1);
    this.geo.index = cap.index;
    this.geo.setAttribute('position', cap.getAttribute('position'));
    this.geo.instanceCount = 0;
    const mat = (edge: number) => new THREE.ShaderMaterial({
      uniforms: { uH: this.uH, uSewn: this.uSewn, uHand: this.uHand, uFine: this.uFine, uInset: { value: inset ? 1 : 0 }, uEdge: { value: edge } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
    });
    for (const [edge, order] of [[1, 10], [0, 11]]) {
      const m = new THREE.Mesh(this.geo, mat(edge));
      m.frustumCulled = false;
      m.renderOrder = order;
      this.group.add(m);
    }
  }

  set viewHeight(h: number) { this.uH.value = h; }
  /** 1 at full size; less makes a finer thread, for a small picture */
  set fineness(f: number) { this.uFine.value = f; }
  /** how much of the thread is in the cloth, 0..1 */
  set sewn(t: number) { this.uSewn.value = t; }
  get sewn() { return this.uSewn.value; }
  /** how far along the path the tie is, 0..1; -1 when it is at rest */
  set hand(t: number) { this.uHand.value = t; }

  /**
   * @param from,to the stretch of the path to sew
   * @param width   width of the tie at an arc length of the path
   * @param px      metres per css pixel, about where the path is
   * @param eye     where it is seen from
   */
  sew(path: DensePath, from: number, to: number, width: (s: number) => number, px: number, eye: THREE.Vector3) {
    const n = Math.max(8, Math.ceil((to - from) / 0.0015));
    const P = Array.from({ length: n + 1 }, () => new THREE.Vector3()), S = new THREE.Vector3();
    for (let i = 0; i <= n; i++) path.sample(from + ((to - from) * i) / n, P[i], S);
    // which stretches run underneath: some earlier part of the tie lies further out from the body
    const step = 0.004, over: { p: THREE.Vector3; w: number }[] = [];
    for (let s = 0; s < from - 0.006; s += step) {
      const p = new THREE.Vector3();
      const g = path.sample(s, p, S);
      over.push({ p, w: (width(s) * g) / 2 });
    }
    const out = new THREE.Vector3(), d = new THREE.Vector3();
    let under = P.map((p) => {
      out.set(p.x, 0, p.z).normalize();
      return over.some((o) => {
        d.subVectors(o.p, p);
        const depth = d.dot(out);
        return depth > 0.0012 && depth < 0.05 && d.addScaledVector(out, -depth).length() < Math.max(0.006, o.w * 0.95);
      });
    });
    // no stray stitches: a stretch shorter than 8 mm takes after its neighbours
    const ds = (to - from) / n;
    for (let pass = 0; pass < 2; pass++) {
      const next = under.slice();
      for (let i = 0; i <= n;) {
        let j = i;
        while (j < n && under[j + 1] === under[i]) j++;
        if ((j - i + 1) * ds < 0.008 && (i > 0 || j < n)) next.fill(!under[i], i, j + 1);
        i = j + 1;
      }
      under = next;
    }

    const pos: number[] = [], dir: number[] = [], info: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const at = (s: number, v: THREE.Vector3) => { const f = Math.min(n, Math.max(0, s / ds)), i = Math.min(n - 1, Math.floor(f)); return v.lerpVectors(P[i], P[i + 1], f - i); };
    const total = to - from;
    const long = Math.max(LONG, 24 * px), short = Math.max(SHORT, 16 * px);
    for (let i = 0; i <= n;) {
      let j = i;
      while (j < n && under[j + 1] === under[i]) j++;
      const s0 = i * ds, s1 = Math.min(total, (j + 1) * ds);
      const hidden = under[i];
      // Even stitches as you see them: where the path runs away from the eye they are sewn longer.
      const seen = [0];
      for (let q = i; q < Math.min(j + 1, n); q++) {
        a.subVectors(P[q + 1], P[q]); c.subVectors(P[q], eye).normalize();
        const l = a.length();
        seen.push(seen[seen.length - 1] + l * Math.max(0.28, Math.sqrt(Math.max(0, 1 - (a.dot(c) / (l || 1)) ** 2))));
      }
      const look = seen[seen.length - 1];
      const arc = (v: number) => { let q = 0; while (q < seen.length - 2 && seen[q + 1] < v) q++; return s0 + (q + (v - seen[q]) / (seen[q + 1] - seen[q] || 1)) * ds; };
      const k = Math.max(1, Math.round(look / (hidden ? short : long)));
      for (let q = 0; q < k; q++) {
        const sa = arc((q * look) / k), sb = arc(((q + 1) * look) / k);
        const pitch = Math.max(0.001, Math.min(s1, sb) - sa), half = hidden ? pitch * 0.12 : pitch * 0.3;
        const s = sa + pitch / 2;
        at(s, c); at(s - pitch * 0.3, a); at(s + pitch * 0.3, b);
        b.sub(a).normalize();
        pos.push(c.x, c.y, c.z); dir.push(b.x, b.y, b.z); info.push(half, s / total, hidden ? 1 : 0, pitch);
      }
      i = j + 1;
    }
    at(total, c); at(total - 0.008, a);
    b.subVectors(c, a).normalize();
    c.addScaledVector(b, 0.0035);
    for (const kind of [2, 3]) { pos.push(c.x, c.y, c.z); dir.push(b.x, b.y, b.z); info.push(0, 1, kind, 1); }

    this.geo.dispose(); // the stitch count changes with every path
    this.geo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
    this.geo.setAttribute('iDir', new THREE.InstancedBufferAttribute(new Float32Array(dir), 3));
    this.geo.setAttribute('iInfo', new THREE.InstancedBufferAttribute(new Float32Array(info), 4));
    this.geo.instanceCount = info.length / 4;
  }
}

/** a ring of running stitch: hold the tie here */
export function stitchedRing() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.lineCap = 'round';
  const ring = (w: number, color: string, dy = 0) => {
    g.strokeStyle = color; g.lineWidth = w;
    const N = 8;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      g.beginPath(); g.arc(S / 2, S / 2 + dy, 46, a, a + (Math.PI * 2 / N) * 0.52); g.stroke();
    }
  };
  ring(22, 'rgba(44, 12, 4, 0.8)', 2);
  ring(13, '#ffffff');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
