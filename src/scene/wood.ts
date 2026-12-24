import * as THREE from 'three';

/**
 * Pear wood, oiled and rubbed to a satin finish. The grain is worked out through the solid block, not
 * wrapped on as a picture: wherever the form is carved, the year rings surface as they would in real
 * timber, so the figure follows the shape. Geometry must carry a `block` attribute: where in the block
 * each point was cut from, in metres, with the grain running up y.
 */
const WOOD_GLSL = /* glsl */ `
float whash(vec3 p) { p = fract(p * vec3(0.1031, 0.1130, 0.0997)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float wnoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(mix(mix(whash(i), whash(i + e.yxx), f.x), mix(whash(i + e.xyx), whash(i + e.yyx), f.x), f.y),
             mix(mix(whash(i + e.xxy), whash(i + e.yxy), f.x), mix(whash(i + e.xyy), whash(i + e.yyy), f.x), f.y), f.z);
}`;

function makeWood() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.45, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 block; varying vec3 vBlock;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlock = block;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBlock; float gLate = 0.0;\n${WOOD_GLSL}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        {
          vec3 p = vBlock + 60.0; // clear of zero, where the hash would show a seam
          vec3 q = vBlock;
          float slow = wnoise(p * vec3(14.0, 5.0, 14.0));
          // The block was turned so that the heart of the tree lies off to one side: the grain runs straight
          // and quiet down the face and the back of the head, and opens into long loops at the temples.
          vec2 r = q.xz - vec2(-0.30 + 0.07 * q.y, 0.02);
          float d = length(r);
          // good years and lean ones: the rings are never evenly spaced, nor equally dark
          float t = d / 0.0043 + 1.9 * wnoise(vec3(d * 62.0, 3.5, 8.5)) + 1.5 * slow + 0.3 * wnoise(p * vec3(48.0, 9.0, 48.0));
          float year = 0.06 + 0.62 * smoothstep(0.15, 0.85, wnoise(vec3(d * 95.0, 1.5, 2.5))) * (0.45 + 0.9 * wnoise(p * vec3(26.0, 4.0, 26.0)));
          float w = fwidth(t), f = fract(t);
          // each year: pale spring wood darkening slowly to a fine late line, then a sharp new start
          float late = smoothstep(0.15, 0.9, f) * (1.0 - smoothstep(1.0 - max(0.09, w), 1.0, f));
          late = mix(late, 0.36, smoothstep(0.35, 0.9, w)); // too fine to draw from here: settle to its average
          float px = max(length(dFdx(q)), length(dFdy(q)));
          float fibre = mix(wnoise(p * vec3(1100.0, 26.0, 1100.0)), 0.5, smoothstep(0.0005, 0.0012, px));
          vec3 c = mix(vec3(0.375, 0.18, 0.086), vec3(0.175, 0.071, 0.034), late * year);
          c *= 0.84 + 0.32 * wnoise(p * vec3(12.0, 3.0, 12.0) + 7.0);
          c *= 0.9 + 0.2 * fibre;
          diffuseColor.rgb *= c;
          gLate = late;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor -= 0.07 * gLate; // late wood is denser and takes more polish');
  };
  return m;
}

/** the wearer: head and neck */
export const woodMaterial = makeWood();
