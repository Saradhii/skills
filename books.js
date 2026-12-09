// Two floating books beside the character. Closed by default; click one to open it and fly the
// camera in. Click it again, click empty space or press Esc to close and fly back.
//
// The source model is an OPEN book (pages fanned around a vertical spine). A vertex shader folds
// it closed by scaling each vertex's angle around the spine: uFold = 1 is the original open book,
// uFold ≈ 0.13 squeezes the fan into a closed book. Animating uFold opens it smoothly.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createScroll } from './scroll.js';

const SPINE = new THREE.Vector2(0, -0.09); // spine axis (x, z) in baked book space
const CLOSED = 0.13;
const SCALE = 1.5;
const OPEN_TIME = 1.2, CAM_TIME = 1.3;
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // easeInOutCubic
const clamp01 = (t) => Math.min(1, Math.max(0, t));

function foldMaterial(src) {
  const m = src.clone();
  m.side = THREE.DoubleSide;
  const uniforms = { uFold: { value: CLOSED }, uSpine: { value: SPINE } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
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

export async function setupBooks({ scene, camera, controls, renderer }) {
  const page = await createScroll(); // parchment scroll beside the open book
  const gltf = await new GLTFLoader().loadAsync('book/book.glb'); // WebP textures, 2.7 MB
  gltf.scene.updateMatrixWorld(true);
  let src; gltf.scene.traverse((o) => { if (o.isMesh) src = o; });
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld); // bake Sketchfab's root transform

  // Wide screens: two books on each side (upper pair further out and back, lower pair forward).
  // Tall phone screens: a row of four smaller books floating below her feet.
  const SLOTS_WIDE = [
    [-1.05, 1.55, 0.0], [-0.9, 0.85, 0.25],
    [ 1.05, 1.55, 0.0], [ 0.9, 0.85, 0.25],
  ];
  const SLOTS_TALL = [                     // in front of the background's rock spikes
    [-0.5, 0.32, 1.4], [-0.17, 0.26, 1.5],
    [ 0.17, 0.26, 1.5], [ 0.5, 0.32, 1.4],
  ];
  const isPortrait = () => camera.aspect < 0.9;
  const SLOTS = isPortrait() ? SLOTS_TALL : SLOTS_WIDE;
  const books = SLOTS.map(([x, y, z], i) => {
    const side = Math.sign(SLOTS_WIDE[i][0]); // book's side in the wide layout (decides page side)
    const group = new THREE.Group();           // float position + yaw
    const mat = foldMaterial(src.material);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.scale.setScalar(SCALE);
    group.add(mesh);
    // invisible hit box roughly the size of the closed book (cheap, stable picking)
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.2).translate(0, 0, -0.01).scale(SCALE, SCALE, SCALE), new THREE.MeshBasicMaterial({ visible: false }));
    group.add(hit);
    const home = new THREE.Vector3(x, y, z);
    group.position.copy(home);
    scene.add(group);
    const glow = new THREE.PointLight(0xffb060, 0, 1.2, 2); group.add(glow); glow.position.set(0, 0, 0.25);
    return {
      group, mesh, hit, mat, glow, home, side, phase: i * 1.7,
      readPos: new THREE.Vector3(),
      base: isPortrait() ? 0.7 : 1, // resting size (smaller on phones)
      away: 0,            // 1 = shrunk out of the way while another book is open
      open: 0,            // 0 closed … 1 open (animated)
      target: 0,
      hover: 0,
      // closed: cover toward the viewer; open: pages toward the viewer
      closedYaw: -Math.PI / 2 + side * (0.15 + 0.12 * (i % 2)), openYaw: 0,
    };
  });

  // switch slots when the screen changes between wide and tall (phone rotation)
  let tall = isPortrait();
  addEventListener('resize', () => {
    if (isPortrait() === tall || current) return;
    tall = isPortrait();
    books.forEach((b, i) => { b.home.set(...(tall ? SLOTS_TALL : SLOTS_WIDE)[i]); b.base = tall ? 0.7 : 1; });
  });

  // ---- camera tween
  const cam = { active: false, t: 0, fromPos: new THREE.Vector3(), fromTgt: new THREE.Vector3(), toPos: new THREE.Vector3(), toTgt: new THREE.Vector3() };
  let saved = null;      // camera pose to return to
  let current = null;    // open book
  function flyTo(pos, tgt) {
    cam.fromPos.copy(camera.position); cam.fromTgt.copy(controls.target);
    cam.toPos.copy(pos); cam.toTgt.copy(tgt); cam.t = 0; cam.active = true; controls.enabled = false;
  }
  // Reading layout (screen fractions from the left): scroll on the left (see scroll.js),
  // the open book in the middle, part of Zerathyne on the right. The opened book flies to a
  // reading spot in front-left of her; camera distance is solved from the window aspect.
  const BOOK_W = 0.49;       // open book width in world units
  const READ_Y = 1.3, READ_Z = 0.5;
  function readingPose(b) {
    const a = camera.aspect, t2 = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    if (isPortrait()) {
      // phone: open book near the top of the screen, page as a sheet over the lower ~60% (scroll.js)
      const fb = Math.min(0.62, 0.25 / (0.64 * a));      // book width on screen, capped so it stays ≤ ~25% of the height
      const D = BOOK_W / (fb * t2 * a);
      b.readPos.set(0, READ_Y, 0.7);
      const tgt = new THREE.Vector3(0, READ_Y - (0.5 - 0.2) * t2 * D, 0.7); // book centred at 20% from the top
      return { tgt, pos: tgt.clone().add(new THREE.Vector3(0, 0, D)) };
    }
    const short = innerHeight < 500;                               // must match scroll.js slot
    const pageRight = 0.05 + Math.min((0.9 * (short ? 1.0 : 0.717)) / a, short ? 0.48 : 0.42);
    const fb = 0.22;                                                // book width on screen
    const cb = Math.max(0.55, pageRight + 0.02 + fb / 2);           // book centre on screen
    const cc = Math.max(0.83, cb + fb / 2 + 0.17);                  // her centre on screen
    const D = BOOK_W / (fb * t2 * a);                               // camera → book distance
    const tx = -(cc - 0.5) * t2 * (D + READ_Z) * a;                 // look-at x putting her at cc
    const bx = tx + (cb - 0.5) * t2 * D * a;                        // book x putting it at cb
    // books on her right mirror the layout: page right, book centre, Zerathyne left
    const m = b.side > 0 ? -1 : 1;
    b.readPos.set(bx * m, READ_Y, READ_Z);
    const tgt = new THREE.Vector3(tx * m, READ_Y, READ_Z);
    return { tgt, pos: tgt.clone().add(new THREE.Vector3(0, 0.04, D)) };
  }
  function openBook(b) {
    if (current && current !== b) current.target = 0;
    if (!saved) saved = { pos: camera.position.clone(), tgt: controls.target.clone() };
    current = b; b.target = 1;
    const r = readingPose(b); flyTo(r.pos, r.tgt);
    // where the open book will sit on screen once the camera arrives: the page grows out of it
    const end = camera.clone(); end.position.copy(r.pos); end.lookAt(r.tgt); end.updateMatrixWorld();
    const p = b.readPos.clone().project(end);
    page.show(b.group, books.indexOf(b), b.side, { x: (p.x + 1) / 2, y: (1 - p.y) / 2 });
  }
  function closeBook() {
    if (!current) return;
    current.target = 0; current = null;
    page.hide();
    if (saved) { flyTo(saved.pos, saved.tgt); saved = null; }
  }

  // ---- picking (click = press+release without dragging)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), down = new THREE.Vector2();
  let hovered = null;
  const pick = (e) => {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(books.map((b) => b.hit))[0];
    return hit ? books.find((b) => b.hit === hit.object) : null;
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
  return function update(dt) {
    time += dt;
    for (const b of books) {
      // open/close progress, constant speed then eased
      b.open = b.target > b.open ? Math.min(1, b.open + dt / OPEN_TIME) : Math.max(0, b.open - dt / OPEN_TIME);
      const turn = ease(clamp01(b.open / 0.6));          // first: turn pages toward the viewer
      const fold = ease(clamp01((b.open - 0.25) / 0.75)); // then: covers swing open
      b.mat.userData.uniforms.uFold.value = CLOSED + (1 - CLOSED) * fold;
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
    page.update(dt, camera);
  };
}
