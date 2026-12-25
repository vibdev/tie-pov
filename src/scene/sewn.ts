import * as THREE from 'three';
import { buildRoom } from './room';
import { oakFloor, windowGobo } from './tailor';

/** "Sewn In": real cloth by one low morning window. Lights, floor and room; the shirt is in tailor.ts. */
export function dressSewn(c: {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; world: THREE.Group; wood: THREE.MeshStandardMaterial;
  hemi: THREE.HemisphereLight; key: THREE.DirectionalLight; fill: THREE.DirectionalLight;
}) {
  c.renderer.toneMapping = THREE.CustomToneMapping;
  c.renderer.toneMappingExposure = 0.86;
  c.scene.background = new THREE.Color('#c9b28c');
  c.scene.fog = null;
  // Reflections only where there is something to reflect: silk, brass, leather, buttons, polished wood.
  const room = c.scene.environment;
  c.scene.environment = null;
  c.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.isMeshStandardMaterial) { m.envMap = room; m.envMapIntensity = 0.2; }
  });
  c.hemi.intensity = 2.0; c.hemi.color.set('#e9eefc'); c.hemi.groundColor.set('#cdb698');
  c.key.intensity = 0.5; c.key.color.set('#ffe9cc'); c.key.castShadow = false;
  c.fill.color.set('#bcd0ff'); c.fill.intensity = 0.5;

  // The sun belongs to the room, so it is inside `world`: in the mirror it changes sides like everything else.
  const sun = new THREE.SpotLight('#ffdcae', 9.6, 0, 0.36, 0.3, 0);
  sun.position.set(1.15, 1.0, 0.75);
  sun.target.position.set(0, -0.04, 0.08);
  sun.map = windowGobo();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(2048);
  sun.shadow.camera.near = 0.6; sun.shadow.camera.far = 3;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.0012; sun.shadow.radius = 2;
  const walls = buildRoom(sun);
  walls.name = 'wall'; // only the mirror and orbit views see it
  c.world.add(sun, sun.target, oakFloor(), walls);
}
