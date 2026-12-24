import * as THREE from 'three';
import { oakFloor, paintedWall, windowGobo } from './tailor';

/** small screens get smaller shadow maps: they cannot show the difference, and it keeps them smooth */
export const smallScreen = () => Math.min(window.screen.width, window.screen.height) < 700;

/** "Sewn In": real cloth by one low morning window. Lights, floor and wall; the shirt is in tailor.ts. */
export function dressSewn(c: {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; world: THREE.Group; skin: THREE.MeshStandardMaterial;
  hemi: THREE.HemisphereLight; key: THREE.DirectionalLight; fill: THREE.DirectionalLight;
}) {
  c.renderer.toneMapping = THREE.CustomToneMapping;
  c.renderer.toneMappingExposure = 0.86;
  c.scene.background = new THREE.Color('#c9b28c');
  c.scene.fog = null;
  c.scene.environmentIntensity = 0.3;
  c.hemi.intensity = 0.72; c.hemi.color.set('#e9eefc'); c.hemi.groundColor.set('#b79a78');
  c.key.intensity = 0.5; c.key.color.set('#ffe9cc'); c.key.castShadow = false;
  c.fill.color.set('#bcd0ff'); c.fill.intensity = 0.5;
  c.skin.color.set('#dba17c'); c.skin.roughness = 0.75;

  // The sun belongs to the room, so it is inside `world`: in the mirror it changes sides like everything else.
  const sun = new THREE.SpotLight('#ffdcae', 9.6, 0, 0.36, 0.3, 0);
  sun.position.set(1.15, 1.0, 0.75);
  sun.target.position.set(0, -0.04, 0.08);
  sun.map = windowGobo();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(smallScreen() ? 2048 : 4096);
  sun.shadow.camera.near = 0.6; sun.shadow.camera.far = 3;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.0012; sun.shadow.radius = 3;
  c.world.add(sun, sun.target, oakFloor(), paintedWall());
}
