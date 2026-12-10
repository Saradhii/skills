// Entry point: renderer, camera, lights, and the render loop that drives the character and books.
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { createGltfLoader } from './gltf';
import { Character } from './character/character';
import { ANIMATION_NAMES, type AnimationName } from './character/animations';
import { setupBooks } from './books';
import { loadBackground } from './background';
import { isPortrait } from './layout';
import { hideLoader, setupCredits, showLoaderTitle } from './ui';

showLoaderTitle();
setupCredits();

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070404);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

scene.add(new THREE.HemisphereLight(0x8a7a90, 0x200808, 0.6));
const addLight = (color: number, intensity: number, x: number, y: number, z: number) => {
  const l = new THREE.DirectionalLight(color, intensity);
  l.position.set(x, y, z);
  scene.add(l);
};
addLight(0xffe0d0, 2.2, 2.5, 5, 3.5);  // key
addLight(0xff3a1a, 3.0, -3, 2.5, -4);  // red rim
addLight(0xff5522, 1.5, 3, 1, -3);     // second rim

// ---------------------------------------------------------------- camera
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
const camTarget = new THREE.Vector3();

/** Keep her (and, on phones, the row of books below her) fully in view at any window size. */
function frame(): void {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let dist: number;
  if (isPortrait()) {
    camTarget.set(0, 1.05, 0);
    const fitH = 3.3 / 2 / tan, fitW = 0.8 / (tan * camera.aspect); // the books row spans about ±0.8
    dist = Math.max(fitH, fitW);
  } else {
    camTarget.set(0, 1.15, 0);
    const fitH = 2.9 / 2 / tan, fitW = fitH / Math.min(1, camera.aspect / 0.75);
    dist = Math.max(fitH, fitW);
  }
  camera.position.set(0, camTarget.y + 0.1, dist);
  camera.lookAt(camTarget);
}
frame();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(camTarget);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 1.5;
controls.maxDistance = 12;

let wasPortrait = isPortrait();
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  if (isPortrait() !== wasPortrait) { // rotated phone: reframe
    wasPortrait = isPortrait();
    frame();
    controls.target.copy(camTarget);
  }
});

// ---------------------------------------------------------------- load
const loader = createGltfLoader();
let character: Character | null = null;
let updateBooks: ((dt: number) => void) | null = null;
const loaderStart = performance.now();

const characterReady = Character.load(loader).then((c) => { character = c; scene.add(c.mesh); });
const booksReady = setupBooks({ scene, camera, controls, renderer, loader }).then((u) => { updateBooks = u; });
const backgroundReady = loadBackground(scene, loader);

void Promise.allSettled([characterReady, booksReady, backgroundReady]).then((results) => {
  for (const r of results) if (r.status === 'rejected') console.error(r.reason);
  // keep the loader up for at least ~0.9 s so it reads as a moment, then let the first frames render
  hideLoader(Math.max(0, 900 - (performance.now() - loaderStart)) + 250);
});

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  character?.update(dt);
  updateBooks?.(dt);
  controls.update();
  renderer.render(scene, camera);
});

// ---------------------------------------------------------------- console handle
// Try the other animations from the browser console, e.g. `zerathyne.play('wave')`.
declare global {
  interface Window {
    zerathyne: { animations: readonly AnimationName[]; play(name: AnimationName): void; scene: THREE.Scene; camera: THREE.PerspectiveCamera };
  }
}
window.zerathyne = {
  animations: ANIMATION_NAMES,
  play: (name) => character?.play(name),
  scene,
  camera,
};
