// Zerathyne herself: loads the mesh, rigs it at runtime and plays the procedural animations
// with a short cross-fade between them.
import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createAnimations, type Animation, type AnimationName } from './animations';
import { buildSkeleton, skinMesh, vec, type Bones } from './skinning';

const MODEL_URL = 'model/zerathyne.glb';
const FLOOR = -1;        // model-space floor height (mesh min y)
const BLEND_TIME = 0.5;  // seconds to cross-fade between animations
const ANKLE_TO_SOLE = 0.17;

export class Character {
  readonly mesh: THREE.SkinnedMesh;
  readonly bones: Bones;
  private readonly anims: Record<AnimationName, Animation>;
  private readonly restHips = vec('hips');
  private readonly tmp = new THREE.Vector3();
  private current: AnimationName = 'float';
  private previous: AnimationName = 'float';
  private blend = 1;
  private time = 0;

  private constructor(src: THREE.Mesh) {
    const rig = buildSkeleton();
    this.bones = rig.bones;
    this.anims = createAnimations(rig.restDir);
    (src.material as THREE.Material).side = THREE.DoubleSide;
    this.mesh = skinMesh(src, rig);
    this.mesh.position.y = -FLOOR;
  }

  static async load(loader: GLTFLoader): Promise<Character> {
    const gltf = await loader.loadAsync(MODEL_URL);
    let src: THREE.Mesh | undefined;
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) src = o as THREE.Mesh; });
    if (!src) throw new Error(`${MODEL_URL} contains no mesh`);
    return new Character(src);
  }

  get animation(): AnimationName { return this.current; }

  play(name: AnimationName): void {
    if (name === this.current) return;
    this.previous = this.current;
    this.current = name;
    this.blend = 0;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    let pose = this.anims[this.current](t);
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / BLEND_TIME);
      pose = this.anims[this.previous](t).blend(pose, THREE.MathUtils.smootherstep(this.blend, 0, 1));
    }
    pose.apply(this.bones, this.restHips);
    this.snapToGround(pose.lift);
  }

  /** Move the hips so the lowest foot touches the floor, then lift by `lift`. */
  private snapToGround(lift: number): void {
    this.mesh.updateMatrixWorld(true);
    const localY = (b: THREE.Bone) => this.mesh.worldToLocal(b.getWorldPosition(this.tmp)).y;
    const minY = Math.min(
      localY(this.bones.R_toe), localY(this.bones.R_ankle) - ANKLE_TO_SOLE,
      localY(this.bones.L_toe), localY(this.bones.L_ankle) - ANKLE_TO_SOLE,
    );
    this.bones.hips.position.y += FLOOR - minY + lift;
  }
}
