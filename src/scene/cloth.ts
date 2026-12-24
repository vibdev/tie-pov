import * as THREE from 'three';

/**
 * Cloth, close up. The weave is computed in the shader instead of being a texture, so it can do what a
 * texture can't: step up in scale as it gets smaller on screen, and fade out before it is too fine to
 * draw. That is what keeps it from shimmering on small screens.
 */

/** tilt a normal by the slope of a height (metres), given the height's screen derivatives */
export const CLOTH_GLSL = /* glsl */ `
vec3 clothTilt(vec3 p, vec3 n, vec2 dH, float fd) {
  vec3 sx = dFdx(p), sy = dFdy(p);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * fd;
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}`;

/**
 * Morning light, developed like a print: soft shoulder, a little contrast. It takes the place of
 * three's (empty) custom curve, so every draw (main view, mirror inset, thumbnails) shares it.
 */
export function installToneCurve() {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      color = pow( 1.0 - exp( - max( color, 0.0 ) * toneMappingExposure ), vec3( 1.0 / 2.2 ) );
      color = mix( color, color * color * ( 3.0 - 2.0 * color ), 0.4 );
      return pow( color, vec3( 2.2 ) );
    }`,
  );
}

const WEAVE_GLSL = /* glsl */ `
// Heights come with their exact slope (xy), so each needs working out only once per pixel.
vec3 weaveH(vec2 q) { // basket weave: pairs of threads passing over and under each other
  vec2 c = floor(q), f = fract(q);
  bool turn = mod(c.x + c.y, 2.0) > 0.5;
  if (turn) f = f.yx;
  float s = sin(6.28318 * f.x);
  float a = 0.45 + 0.55 * abs(s), b = 0.35 + 0.65 * sin(3.14159 * f.y);
  vec2 g = vec2(3.4558 * cos(6.28318 * f.x) * sign(s) * b, 2.042 * cos(3.14159 * f.y) * a);
  return vec3(turn ? g.yx : g, a * b);
}
vec2 creaseG(vec2 q) { // the slope of a few long, wandering creases
  vec2 k1 = vec2(46.0, 11.0), k2 = vec2(-17.0, 21.0), k3 = vec2(83.0, -29.0);
  float p2 = dot(q, k2);
  return cos(dot(q, k1) + 1.6 * sin(p2)) * (k1 + 1.6 * cos(p2) * k2) + 0.4 * cos(dot(q, k3) + 2.1 * cos(p2 * 1.7)) * k3;
}`;

/** woven cotton. Geometry must carry a \`cloth\` attribute: position on the cloth, in metres. */
export function weaveMaterial(color: string, opts: { cell?: number; crease?: number; roughness?: number } = {}) {
  const { cell = 0.0013, crease = 0.0008, roughness = 0.88 } = opts;
  const m = new THREE.MeshStandardMaterial({ color, roughness, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 cloth; varying vec2 vCloth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vCloth;\n${CLOTH_GLSL}\n${WEAVE_GLSL}`)
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
        {
          vec2 dx = dFdx(vCloth), dy = dFdy(vCloth);
          float px = max(length(dx), length(dy));
          const float cell = ${cell.toFixed(5)};
          // a thread pair is never drawn smaller than about seven pixels: past that the next size up takes over
          float lv = clamp(log2(max(px * 5.5 / cell, 1.0)), 0.0, 1.0);
          float show = 1.0 - smoothstep(0.7, 2.0, log2(max(px * 5.5 / cell, 1.0)));
          vec2 dH = vec2(0.0); float hh = 0.0;
          if (show > 0.01) {
            float a = floor(lv), k = smoothstep(0.25, 0.75, lv - a);
            for (int i = 0; i < 2; i++) {
              float w = i == 0 ? 1.0 - k : k;
              if (w < 0.01) continue;
              vec3 h = weaveH(vCloth / (cell * exp2(a + float(i))));
              dH += w * 0.15 * vec2(dot(h.xy, dx), dot(h.xy, dy));
              hh += w * h.z;
            }
          }
          dH *= show;
          vec2 g = ${crease.toFixed(5)} * creaseG(vCloth);
          dH += vec2(dot(g, dx), dot(g, dy));
          normal = clothTilt(-vViewPosition, normal, dH, faceDirection);
          diffuseColor.rgb *= mix(0.94, 0.84 + 0.2 * hh, show);
        }`,
      );
  };
  return m;
}

/** Real stitches: thousands of tiny threads drawn in one call. */
export class Seams {
  private at: THREE.Matrix4[] = [];
  private tint: THREE.Color[] = [];

  /** sew along a line; \`normal\` points out of the cloth */
  run(points: { p: THREE.Vector3; n: THREE.Vector3 }[], color: string, pitch = 0.0036, len = 0.0023, r = 0.00036) {
    const col = new THREE.Color(color);
    const cum = [0];
    for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + points[i].p.distanceTo(points[i - 1].p));
    const total = cum[cum.length - 1];
    const n = Math.floor(total / pitch);
    const P = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), X = new THREE.Vector3();
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) * total) / n;
      while (k < cum.length - 2 && cum[k + 1] < s) k++;
      const f = (s - cum[k]) / (cum[k + 1] - cum[k] || 1);
      P.lerpVectors(points[k].p, points[k + 1].p, f);
      N.lerpVectors(points[k].n, points[k + 1].n, f).normalize();
      D.subVectors(points[k + 1].p, points[k].p).normalize();
      X.crossVectors(D, N).normalize();
      N.crossVectors(X, D);
      P.addScaledVector(N, r * 0.35);
      const m = new THREE.Matrix4().makeBasis(X.clone().multiplyScalar(r), D.clone().multiplyScalar(len / 2), N.clone().multiplyScalar(r));
      m.setPosition(P);
      this.at.push(m);
      this.tint.push(col);
    }
  }

  build() {
    // a rounded little thread: a squashed sphere, radius 1
    const g = new THREE.SphereGeometry(1, 6, 5);
    const mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 }), this.at.length);
    this.at.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, this.tint[i]); });
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }
}

export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
