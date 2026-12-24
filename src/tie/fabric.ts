import * as THREE from 'three';
import { CLOTH_GLSL } from '../scene/cloth';

export interface Fabric {
  id: string;
  name: string;
  swatch: string;
  /** `weave` draws the plain looks' printed twill; the sewn look has real ribs instead (see below) */
  draw: (g: CanvasRenderingContext2D, S: number, weave: typeof twill) => void;
  sheen: string;
  /** colour of the wide end's half of the tie (multiplies the texture) */
  wide?: string;
  /** colour of the narrow end's half; the change-over is hidden at the back of the neck */
  narrow?: string;
  /** a pair of woven stripes along the narrow half, so the two ends differ by more than colour */
  pinstripe?: string;
}

function twill(g: CanvasRenderingContext2D, S: number, alpha = 0.07) {
  // fine twill texture
  g.globalAlpha = alpha;
  for (let i = -S; i < S * 2; i += 3) {
    g.strokeStyle = i % 6 === 0 ? '#ffffff' : '#000000';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i - S * 0.35, S);
    g.stroke();
  }
  g.globalAlpha = 1;
}

function diagStripes(g: CanvasRenderingContext2D, S: number, stripes: [string, number, number][]) {
  // stripes at 45°, period S/2 so the tile is seamless
  const period = S / 2;
  for (const [color, offset, w] of stripes) {
    g.fillStyle = color;
    for (let k = -4; k <= 4; k++) {
      const c = k * period + offset * period;
      g.beginPath();
      g.moveTo(c, 0);
      g.lineTo(c + w * period, 0);
      g.lineTo(c + w * period + S, S);
      g.lineTo(c + S, S);
      g.closePath();
      g.fill();
    }
  }
}

/** fabrics in one colour: the narrow half is the same cloth, two shades deeper */
const NARROW = '#8b8fa6';

/**
 * Every fabric is a teaching aid, not a wardrobe: each one makes something about the knot visible.
 * All of them have a pale lining with a seam down the middle, so you can always tell when the
 * tie is showing its back.
 */
export const FABRICS: Fabric[] = [
  {
    id: 'two-tone',
    name: 'Two-tone: wide end plain red, narrow end striped blue',
    swatch: 'linear-gradient(90deg,#2f5597 0 9%,#f6ecd6 9% 14%,#2f5597 14% 28%,#f6ecd6 28% 33%,#2f5597 33% 42%,#d8412c 42%)',
    sheen: '#ffd9cf',
    wide: '#ea3f29',
    narrow: '#2c5cb8',
    pinstripe: '#f3e6c8',
    draw: (g, S, weave) => {
      g.fillStyle = '#f4f4f4';
      g.fillRect(0, 0, S, S);
      weave(g, S, 0.09);
    },
  },
  {
    id: 'stripe',
    name: 'Stripes: show which way the fabric runs and twists',
    swatch: 'linear-gradient(135deg,#27407c 0 40%,#c9423c 40% 55%,#27407c 55% 75%,#e3c56a 75% 80%,#27407c 80%)',
    sheen: '#8090c0',
    narrow: NARROW,
    draw: (g, S, weave) => {
      g.fillStyle = '#27407c';
      g.fillRect(0, 0, S, S);
      diagStripes(g, S, [
        ['#c9423c', 0.05, 0.18],
        ['#e3c56a', 0.32, 0.05],
      ]);
      weave(g, S);
    },
  },
  {
    id: 'arrows',
    name: 'Arrows: point toward the wide tip',
    swatch: 'linear-gradient(135deg,#2f6b52 0 42%,#f3e3bd 42% 58%,#2f6b52 58%)',
    sheen: '#cfe8d8',
    narrow: NARROW,
    draw: (g, S, weave) => {
      g.fillStyle = '#2f6b52';
      g.fillRect(0, 0, S, S);
      weave(g, S, 0.05);
      g.strokeStyle = '#f3e3bd';
      g.lineWidth = S * 0.045;
      g.lineJoin = 'miter';
      // canvas-up is toward the wide tip
      for (const [cx, cy] of [[0.25, 0.3], [0.75, 0.8], [0.75, -0.2], [0.25, 1.3]]) {
        g.beginPath();
        g.moveTo((cx - 0.13) * S, (cy + 0.07) * S);
        g.lineTo(cx * S, (cy - 0.07) * S);
        g.lineTo((cx + 0.13) * S, (cy + 0.07) * S);
        g.stroke();
      }
    },
  },
  {
    id: 'plain',
    name: 'Plain: folds and layers read most clearly',
    swatch: '#86aede',
    sheen: '#ffffff',
    narrow: NARROW,
    draw: (g, S, weave) => {
      g.fillStyle = '#86aede';
      g.fillRect(0, 0, S, S);
      weave(g, S, 0.06);
    },
  },
];

const cache = new Map<string, THREE.CanvasTexture>();

export function fabricTexture(f: Fabric, anisotropy: number, printed: boolean) {
  const id = f.id + printed;
  let t = cache.get(id);
  if (t) return t;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  f.draw(g, S, printed ? twill : () => {});
  t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = printed || id !== 'two-tonefalse' ? anisotropy : 1; // that one is plain white: nothing to sharpen
  cache.set(id, t);
  return t;
}

/** metres of tie per texture repeat (the ribbon's uv is in these units) */
export const TEX_SCALE = 0.06;
/** shared by every fabric material: where along the tie (m from the narrow tip) the back of the neck is */
export const tieUniforms = {
  uSplit: { value: 0.7 },
  /** a stretch of the tie gone sheer, to show what is under it: from, to (m from the narrow tip), how much */
  uSheer: { value: new THREE.Vector3(0, 0, 0) },
  /** the narrow end up to here (m from its tip) is tucked away out of sight */
  uTuck: { value: 0 },
};
const SHEER_GLSL = 'float sheerAt(float s) { return uSheer.z * smoothstep(uSheer.x, uSheer.x + 0.02, s) * (1.0 - smoothstep(uSheer.y - 0.015, uSheer.y, s)); }';

/** sheer cloth lets most of the light through, so it casts only a thin shadow */
export const tieShadowMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
tieShadowMaterial.onBeforeCompile = (sh) => {
  sh.uniforms.uSheer = tieUniforms.uSheer;
  sh.uniforms.uTuck = tieUniforms.uTuck;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vS;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvS = uv.y * ${(0.06).toFixed(3)};`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 uSheer; uniform float uTuck; varying float vS;\n${SHEER_GLSL}`)
    .replace('#include <map_fragment>', '#include <map_fragment>\nif (vS < uTuck) discard;\nif (fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < 0.85 * sheerAt(vS)) discard;');
};

/** @param ribbed woven ribs you can follow by eye, and a lining framed in the tie's own colour */
export function fabricMaterial(f: Fabric, anisotropy: number, ribbed = true) {
  const m = new THREE.MeshPhysicalMaterial({
    map: fabricTexture(f, anisotropy, !ribbed),
    roughness: ribbed ? 0.46 : 0.6,
    metalness: 0,
    sheen: ribbed ? 0.22 : 0.6,
    sheenRoughness: 0.4,
    sheenColor: new THREE.Color(f.sheen),
    side: THREE.DoubleSide,
    vertexColors: true, // contact shading from the ribbon (see below)
    // the ribbon is one strip, drawn from the narrow tip to the wide one, so a sheer end lies over what is already drawn
    transparent: ribbed,
    forceSinglePass: true,
  });
  const uniforms = {
    ...tieUniforms,
    uWide: { value: new THREE.Color(f.wide ?? '#ffffff') },
    uNarrow: { value: new THREE.Color(f.narrow ?? f.wide ?? '#ffffff') },
    uPin: { value: new THREE.Color(f.pinstripe ?? '#000000') },
    uBack: { value: new THREE.Color(ribbed ? '#f0d9a8' : '#efe6d3') },
  };
  if (ribbed) m.defines = { ...m.defines, RIBBED: '', ...(f.pinstripe ? { PINSTRIPE: '' } : {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float face; attribute float rim; varying float vFace; varying float vRim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = face; vRim = rim;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uSplit; uniform vec3 uWide; uniform vec3 uNarrow; uniform vec3 uBack; uniform vec3 uPin; uniform vec3 uSheer; uniform float uTuck; varying float vFace; varying float vRim;\n${CLOTH_GLSL}\n${SHEER_GLSL}\nbool gLining = false;`)
      // the two ends in their own colours, and the lining (with its seam) on the back face
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          vec2 m = vMapUv * ${TEX_SCALE.toFixed(3)};
          if (m.y < uTuck) discard;
          diffuseColor.rgb *= mix(uNarrow, uWide, smoothstep(uSplit - 0.03, uSplit + 0.03, m.y));
          #ifdef PINSTRIPE
          {
            float px = fwidth(m.x) + 1e-6, half_ = max(0.0011, 0.9 * px); // never thinner than it can be drawn
            float on = 1.0 - smoothstep(half_ - 0.5 * px, half_ + 0.5 * px, abs(abs(m.x) - vRim * 0.42));
            diffuseColor.rgb = mix(diffuseColor.rgb, uPin, 0.92 * on * smoothstep(3.0 * px, 5.0 * px, vRim) * (1.0 - step(uSplit, m.y)));
          }
          #endif
          if (abs(vFace) > 0.5 && gl_FrontFacing == (vFace > 0.0)) {
            #ifdef RIBBED
              // the lining: pale satin, framed by the tie's own cloth turned over the edge, a red seam up the middle
              float px = fwidth(m.x) + 1e-6;
              float turn = min(0.0032, vRim * 0.26);
              float in0 = smoothstep(-px, px, vRim - turn - abs(m.x));
              float seam = 1.0 - smoothstep(0.0005, 0.0005 + 1.5 * px, abs(m.x));
              float w = fwidth(m.y / 0.0062);
              float dash = mix(smoothstep(0.3, 0.42, abs(fract(m.y / 0.0062) - 0.5) + 0.12), 0.6, smoothstep(0.3, 0.8, w));
              vec3 back = mix(uBack, vec3(0.5, 0.08, 0.04), 0.8 * seam * dash);
              back *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.0012 + px, vRim - turn - abs(m.x)));
              diffuseColor.rgb = mix(diffuseColor.rgb, back, in0);
              gLining = in0 > 0.5;
            #else
              float seam = smoothstep(0.0007, 0.0015, abs(m.x));
              float stitch = step(0.5, fract(m.y / 0.006));
              diffuseColor.rgb = uBack * mix(0.62 + 0.2 * stitch, 1.0, seam);
            #endif
          }
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef RIBBED
        {
          // Silk ribs, on the slant. They bend with the fabric, so they show which way it runs. Computed,
          // not painted: they fade before they get too fine for the screen, and never shimmer.
          const float PITCH = 0.0021;
          vec2 m = vMapUv * ${TEX_SCALE.toFixed(3)};
          float s = dot(m, vec2(0.42, 0.9)) / PITCH;
          vec2 d = vec2(dot(dFdx(m), vec2(0.42, 0.9)), dot(dFdy(m), vec2(0.42, 0.9))) / PITCH;
          float f = length(d); // ribs per pixel
          vec2 dH = vec2(0.0); float shade = 0.0, all = 0.0;
          for (int i = 0; i < 2; i++) { // as the fine ribs fade, ribs twice the size take over, fainter; then plain silk
            float k = i == 0 ? 1.0 : 0.5;
            float show = 1.0 - smoothstep(0.13, 0.28, f * k);
            if (i == 1) show *= 0.7 * smoothstep(0.13, 0.28, f);
            float a = 6.28318 * s * k;
            dH -= sin(a) * d * PITCH * 0.39 * show;
            shade += show * (0.74 + 0.3 * sqrt(0.5 + 0.5 * cos(a)));
            all += show;
          }
          if (!gLining) {
            normal = clothTilt(-vViewPosition, normal, dH, faceDirection);
            diffuseColor.rgb *= mix(0.88, shade / max(all, 1e-4), min(all, 1.0));
          }
          diffuseColor.rgb *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.0009, vRim - abs(m.x))); // the edge has thickness
        }
        #endif`,
      )
      // Apply the ribbon's contact shade to *all* light (diffuse, sheen, reflections), not just the
      // diffuse colour; otherwise the sheen washes out the layering cue.
      .replace('#include <color_fragment>', '')
      .replace('#include <opaque_fragment>', `outgoingLight *= vColor.rgb;
        #ifdef RIBBED
        { // sheer: the cloth thins to organza, its sewn edge stays
          float sheer = sheerAt(vMapUv.y * ${TEX_SCALE.toFixed(3)});
          float hem = 1.0 - smoothstep(0.0016, 0.0032, vRim - abs(vMapUv.x * ${TEX_SCALE.toFixed(3)}));
          diffuseColor.a = mix(1.0, mix(0.17, 0.8, hem), sheer);
        }
        #endif
        #include <opaque_fragment>`);
  };
  return m;
}
