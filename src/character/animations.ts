// Procedural animations. Each one is a function of time that returns a Pose; there are no
// keyframes. The site uses `float`; the others can be tried from the browser console with
// `zerathyne.play('wave')` (see main.ts).
import * as THREE from 'three';
import { PARENT, type Joint, type LimbBone, type Side } from './rig';
import type { Bones, Rig } from './skinning';

const D = THREE.MathUtils.degToRad;

/** A pose: a local rotation per bone, a hips offset, and how far to lift her off the floor. */
export class Pose {
  q: Partial<Record<Joint, THREE.Quaternion>> = {};
  hips = new THREE.Vector3();
  lift = 0;

  constructor(private readonly restDir: Rig['restDir']) {}

  local(name: Joint): THREE.Quaternion {
    return (this.q[name] ??= new THREE.Quaternion());
  }

  /** Model-space rotation of a bone (rest rotations are identity). */
  model(name: Joint): THREE.Quaternion {
    const chain: Joint[] = [];
    for (let n: Joint | null = name; n; n = PARENT[n]) chain.unshift(n);
    const m = new THREE.Quaternion();
    for (const n of chain) m.multiply(this.local(n));
    return m;
  }

  euler(name: Joint, x: number, y: number, z: number): this {
    this.local(name).setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
    return this;
  }

  /** Rotate a limb bone so it points along a model-space direction. */
  aim(name: LimbBone, dir: THREE.Vector3): this {
    const want = new THREE.Quaternion().setFromUnitVectors(this.restDir[name], dir.clone().normalize());
    const parent = PARENT[name]!;
    this.local(name).copy(this.model(parent).invert().multiply(want));
    return this;
  }

  blend(to: Pose, k: number): Pose {
    const out = new Pose(this.restDir);
    const names = new Set([...Object.keys(this.q), ...Object.keys(to.q)] as Joint[]);
    for (const n of names) out.local(n).slerpQuaternions(this.local(n), to.local(n), k);
    out.hips.lerpVectors(this.hips, to.hips, k);
    out.lift = this.lift + (to.lift - this.lift) * k;
    return out;
  }

  apply(bones: Bones, restHips: THREE.Vector3): void {
    for (const [name, b] of Object.entries(bones) as [Joint, THREE.Bone][]) {
      const q = this.q[name];
      if (q) b.quaternion.copy(q); else b.quaternion.identity();
    }
    bones.hips.position.copy(restHips).add(this.hips);
  }
}

// ---- limb helpers (model space: +z forward, +y up, character's right = -x)
const sideSign = (side: Side) => (side === 'R' ? -1 : 1);
const legDir = (side: Side, swing: number, out: number) =>
  new THREE.Vector3(sideSign(side) * Math.sin(out), -Math.cos(out) * Math.cos(swing), Math.cos(out) * Math.sin(swing));
const footDir = (pitchDown: number) => new THREE.Vector3(0, -Math.sin(pitchDown), Math.cos(pitchDown));

function legs(p: Pose, side: Side, thigh: number, knee: number, out = 0, footPitch = D(56)): void {
  p.aim(`${side}_hip`, legDir(side, thigh, out));
  p.aim(`${side}_knee`, legDir(side, thigh - knee, out * 0.5));
  p.aim(`${side}_ankle`, footDir(footPitch));
}

function arm(p: Pose, side: Side, upper: THREE.Vector3, fore: THREE.Vector3, hand: THREE.Vector3 = fore): void {
  p.aim(`${side}_shoulder`, upper);
  p.aim(`${side}_elbow`, fore);
  p.aim(`${side}_wrist`, hand);
}

/** Upper/fore arm directions for a relaxed, hanging arm. */
function armDown(side: Side, fwd: number, out: number, bend: number): [THREE.Vector3, THREE.Vector3] {
  const s = sideSign(side);
  const upper = new THREE.Vector3(s * Math.sin(out), -Math.cos(out) * Math.cos(fwd), Math.cos(out) * Math.sin(fwd));
  const fore = new THREE.Vector3(s * Math.sin(out * 0.6), -Math.cos(fwd + bend), Math.sin(fwd + bend));
  return [upper, fore];
}

function hair(p: Pose, t: number, amt: number): void {
  p.euler('hair0', D(4) * Math.sin(t * 1.3) * amt, 0, D(3) * Math.sin(t * 0.9) * amt);
  p.euler('hair1', D(6) * Math.sin(t * 1.3 - 0.6) * amt, 0, D(4) * Math.sin(t * 0.9 - 0.5) * amt);
  p.euler('hair2', D(8) * Math.sin(t * 1.3 - 1.2) * amt, 0, D(5) * Math.sin(t * 0.9 - 1.0) * amt);
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const ANIMATION_NAMES = ['idle', 'walk', 'wave', 'cast', 'float', 'power'] as const;
export type AnimationName = (typeof ANIMATION_NAMES)[number];
export type Animation = (t: number) => Pose;

export function createAnimations(restDir: Rig['restDir']): Record<AnimationName, Animation> {
  const pose = () => new Pose(restDir);

  const idle: Animation = (t) => {
    const p = pose(), b = Math.sin(t * 1.6);
    p.hips.set(Math.sin(t * 0.7) * 0.01, 0, 0);
    p.euler('hips', 0, D(4) * Math.sin(t * 0.5), D(1.5) * Math.sin(t * 0.7));
    p.euler('spine', D(1) * b, 0, -D(1) * Math.sin(t * 0.7));
    p.euler('chest', D(1.5) * b, D(-2) * Math.sin(t * 0.5), 0);
    p.euler('neck', 0, D(6) * Math.sin(t * 0.4), 0);
    legs(p, 'R', D(2), D(4), D(-1));
    legs(p, 'L', D(-2), D(6), D(-1));
    arm(p, 'R', ...armDown('R', D(4), D(10 + 1.5 * b), D(14)));
    arm(p, 'L', ...armDown('L', D(4), D(10 + 1.5 * b), D(14)));
    hair(p, t, 0.6);
    return p;
  };

  const walk: Animation = (t) => {
    const speed = 1;
    const p = pose(), ph = (t * speed * 2 * Math.PI) / 1.15;
    const leg = (side: Side, a: number) => {
      const thigh = D(24) * Math.sin(a) + D(3);
      const knee = D(6) + D(52) * Math.pow(Math.max(0, Math.cos(a - 0.3)), 1.6);
      const foot = D(56) - D(18) * Math.max(0, Math.cos(a - 0.6)) + D(10) * Math.max(0, -Math.cos(a + 0.4));
      legs(p, side, thigh, knee, D(-3), foot);
    };
    leg('R', ph);
    leg('L', ph + Math.PI);
    p.euler('hips', D(2), D(6) * Math.sin(ph), D(3) * Math.cos(ph));
    p.euler('spine', D(3), -D(4) * Math.sin(ph), -D(1.5) * Math.cos(ph));
    p.euler('chest', D(1), -D(5) * Math.sin(ph), -D(1.5) * Math.cos(ph));
    p.euler('neck', -D(2), D(3) * Math.sin(ph), 0);
    const sw = D(22) * Math.sin(ph);
    arm(p, 'R', ...armDown('R', -sw, D(9), D(18) + Math.max(0, -sw) * 0.8));
    arm(p, 'L', ...armDown('L', sw, D(9), D(18) + Math.max(0, sw) * 0.8));
    p.hips.x = 0.012 * Math.cos(ph);
    hair(p, ph, 1.4);
    p.euler('hair0', D(-6) + D(3) * Math.sin(2 * ph), 0, D(2) * Math.cos(ph));
    return p;
  };

  const wave: Animation = (t) => {
    const p = idle(t);
    p.euler('chest', 0, D(-6), D(3));
    p.euler('neck', 0, D(-8), D(-4));
    const w = Math.sin(t * 7);
    arm(p, 'R', v(-0.75, 0.45, 0.35), v(-0.15 + 0.38 * w, 1, 0.3), v(-0.15 + 0.5 * w, 1, 0.2));
    return p;
  };

  const cast: Animation = (t) => {
    const p = pose(), pulse = Math.sin(t * 3);
    p.hips.set(0, -0.02, 0);
    p.euler('hips', D(-2), D(-12), 0);
    legs(p, 'R', D(12), D(14), D(-6));
    legs(p, 'L', D(-12), D(10), D(-4));
    p.euler('spine', D(3), D(6), 0);
    p.euler('chest', D(4 + 2 * pulse), D(6), 0);
    p.euler('neck', D(6), 0, 0);
    arm(p, 'R', v(-0.28, -0.05, 1), v(-0.12, 0.1 + 0.05 * pulse, 1), v(0, 0.7, 0.7));
    arm(p, 'L', v(0.28, -0.05, 1), v(0.12, 0.1 + 0.05 * pulse, 1), v(0, 0.7, 0.7));
    hair(p, t, 1.0);
    return p;
  };

  const float: Animation = (t) => {
    const p = pose(), b = Math.sin(t * 1.4);
    p.lift = 0.14 + 0.05 * b;
    p.euler('hips', D(2), D(3) * Math.sin(t * 0.5), D(1.5) * Math.sin(t * 0.7));
    legs(p, 'R', D(8 + 2 * b), D(20), D(-2), D(68));
    legs(p, 'L', D(-2 - 2 * b), D(30), D(-2), D(70));
    p.euler('spine', D(1.5) * b, 0, 0);
    p.euler('chest', D(1.5) * b, D(-2) * Math.sin(t * 0.5), 0);
    p.euler('neck', D(2), D(5) * Math.sin(t * 0.4), 0);
    arm(p, 'R', ...armDown('R', D(6), D(16 + 3 * b), D(18)));
    arm(p, 'L', ...armDown('L', D(6), D(16 + 3 * b), D(18)));
    hair(p, t, 0.9);
    return p;
  };

  const power: Animation = (t) => {
    const p = pose(), b = Math.sin(t * 2);
    p.lift = 0.18 + 0.05 * b;
    p.euler('hips', D(-4), 0, 0);
    legs(p, 'R', D(6), D(22), D(-2), D(70));
    legs(p, 'L', D(-6), D(34), D(-2), D(70));
    p.euler('spine', D(-6), 0, 0);
    p.euler('chest', D(-8 - 2 * b), 0, 0);
    p.euler('neck', D(-14), 0, 0);
    arm(p, 'R', v(-0.85, 0.42 + 0.06 * b, 0.12), v(-0.55, 0.8, 0.15), v(-0.4, 0.9, 0.3));
    arm(p, 'L', v(0.85, 0.42 + 0.06 * b, 0.12), v(0.55, 0.8, 0.15), v(0.4, 0.9, 0.3));
    hair(p, t * 1.5, 2.2);
    return p;
  };

  return { idle, walk, wave, cast, float, power };
}
