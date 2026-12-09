// 3D background behind the character (Hellscape by default; ?bg=none for the plain dark scene).
// More scenes can be added as entries and picked with ?bg=<id>.
// Each entry places a compressed scene behind the character and sets its own mood (fog, lights).
import * as THREE from 'three';

export const BACKGROUNDS = {
  none: null,
  hellscape: {
    file: 'bg/hellscape.glb',
    credit: '“Hellscape Diorama” by Casey Bauers (Sketchfab), CC BY-NC 4.0. Hellhound removed, rescaled and relit.',
    hide: /Doggo/i,          // remove the hellhound so the throne behind her stands empty
    // scaled up 4x and turned so the lava-lit archway + throne rise behind her; lava pool and
    // rock spikes in front, red cave dome all around
    position: [-1.0, -1.1, -4.0], rotationY: Math.PI, scale: 0.4,
    fog: { color: 0x1a0603, density: 0.03 },
    tint: 0.8,
    lights: [
      { color: 0xff6a1a, intensity: 8, distance: 10, position: [0, 0.5, 2.5] }, // lava glow from below/front
    ],
  },
};
export const DEFAULT_BG = 'hellscape'; // ?bg=none shows the plain dark scene

export async function loadBackground(scene, loader, id = new URLSearchParams(location.search).get('bg') || DEFAULT_BG) {
  const cfg = BACKGROUNDS[id];
  if (!cfg) return null;
  const gltf = await loader.loadAsync(cfg.file);
  const root = new THREE.Group();
  root.add(gltf.scene);
  root.position.set(...cfg.position); root.rotation.y = cfg.rotationY; root.scale.setScalar(cfg.scale);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (cfg.hide && cfg.hide.test(o.name)) { o.visible = false; return; }
    o.frustumCulled = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) { if (m.color) m.color.multiplyScalar(cfg.tint ?? 1); if (m.emissive && m.emissiveMap) m.emissiveIntensity = 1.2; }
  });
  scene.add(root);
  if (cfg.fog) { scene.fog = new THREE.FogExp2(cfg.fog.color, cfg.fog.density); scene.background = new THREE.Color(cfg.fog.color); }
  for (const l of cfg.lights || []) {
    const p = new THREE.PointLight(l.color, l.intensity, l.distance, 2); p.position.set(...l.position); scene.add(p);
  }
  return { id, root, cfg };
}
