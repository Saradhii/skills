// The floating spellbooks around the character, one per skill. Closed by default; click one to
// open it, fly the camera in and show its parchment page. Click it again, click empty space or
// press Esc to close it and fly back.
//
// The source model is an OPEN book (pages fanned around a vertical spine). A vertex shader folds
// it closed by scaling each vertex's angle around the spine: uFold = 1 is the original open book,
// uFold ≈ 0.13 squeezes the fan into a closed book. Animating uFold opens it smoothly.
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createScroll, type PageSide } from './scroll';
import { isPortrait, pageWidthFraction } from './layout';

const BOOK_URL = 'book/book.glb';
const SPINE = new THREE.Vector2(0, -0.09); // spine axis (x, z) in baked book space
const CLOSED = 0.13;
const SCALE = 1.5;
const OPEN_TIME = 1.2, CAM_TIME = 1.3;    // seconds
const BOOK_W = 0.49;                       // open book width in world units
const READ_Y = 1.3, READ_Z = 0.5;          // where an opened book is read (wide screens)

/** Wide screens: two books on each side (upper pair further out and back, lower pair forward). */
const SLOTS_WIDE: [number, number, number][] = [
  [-1.05, 1.55, 0.0], [-0.9, 0.85, 0.25],
  [1.05, 1.55, 0.0], [0.9, 0.85, 0.25],
];
/** Phones held upright: a row of four smaller books below her feet, in front of the rock spikes. */
const SLOTS_TALL: [number, number, number][] = [
  [-0.5, 0.32, 1.4], [-0.17, 0.26, 1.5],
  [0.17, 0.26, 1.5], [0.5, 0.32, 1.4],
];

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

type FoldMaterial = THREE.MeshStandardMaterial & { userData: { uFold: THREE.IUniform<number> } };

function foldMaterial(src: THREE.Material): FoldMaterial {
  const m = src.clone() as FoldMaterial;
  m.side = THREE.DoubleSide;
  const uFold = { value: CLOSED };
  m.userData.uFold = uFold;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFold = uFold;
    sh.uniforms.uSpine = { value: SPINE };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uFold; uniform vec2 uSpine;
        float foldDelta(vec3 p) { vec2 d = vec2(p.x - uSpine.x, p.z - uSpine.y); float phi = atan(d.x, d.y); return phi * uFold - phi; }
        vec3 rotY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float fdA = foldDelta(position);
        objectNormal = rotY(objectNormal, fdA);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 q = transformed - vec3(uSpine.x, 0.0, uSpine.y); transformed = rotY(q, fdA) + vec3(uSpine.x, 0.0, uSpine.y); }`);
  };
  return m;
}

interface Book {
  group: THREE.Group;          // float position + yaw
  hit: THREE.Mesh;             // invisible picking box
  mat: FoldMaterial;
  glow: THREE.PointLight;
  home: THREE.Vector3;
  readPos: THREE.Vector3;
  /** Side in the wide layout; decides which side the page appears on. */
  side: PageSide;
  phase: number;
  base: number;                // resting size (smaller on phones)
  away: number;                // 1 = shrunk out of the way while another book is open
  open: number;                // 0 closed … 1 open (animated)
  target: number;
  hover: number;
  closedYaw: number;           // cover toward the viewer
  openYaw: number;             // pages toward the viewer
}

export interface BooksContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  renderer: THREE.WebGLRenderer;
  loader: GLTFLoader;
}

/** Loads the books and their pages; resolves to a per-frame update function. */
export async function setupBooks({ scene, camera, controls, renderer, loader }: BooksContext): Promise<(dt: number) => void> {
  const [page, gltf] = await Promise.all([createScroll(), loader.loadAsync(BOOK_URL)]);
  gltf.scene.updateMatrixWorld(true);
  let src: THREE.Mesh | undefined;
  gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
  if (!src) throw new Error(`${BOOK_URL} contains no mesh`);
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld); // bake Sketchfab's root transform
  const srcMat = src.material as THREE.Material;
  const hitGeo = new THREE.BoxGeometry(0.09, 0.24, 0.2).translate(0, 0, -0.01).scale(SCALE, SCALE, SCALE);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  let tall = isPortrait();
  const books: Book[] = SLOTS_WIDE.map((wide, i) => {
    const side: PageSide = wide[0] < 0 ? -1 : 1;
    const group = new THREE.Group();
    const mat = foldMaterial(srcMat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(SCALE);
    group.add(mesh);
    const hit = new THREE.Mesh(hitGeo, hitMat); // roughly the closed book: cheap, stable picking
    group.add(hit);
    const home = new THREE.Vector3(...(tall ? SLOTS_TALL : SLOTS_WIDE)[i]!);
    group.position.copy(home);
    scene.add(group);
    const glow = new THREE.PointLight(0xffb060, 0, 1.2, 2);
    glow.position.set(0, 0, 0.25);
    group.add(glow);
    return {
      group, hit, mat, glow, home, side, phase: i * 1.7,
      readPos: new THREE.Vector3(),
      base: tall ? 0.7 : 1,
      away: 0, open: 0, target: 0, hover: 0,
      closedYaw: -Math.PI / 2 + side * (0.15 + 0.12 * (i % 2)),
      openYaw: 0,
    };
  });

  let current: Book | null = null; // the open book
  let saved: { pos: THREE.Vector3; tgt: THREE.Vector3 } | null = null; // camera pose to return to

  // switch slots when the screen changes between wide and tall (phone rotation)
  addEventListener('resize', () => {
    if (isPortrait() === tall || current) return;
    tall = isPortrait();
    books.forEach((b, i) => { b.home.set(...(tall ? SLOTS_TALL : SLOTS_WIDE)[i]!); b.base = tall ? 0.7 : 1; });
  });

  // ---- camera tween
  const cam = { active: false, t: 0, fromPos: new THREE.Vector3(), fromTgt: new THREE.Vector3(), toPos: new THREE.Vector3(), toTgt: new THREE.Vector3() };
  function flyTo(pos: THREE.Vector3, tgt: THREE.Vector3): void {
    cam.fromPos.copy(camera.position);
    cam.fromTgt.copy(controls.target);
    cam.toPos.copy(pos);
    cam.toTgt.copy(tgt);
    cam.t = 0;
    cam.active = true;
    controls.enabled = false;
  }

  /**
   * Where the opened book and camera go. Wide screens, as screen fractions from the left: page
   * on the book's side (scroll.ts), the open book next to it, part of Zerathyne beyond. Camera
   * distance is solved from the window aspect. Books on her right mirror this layout.
   */
  function readingPose(b: Book): { pos: THREE.Vector3; tgt: THREE.Vector3 } {
    const a = camera.aspect, t2 = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (isPortrait()) {
      // open book near the top of the screen, page as a sheet over the lower ~60%
      const fb = Math.min(0.62, 0.25 / (0.64 * a)); // book width on screen, so it stays ≤ ~25% of the height
      const D = BOOK_W / (fb * t2 * a);
      b.readPos.set(0, READ_Y, 0.7);
      const tgt = new THREE.Vector3(0, READ_Y - (0.5 - 0.2) * t2 * D, 0.7); // book centred 20% from the top
      return { tgt, pos: tgt.clone().add(new THREE.Vector3(0, 0, D)) };
    }
    const pageRight = 0.05 + pageWidthFraction();
    const fb = 0.22;                                       // book width on screen
    const cb = Math.max(0.55, pageRight + 0.02 + fb / 2);  // book centre on screen
    const cc = Math.max(0.83, cb + fb / 2 + 0.17);         // her centre on screen
    const D = BOOK_W / (fb * t2 * a);                      // camera → book distance
    const tx = -(cc - 0.5) * t2 * (D + READ_Z) * a;        // look-at x putting her at cc
    const bx = tx + (cb - 0.5) * t2 * D * a;               // book x putting it at cb
    const m = b.side > 0 ? -1 : 1;
    b.readPos.set(bx * m, READ_Y, READ_Z);
    const tgt = new THREE.Vector3(tx * m, READ_Y, READ_Z);
    return { tgt, pos: tgt.clone().add(new THREE.Vector3(0, 0.04, D)) };
  }

  function openBook(b: Book): void {
    if (current && current !== b) current.target = 0;
    saved ??= { pos: camera.position.clone(), tgt: controls.target.clone() };
    current = b;
    b.target = 1;
    const r = readingPose(b);
    flyTo(r.pos, r.tgt);
    // where the open book will sit on screen once the camera arrives: the page grows out of it
    const end = camera.clone();
    end.position.copy(r.pos);
    end.lookAt(r.tgt);
    end.updateMatrixWorld();
    const p = b.readPos.clone().project(end);
    page.show(books.indexOf(b), b.side, { x: (p.x + 1) / 2, y: (1 - p.y) / 2 });
  }

  function closeBook(): void {
    if (!current) return;
    current.target = 0;
    current = null;
    page.hide();
    if (saved) { flyTo(saved.pos, saved.tgt); saved = null; }
  }

  // ---- picking (a click is press + release without dragging)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), down = new THREE.Vector2();
  let hovered: Book | null = null;
  const pick = (e: PointerEvent): Book | null => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(books.map((b) => b.hit))[0];
    return hit ? books.find((b) => b.hit === hit.object) ?? null : null;
  };
  const el = renderer.domElement;
  el.addEventListener('pointermove', (e) => { hovered = pick(e); el.style.cursor = hovered ? 'pointer' : ''; });
  el.addEventListener('pointerdown', (e) => down.set(e.clientX, e.clientY));
  el.addEventListener('pointerup', (e) => {
    if (down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 5 || cam.active) return;
    const b = pick(e);
    if (b && b !== current) openBook(b); else closeBook();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeBook(); });

  // ---- per-frame update
  let time = 0;
  return function update(dt: number): void {
    time += dt;
    for (const b of books) {
      // open/close progress, constant speed then eased
      b.open = b.target > b.open ? Math.min(1, b.open + dt / OPEN_TIME) : Math.max(0, b.open - dt / OPEN_TIME);
      const turn = ease(clamp01(b.open / 0.6));           // first: turn pages toward the viewer
      const fold = ease(clamp01((b.open - 0.25) / 0.75)); // then: covers swing open
      b.mat.userData.uFold.value = CLOSED + (1 - CLOSED) * fold;
      // floating idle motion fades out while open so the page holds still for reading
      const idle = 1 - turn;
      const move = ease(clamp01(b.open / 0.75));          // fly to the reading spot
      b.group.position.lerpVectors(b.home, b.readPos, move);
      b.group.position.y += Math.sin(time * 1.3 + b.phase) * 0.04 * idle;
      b.group.rotation.set(
        Math.sin(time * 0.9 + b.phase) * 0.06 * idle - 0.08 * turn,
        THREE.MathUtils.lerp(b.closedYaw + Math.sin(time * 0.6 + b.phase) * 0.2, b.openYaw, turn),
        Math.sin(time * 0.7 + b.phase) * 0.05 * idle);
      // other books shrink away while one is being read
      b.away += ((current && current !== b ? 1 : 0) - b.away) * Math.min(1, dt * 5);
      b.group.scale.setScalar(Math.max(0.0001, THREE.MathUtils.lerp(b.base, 1, move) * (1 - ease(b.away))));
      b.group.visible = b.away < 0.995;
      b.hover += ((hovered === b && !current ? 1 : 0) - b.hover) * Math.min(1, dt * 8);
      b.mat.emissiveIntensity = 1 + b.hover * 1.2;
      b.glow.intensity = b.hover * 0.6 + fold * 0.25;
    }
    if (cam.active) {
      cam.t = Math.min(1, cam.t + dt / CAM_TIME);
      const k = ease(cam.t);
      camera.position.lerpVectors(cam.fromPos, cam.toPos, k);
      controls.target.lerpVectors(cam.fromTgt, cam.toTgt, k);
      camera.lookAt(controls.target);
      if (cam.t >= 1) { cam.active = false; controls.enabled = true; }
    }
  };
}
