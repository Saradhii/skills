// Turns the unrigged Zerathyne mesh into a SkinnedMesh: builds bones from rig.ts and computes
// automatic skin weights from each vertex's distance to the bone segments.
import * as THREE from 'three';
import { CUTOFF, JOINTS, PARENT, RADIUS, SEGMENTS, TIP, type Joint, type LimbBone } from './rig';

export const vec = (j: Joint): THREE.Vector3 => new THREE.Vector3(...JOINTS[j]);
const JOINT_NAMES = Object.keys(JOINTS) as Joint[];

export type Bones = Record<Joint, THREE.Bone>;

export interface Rig {
  bones: Bones;
  /** Rest direction of each limb bone in model space (all rest rotations are identity). */
  restDir: Record<LimbBone, THREE.Vector3>;
}

export function buildSkeleton(): Rig {
  const bones = {} as Bones;
  for (const name of JOINT_NAMES) {
    const b = new THREE.Bone();
    b.name = name;
    bones[name] = b;
  }
  for (const name of JOINT_NAMES) {
    const parent = PARENT[name];
    const p = vec(name);
    if (parent) {
      p.sub(vec(parent));
      bones[parent].add(bones[name]);
    }
    bones[name].position.copy(p);
  }
  const restDir = {} as Record<LimbBone, THREE.Vector3>;
  for (const [bone, tip] of Object.entries(TIP) as [LimbBone, Joint][]) {
    restDir[bone] = vec(tip).sub(vec(bone)).normalize();
  }
  return { bones, restDir };
}

/** Attach a skeleton to the mesh's geometry and return the resulting SkinnedMesh. */
export function skinMesh(src: THREE.Mesh, rig: Rig): THREE.SkinnedMesh {
  computeWeights(src.geometry);
  const skinned = new THREE.SkinnedMesh(src.geometry, src.material);
  skinned.frustumCulled = false;
  skinned.add(rig.bones.hips);
  skinned.updateMatrixWorld(true);
  skinned.bind(new THREE.Skeleton(JOINT_NAMES.map((n) => rig.bones[n])));
  return skinned;
}

/**
 * Automatic skin weights: distance to each bone segment, scaled by the limb's thickness,
 * with masks keeping arms local and hair attached to the hair chain. Writes skinIndex /
 * skinWeight attributes (bone indices follow the JOINTS key order).
 */
function computeWeights(geo: THREE.BufferGeometry): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const index = Object.fromEntries(JOINT_NAMES.map((nm, i) => [nm, i])) as Record<Joint, number>;
  const segs = SEGMENTS.map(([bone, a, b]) => {
    const A = vec(a), B = vec(b);
    return {
      bi: index[bone], bone,
      ax: A.x, ay: A.y, az: A.z, dx: B.x - A.x, dy: B.y - A.y, dz: B.z - A.z,
      l2: A.distanceToSquared(B),
      r: RADIUS[bone] ?? 0.08,
      cut: CUTOFF[bone] ?? Infinity,
      hair: bone.startsWith('hair'),
      arm: /_(shoulder|elbow|wrist)$/.test(bone),
      shoulder: bone.endsWith('_shoulder'),
      torso: bone === 'head' || bone === 'neck' || bone === 'chest',
    };
  });
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  const w = new Float32Array(segs.length), d = new Float32Array(segs.length);
  const armIdx = segs.flatMap((s, i) => (s.arm ? [i] : []));
  const order = segs.map((_, i) => i);

  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (let s = 0; s < segs.length; s++) {
      const S = segs[s]!;
      let t = ((x - S.ax) * S.dx + (y - S.ay) * S.dy + (z - S.az) * S.dz) / S.l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = S.ax + S.dx * t - x, py = S.ay + S.dy * t - y, pz = S.az + S.dz * t - z;
      d[s] = Math.sqrt(px * px + py * py + pz * pz);
    }
    let nearArm = Infinity;
    for (const k of armIdx) nearArm = Math.min(nearArm, d[k]!);
    // the hair mass behind the back, away from the arms
    const isHair = y > 0.1 && y < 0.82 && z < 0 && nearArm > 0.08 && Math.abs(x) < 0.42;

    for (let s = 0; s < segs.length; s++) {
      const S = segs[s]!, ds = d[s]!;
      let wt = 0;
      const allowed = S.hair ? isHair : !isHair || S.torso;
      if (allowed && ds <= S.cut) {
        const dn = ds / S.r;
        wt = 1 / (dn ** 4 + 1e-4);
        if (S.shoulder) { // fade shoulders out smoothly before their cut-off
          const k = (ds - S.cut * 0.6) / (S.cut * 0.4);
          if (k > 0) wt *= 1 - k * k * (3 - 2 * k);
        }
      }
      w[s] = wt;
    }

    // keep the four strongest influences
    order.sort((a, b) => w[b]! - w[a]!);
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += w[order[k]!]!;
    if (sum <= 0) { skinIndex[i * 4] = index.hips; skinWeight[i * 4] = 1; continue; }
    for (let k = 0; k < 4; k++) {
      const o = order[k]!;
      skinIndex[i * 4 + k] = segs[o]!.bi;
      skinWeight[i * 4 + k] = w[o]! / sum;
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  cutBridges(geo, skinIndex, skinWeight);
}

/**
 * The AI-generated mesh is one fused shell: hands touch the cloth, upper arms touch hair.
 * Remove triangles where arm influence jumps sharply (they would stretch into sheets),
 * except near the shoulder joints where arm and torso must stay connected.
 */
function cutBridges(geo: THREE.BufferGeometry, si: Uint16Array, sw: Float32Array): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const side = JOINT_NAMES.map((nm) => (/^R_(shoulder|elbow|wrist)/.test(nm) ? 1 : /^L_(shoulder|elbow|wrist)/.test(nm) ? 2 : 0));
  const wR = new Float32Array(n), wL = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 4; k++) {
      const sd = side[si[i * 4 + k]!];
      if (sd === 1) wR[i]! += sw[i * 4 + k]!;
      else if (sd === 2) wL[i]! += sw[i * 4 + k]!;
    }
  }
  const shR = vec('R_shoulder'), shL = vec('L_shoulder'), p = new THREE.Vector3();
  const nearShoulder = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    nearShoulder[i] = p.distanceTo(shR) < 0.1 || p.distanceTo(shL) < 0.1 ? 1 : 0;
  }
  const idx = geo.index;
  if (!idx) throw new Error('character mesh must be indexed');
  const keep: number[] = [];
  const jump = (arr: Float32Array, a: number, b: number, c: number) =>
    Math.max(arr[a]!, arr[b]!, arr[c]!) - Math.min(arr[a]!, arr[b]!, arr[c]!);
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    const bridge = jump(wR, a, b, c) > 0.45 || jump(wL, a, b, c) > 0.45;
    if (bridge && !(nearShoulder[a] || nearShoulder[b] || nearShoulder[c])) continue;
    keep.push(a, b, c);
  }
  geo.setIndex(keep);
}
