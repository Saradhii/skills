// Front and side orthographic views of the skeleton from character/rig.ts drawn over the mesh,
// with a 0.1-unit grid. Use it to place joints when a limb bends in the wrong place.
// Vite hot-reloads this page when rig.ts changes.
import * as THREE from 'three';
import { JOINTS, PARENT, type Joint } from '../character/rig';
import { createGltfLoader } from '../gltf';

const W = innerWidth, H = innerHeight;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H);
renderer.setScissorTest(true);
renderer.autoClear = false;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.5));

// overlay: joints (green = right, blue = left, yellow = centre) and bones
const overlay = new THREE.Scene();
for (const [name, p] of Object.entries(JOINTS) as [Joint, readonly [number, number, number]][]) {
  const color = name.startsWith('R_') ? 0x00ff66 : name.startsWith('L_') ? 0x33aaff : 0xffff00;
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshBasicMaterial({ color, depthTest: false }));
  dot.position.set(...p);
  overlay.add(dot);
  const parent = PARENT[name];
  if (parent) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...p), new THREE.Vector3(...JOINTS[parent])]);
    overlay.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false })));
  }
}

// grid: red axis lines, brighter every 0.5
const frontGrid = new THREE.Group();
for (let v = -1; v <= 1.001; v += 0.1) {
  const c = Math.abs(v) < 1e-6 ? 0xff3333 : Math.round(v * 10) % 5 === 0 ? 0x888888 : 0x333333;
  const m = new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, opacity: 0.6 });
  const line = (a: THREE.Vector3, b: THREE.Vector3) => new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), m);
  frontGrid.add(line(new THREE.Vector3(-1, v, 0), new THREE.Vector3(1, v, 0)));
  frontGrid.add(line(new THREE.Vector3(v, -1, 0), new THREE.Vector3(v, 1, 0)));
}
const sideGrid = frontGrid.clone();
sideGrid.rotation.y = Math.PI / 2;
overlay.add(frontGrid, sideGrid);

const gltf = await createGltfLoader().loadAsync('model/zerathyne.glb');
scene.add(gltf.scene);
const half = W / 2, aspect = half / H, vh = 1.08;
const views: [THREE.Vector3, THREE.Group][] = [[new THREE.Vector3(0, 0, 3), frontGrid], [new THREE.Vector3(3, 0, 0), sideGrid]];
views.forEach(([pos, grid], i) => {
  const cam = new THREE.OrthographicCamera(-vh * aspect, vh * aspect, vh, -vh, 0.01, 10);
  cam.position.copy(pos);
  cam.lookAt(0, 0, 0);
  frontGrid.visible = grid === frontGrid;
  sideGrid.visible = grid === sideGrid;
  renderer.setViewport(i * half, 0, half, H);
  renderer.setScissor(i * half, 0, half, H);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.clearDepth();
  renderer.render(overlay, cam);
});
