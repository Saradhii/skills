// 3D scenery behind the character. Hellscape by default; `?bg=none` gives the plain dark scene.
// Add more entries here and pick them with `?bg=<id>`. Each entry places a compressed scene
// behind her and sets its own mood (fog, tint, lights).
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Vec3 } from './character/rig';

interface BackgroundConfig {
  file: string;
  /** Meshes whose names match are hidden. */
  hide?: RegExp;
  position: Vec3;
  rotationY: number;
  scale: number;
  fog?: { color: number; density: number };
  /** Multiplier for every material's base colour. */
  tint?: number;
  lights?: { color: number; intensity: number; distance: number; position: Vec3 }[];
}

export const BACKGROUNDS: Record<string, BackgroundConfig | null> = {
  none: null,
  // "Hellscape Diorama" by Casey Bauers, CC BY-NC 4.0 (see README).
  // Scaled up and turned so the lava-lit archway and throne rise behind her, with the lava pool
  // and rock spikes in front and the red cave dome all around.
  hellscape: {
    file: 'bg/hellscape.glb',
    hide: /Doggo/i, // remove the hellhound so the throne behind her stands empty
    position: [-1.0, -1.1, -4.0],
    rotationY: Math.PI,
    scale: 0.4,
    fog: { color: 0x1a0603, density: 0.03 },
    tint: 0.8,
    lights: [
      { color: 0xff6a1a, intensity: 8, distance: 10, position: [0, 0.5, 2.5] }, // lava glow from below/front
    ],
  },
};

export const DEFAULT_BACKGROUND = 'hellscape';

export async function loadBackground(
  scene: THREE.Scene,
  loader: GLTFLoader,
  id: string = new URLSearchParams(location.search).get('bg') ?? DEFAULT_BACKGROUND,
): Promise<THREE.Group | null> {
  const cfg = BACKGROUNDS[id];
  if (!cfg) return null;
  const gltf = await loader.loadAsync(cfg.file);
  const root = new THREE.Group();
  root.add(gltf.scene);
  root.position.set(...cfg.position);
  root.rotation.y = cfg.rotationY;
  root.scale.setScalar(cfg.scale);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (cfg.hide?.test(mesh.name)) { mesh.visible = false; return; }
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as THREE.MeshStandardMaterial[];
    for (const m of mats) {
      m.color?.multiplyScalar(cfg.tint ?? 1);
      if (m.emissive && m.emissiveMap) m.emissiveIntensity = 1.2;
    }
  });
  scene.add(root);
  if (cfg.fog) {
    scene.fog = new THREE.FogExp2(cfg.fog.color, cfg.fog.density);
    scene.background = new THREE.Color(cfg.fog.color);
  }
  for (const l of cfg.lights ?? []) {
    const p = new THREE.PointLight(l.color, l.intensity, l.distance, 2);
    p.position.set(...l.position);
    scene.add(p);
  }
  return root;
}
