import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { JOINTS, PARENT, SEGMENTS, RADIUS, CUTOFF, TIP } from './rig.js';
import { setupBooks } from './books.js';
import { loadBackground } from './bg.js';

const V = (a) => new THREE.Vector3(...a);
const D = THREE.MathUtils.degToRad;
const FLOOR = -1; // model-space floor height (mesh min y)

// ---------------------------------------------------------------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070404);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
const CAM_TARGET = new THREE.Vector3(0, 1.15, 0);
const isPortrait = () => innerWidth / innerHeight < 0.9; // phones held upright (books.js uses the same rule)
function frame() { // keep her (and, on phones, the row of books below her) fully in view at any size
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  const tan = Math.tan(D(camera.fov / 2));
  if (isPortrait()) {
    CAM_TARGET.set(0, 1.05, 0);
    const fitH = 3.3 / 2 / tan, fitW = 0.8 / (tan * camera.aspect); // books row spans about ±0.8
    camera.position.set(0, CAM_TARGET.y + 0.1, Math.max(fitH, fitW));
  } else {
    CAM_TARGET.set(0, 1.15, 0);
    const h = 2.9, fitH = h / 2 / tan, fitW = fitH / Math.min(1, camera.aspect / 0.75);
    camera.position.set(0, CAM_TARGET.y + 0.1, Math.max(fitH, fitW));
  }
  camera.lookAt(CAM_TARGET);
}
frame();
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(CAM_TARGET);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 1.5; controls.maxDistance = 12;

scene.add(new THREE.HemisphereLight(0x8a7a90, 0x200808, 0.6));
const key = new THREE.DirectionalLight(0xffe0d0, 2.2); key.position.set(2.5, 5, 3.5); scene.add(key);
const rim = new THREE.DirectionalLight(0xff3a1a, 3.0); rim.position.set(-3, 2.5, -4); scene.add(rim);
const rim2 = new THREE.DirectionalLight(0xff5522, 1.5); rim2.position.set(3, 1, -3); scene.add(rim2);

// ---------------------------------------------------------------- character
const root = new THREE.Group();
scene.add(root);
const bones = {};
let skinned, skeleton;
const restDir = {};

function buildSkeleton() {
  for (const name of Object.keys(JOINTS)) { const b = new THREE.Bone(); b.name = name; bones[name] = b; }
  for (const [name, parent] of Object.entries(PARENT)) {
    const p = V(JOINTS[name]);
    if (parent) { p.sub(V(JOINTS[parent])); bones[parent].add(bones[name]); }
    bones[name].position.copy(p);
  }
  for (const [b, tip] of Object.entries(TIP)) restDir[b] = V(JOINTS[tip]).sub(V(JOINTS[b])).normalize();
}

function closestOnSegment(p, a, b, out) {
  const ab = out.subVectors(b, a); const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
  return { t, d: a.clone().addScaledVector(ab, t).distanceTo(p) };
}

// Automatic skin weights: distance to each bone segment, scaled by the limb's thickness,
// with masks keeping arms local and hair attached to the hair chain.
function computeWeights(geo) {
  const pos = geo.attributes.position; const n = pos.count;
  const names = Object.keys(JOINTS); const index = Object.fromEntries(names.map((nm, i) => [nm, i]));
  const segs = SEGMENTS.map(([bone, a, b]) => {
    const A = V(JOINTS[a]), B = V(JOINTS[b]);
    return { bi: index[bone], bone, ax: A.x, ay: A.y, az: A.z, dx: B.x - A.x, dy: B.y - A.y, dz: B.z - A.z,
      l2: A.distanceToSquared(B), r: RADIUS[bone] ?? 0.08, cut: CUTOFF[bone] ?? 1e9,
      hair: bone.startsWith('hair'), arm: /_(shoulder|elbow|wrist)$/.test(bone) };
  });
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  const w = new Float32Array(segs.length), d = new Float32Array(segs.length);
  const armIdx = segs.map((s, i) => (s.arm ? i : -1)).filter((i) => i >= 0);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (let s = 0; s < segs.length; s++) {
      const S = segs[s]; let t = ((x - S.ax) * S.dx + (y - S.ay) * S.dy + (z - S.az) * S.dz) / S.l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = S.ax + S.dx * t - x, py = S.ay + S.dy * t - y, pz = S.az + S.dz * t - z; d[s] = Math.sqrt(px * px + py * py + pz * pz);
    }
    let nearArm = 1e9; for (const k of armIdx) nearArm = Math.min(nearArm, d[k]);
    const isHair = y > 0.1 && y < 0.82 && z < 0.0 && nearArm > 0.08 && Math.abs(x) < 0.42;
    for (let s = 0; s < segs.length; s++) {
      const S = segs[s]; let wt = 0;
      if (S.hair ? isHair : (!isHair || S.bone === 'head' || S.bone === 'neck' || S.bone === 'chest')) {
        if (d[s] <= S.cut) { const dn = d[s] / S.r; wt = 1 / (dn * dn * dn * dn + 1e-4); if (S.cut < 1 && /shoulder/.test(S.bone)) { const k = (d[s] - S.cut * 0.6) / (S.cut * 0.4); if (k > 0) wt *= 1 - k * k * (3 - 2 * k); } }
      }
      w[s] = wt;
    }
    // top 4
    const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4);
    let sum = 0; for (const o of order) sum += w[o];
    if (sum <= 0) { skinIndex[i * 4] = index.hips; skinWeight[i * 4] = 1; continue; }
    order.forEach((o, k) => { skinIndex[i * 4 + k] = segs[o].bi; skinWeight[i * 4 + k] = w[o] / sum; });
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  cutBridges(geo, skinIndex, skinWeight, names);
  return names.map((nm) => bones[nm]);
}

// The AI-generated mesh is one fused shell: hands touch the cloth, upper arms touch hair.
// Remove triangles where arm influence jumps sharply (they would stretch into sheets),
// except near the shoulder joints where arm and torso must stay connected.
function cutBridges(geo, si, sw, names) {
  const n = geo.attributes.position.count, pos = geo.attributes.position;
  const side = names.map((nm) => (/^R_(shoulder|elbow|wrist)/.test(nm) ? 1 : /^L_(shoulder|elbow|wrist)/.test(nm) ? 2 : 0));
  const wR = new Float32Array(n), wL = new Float32Array(n);
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const sd = side[si[i * 4 + k]]; if (sd === 1) wR[i] += sw[i * 4 + k]; else if (sd === 2) wL[i] += sw[i * 4 + k];
  }
  const shR = V(JOINTS.R_shoulder), shL = V(JOINTS.L_shoulder), p = new THREE.Vector3();
  const nearShoulder = new Uint8Array(n);
  for (let i = 0; i < n; i++) { p.fromBufferAttribute(pos, i); nearShoulder[i] = p.distanceTo(shR) < 0.1 || p.distanceTo(shL) < 0.1 ? 1 : 0; }
  const idx = geo.index.array, keep = [];
  let dropped = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const jumpR = Math.max(wR[a], wR[b], wR[c]) - Math.min(wR[a], wR[b], wR[c]);
    const jumpL = Math.max(wL[a], wL[b], wL[c]) - Math.min(wL[a], wL[b], wL[c]);
    if ((jumpR > 0.45 || jumpL > 0.45) && !(nearShoulder[a] || nearShoulder[b] || nearShoulder[c])) { dropped++; continue; }
    keep.push(a, b, c);
  }
  geo.setIndex(keep);
  console.log('cut bridge triangles:', dropped);
}

// ---------------------------------------------------------------- poses
// A pose = local quaternion per bone + hips offset. Limbs are aimed with model-space directions.
class Pose {
  constructor() { this.q = {}; this.hips = new THREE.Vector3(); this.lift = 0; }
  local(name) { return this.q[name] || (this.q[name] = new THREE.Quaternion()); }
  model(name) { // model-space rotation (rest rotations are identity)
    const chain = []; for (let n = name; n; n = PARENT[n]) chain.unshift(n);
    const m = new THREE.Quaternion(); for (const n of chain) m.multiply(this.local(n)); return m;
  }
  euler(name, x, y, z) { this.local(name).setFromEuler(new THREE.Euler(x, y, z, 'YXZ')); return this; }
  aim(name, dir) {
    const want = new THREE.Quaternion().setFromUnitVectors(restDir[name], dir.clone().normalize());
    this.local(name).copy(this.model(PARENT[name]).invert().multiply(want)); return this;
  }
}
// limb direction helpers (model space: +z forward, +y up, character right = -x)
const legDir = (side, swing, out) => { const s = side === 'R' ? -1 : 1; return new THREE.Vector3(s * Math.sin(out), -Math.cos(out) * Math.cos(swing), Math.cos(out) * Math.sin(swing)); };
const footDir = (pitchDown) => new THREE.Vector3(0, -Math.sin(pitchDown), Math.cos(pitchDown));

function legs(p, side, thigh, knee, out = 0, footPitch = D(56)) {
  p.aim(side + '_hip', legDir(side, thigh, out));
  p.aim(side + '_knee', legDir(side, thigh - knee, out * 0.5));
  p.aim(side + '_ankle', footDir(footPitch));
}
function arm(p, side, upper, fore, hand) {
  p.aim(side + '_shoulder', upper); p.aim(side + '_elbow', fore); p.aim(side + '_wrist', hand ?? fore);
}
const armDown = (side, fwd, out, bend) => {
  const s = side === 'R' ? -1 : 1;
  const up = new THREE.Vector3(s * Math.sin(out), -Math.cos(out) * Math.cos(fwd), Math.cos(out) * Math.sin(fwd));
  const fo = new THREE.Vector3(s * Math.sin(out * 0.6), -Math.cos(fwd + bend), Math.sin(fwd + bend));
  return [up, fo];
};
function hair(p, t, amt) {
  p.euler('hair0', D(4) * Math.sin(t * 1.3) * amt, 0, D(3) * Math.sin(t * 0.9) * amt);
  p.euler('hair1', D(6) * Math.sin(t * 1.3 - 0.6) * amt, 0, D(4) * Math.sin(t * 0.9 - 0.5) * amt);
  p.euler('hair2', D(8) * Math.sin(t * 1.3 - 1.2) * amt, 0, D(5) * Math.sin(t * 0.9 - 1.0) * amt);
}

const ANIMS = {
  idle(t) {
    const p = new Pose(); const b = Math.sin(t * 1.6);
    p.hips.set(Math.sin(t * 0.7) * 0.01, 0, 0);
    p.euler('hips', 0, D(4) * Math.sin(t * 0.5), D(1.5) * Math.sin(t * 0.7));
    p.euler('spine', D(1) * b, 0, -D(1) * Math.sin(t * 0.7));
    p.euler('chest', D(1.5) * b, D(-2) * Math.sin(t * 0.5), 0);
    p.euler('neck', 0, D(6) * Math.sin(t * 0.4), 0);
    legs(p, 'R', D(2), D(4), D(-1)); legs(p, 'L', D(-2), D(6), D(-1));
    arm(p, 'R', ...armDown('R', D(4), D(10 + 1.5 * b), D(14)));
    arm(p, 'L', ...armDown('L', D(4), D(10 + 1.5 * b), D(14)));
    hair(p, t, 0.6); return p;
  },
  walk(t, speed) {
    const p = new Pose(); const ph = t * speed * 2 * Math.PI / 1.15;
    const leg = (side, a) => {
      const thigh = D(24) * Math.sin(a) + D(3);
      const knee = D(6) + D(52) * Math.pow(Math.max(0, Math.cos(a - 0.3)), 1.6);
      const foot = D(56) - D(18) * Math.max(0, Math.cos(a - 0.6)) + D(10) * Math.max(0, -Math.cos(a + 0.4));
      legs(p, side, thigh, knee, D(-3), foot);
    };
    leg('R', ph); leg('L', ph + Math.PI);
    p.euler('hips', D(2), D(6) * Math.sin(ph), D(3) * Math.cos(ph));
    p.euler('spine', D(3), -D(4) * Math.sin(ph), -D(1.5) * Math.cos(ph));
    p.euler('chest', D(1), -D(5) * Math.sin(ph), -D(1.5) * Math.cos(ph));
    p.euler('neck', -D(2), D(3) * Math.sin(ph), 0);
    const sw = D(22) * Math.sin(ph);
    arm(p, 'R', ...armDown('R', -sw, D(9), D(18) + Math.max(0, -sw) * 0.8));
    arm(p, 'L', ...armDown('L', sw, D(9), D(18) + Math.max(0, sw) * 0.8));
    p.hips.x = 0.012 * Math.cos(ph);
    hair(p, ph * 1.0, 1.4); p.euler('hair0', D(-6) + D(3) * Math.sin(2 * ph), 0, D(2) * Math.cos(ph));
    return p;
  },
  wave(t) {
    const p = ANIMS.idle(t);
    p.euler('chest', 0, D(-6), D(3)); p.euler('neck', 0, D(-8), D(-4));
    const w = Math.sin(t * 7);
    arm(p, 'R', new THREE.Vector3(-0.75, 0.45, 0.35), new THREE.Vector3(-0.15 + 0.38 * w, 1, 0.3), new THREE.Vector3(-0.15 + 0.5 * w, 1, 0.2));
    return p;
  },
  cast(t) {
    const p = new Pose(); const pulse = Math.sin(t * 3);
    p.hips.set(0, -0.02, 0);
    p.euler('hips', D(-2), D(-12), 0);
    legs(p, 'R', D(12), D(14), D(-6)); legs(p, 'L', D(-12), D(10), D(-4));
    p.euler('spine', D(3), D(6), 0); p.euler('chest', D(4 + 2 * pulse), D(6), 0); p.euler('neck', D(6), 0, 0);
    arm(p, 'R', new THREE.Vector3(-0.28, -0.05, 1), new THREE.Vector3(-0.12, 0.1 + 0.05 * pulse, 1), new THREE.Vector3(0, 0.7, 0.7));
    arm(p, 'L', new THREE.Vector3(0.28, -0.05, 1), new THREE.Vector3(0.12, 0.1 + 0.05 * pulse, 1), new THREE.Vector3(0, 0.7, 0.7));
    hair(p, t, 1.0); return p;
  },
  float(t) {
    const p = new Pose(); const b = Math.sin(t * 1.4);
    p.lift = 0.14 + 0.05 * b;
    p.euler('hips', D(2), D(3) * Math.sin(t * 0.5), D(1.5) * Math.sin(t * 0.7));
    legs(p, 'R', D(8 + 2 * b), D(20), D(-2), D(68)); legs(p, 'L', D(-2 - 2 * b), D(30), D(-2), D(70));
    p.euler('spine', D(1.5) * b, 0, 0); p.euler('chest', D(1.5) * b, D(-2) * Math.sin(t * 0.5), 0);
    p.euler('neck', D(2), D(5) * Math.sin(t * 0.4), 0);
    arm(p, 'R', ...armDown('R', D(6), D(16 + 3 * b), D(18)));
    arm(p, 'L', ...armDown('L', D(6), D(16 + 3 * b), D(18)));
    hair(p, t, 0.9); return p;
  },
  power(t) {
    const p = new Pose(); const b = Math.sin(t * 2);
    p.lift = 0.18 + 0.05 * b;
    p.euler('hips', D(-4), 0, 0);
    legs(p, 'R', D(6), D(22), D(-2), D(70)); legs(p, 'L', D(-6), D(34), D(-2), D(70));
    p.euler('spine', D(-6), 0, 0); p.euler('chest', D(-8 - 2 * b), 0, 0); p.euler('neck', D(-14), 0, 0);
    arm(p, 'R', new THREE.Vector3(-0.85, 0.42 + 0.06 * b, 0.12), new THREE.Vector3(-0.55, 0.8, 0.15), new THREE.Vector3(-0.4, 0.9, 0.3));
    arm(p, 'L', new THREE.Vector3(0.85, 0.42 + 0.06 * b, 0.12), new THREE.Vector3(0.55, 0.8, 0.15), new THREE.Vector3(0.4, 0.9, 0.3));
    hair(p, t * 1.5, 2.2); return p;
  },
};

// ---------------------------------------------------------------- state
const state = { anim: 'float', prev: 'float', blend: 1, t: 0 };
function play(id) { if (id === state.anim) return; state.prev = state.anim; state.anim = id; state.blend = 0; }

// ---------------------------------------------------------------- load
// model is Draco-compressed (3.7 MB instead of 28 MB); positions decode back to the same model space
const draco = new DRACOLoader().setDecoderPath('https://unpkg.com/three@0.170.0/examples/jsm/libs/draco/gltf/');
// ---- SUMMONING loader: progress from three's default loading manager, hide when all three are ready
const loaderEl = document.getElementById('loader'), barEl = loaderEl?.querySelector('.bar i');
let maxItems = 0;
THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => {
  maxItems = Math.max(maxItems, total);
  if (barEl) barEl.style.width = `${Math.min(96, (loaded / maxItems) * 100)}%`;
};
let resolveCharacter; const characterReady = new Promise((r) => (resolveCharacter = r));
const loaderStart = performance.now();

new GLTFLoader().setDRACOLoader(draco).load('model/zerathyne.glb', (gltf) => {
  let src; gltf.scene.traverse((o) => { if (o.isMesh) src = o; });
  buildSkeleton();
  const boneList = computeWeights(src.geometry);
  src.material.side = THREE.DoubleSide;
  skinned = new THREE.SkinnedMesh(src.geometry, src.material);
  skinned.frustumCulled = false;
  skinned.add(bones.hips);
  skinned.updateMatrixWorld(true);
  skeleton = new THREE.Skeleton(boneList);
  skinned.bind(skeleton);
  skinned.position.y = -FLOOR;
  root.add(skinned);
  window.ready = true;
  resolveCharacter();
});

let updateBooks = null;
const booksReady = setupBooks({ scene, camera, controls, renderer }).then((u) => (updateBooks = u));
const bgReady = loadBackground(scene, new GLTFLoader().setDRACOLoader(draco)).catch((e) => console.warn('background failed', e)); // ?bg=<id>
Promise.allSettled([characterReady, booksReady, bgReady]).then(() => {
  if (barEl) barEl.style.width = '100%';
  // keep it up at least ~0.9 s so it reads as a moment, then let the first frames render and fade out
  const wait = Math.max(0, 900 - (performance.now() - loaderStart));
  setTimeout(() => requestAnimationFrame(() => loaderEl?.classList.add('done')), wait + 250);
});

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
const restHips = V(JOINTS.hips);
function applyPose(p) {
  for (const [name, b] of Object.entries(bones)) b.quaternion.copy(p.q[name] || new THREE.Quaternion());
  bones.hips.position.copy(restHips).add(p.hips);
}
function blendPose(a, b, k) {
  const out = new Pose();
  for (const n of new Set([...Object.keys(a.q), ...Object.keys(b.q)])) out.local(n).slerpQuaternions(a.local(n), b.local(n), k);
  out.hips.lerpVectors(a.hips, b.hips, k); out.lift = a.lift + (b.lift - a.lift) * k; return out;
}
function groundSnap(lift) {
  skinned.updateMatrixWorld(true);
  let minY = Infinity;
  for (const s of ['R', 'L']) {
    minY = Math.min(minY, skinned.worldToLocal(bones[s + '_toe'].getWorldPosition(tmp)).y);
    minY = Math.min(minY, skinned.worldToLocal(bones[s + '_ankle'].getWorldPosition(tmp)).y - 0.17);
  }
  bones.hips.position.y += FLOOR - minY + lift;
}
function spawnFire(i, at) {
  fp[i * 3] = at.x + (Math.random() - 0.5) * 0.06; fp[i * 3 + 1] = at.y + (Math.random() - 0.5) * 0.06; fp[i * 3 + 2] = at.z + (Math.random() - 0.5) * 0.06;
  fvel[i * 3] = (Math.random() - 0.5) * 0.25; fvel[i * 3 + 1] = 0.5 + Math.random() * 0.7; fvel[i * 3 + 2] = (Math.random() - 0.5) * 0.25; fl[i] = 0.4 + Math.random() * 0.5;
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05); state.t += dt;
  if (skinned) {
    const t = state.t;
    let pose = ANIMS[state.anim](t);
    if (state.blend < 1) { state.blend = Math.min(1, state.blend + dt / 0.5); pose = blendPose(ANIMS[state.prev](t), pose, THREE.MathUtils.smootherstep(state.blend, 0, 1)); }
    applyPose(pose); groundSnap(pose.lift);
  }
  if (updateBooks) updateBooks(dt);
  controls.update();
  renderer.render(scene, camera);
});

let wasPortrait = isPortrait();
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  if (isPortrait() !== wasPortrait) { wasPortrait = isPortrait(); frame(); controls.target.copy(CAM_TARGET); } // rotated phone: reframe
});

// handy for tweaking from the browser console
window.demo = { state, play, camera, controls, root, bones };
