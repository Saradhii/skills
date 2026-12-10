// Hand-placed skeleton for the Zerathyne mesh, which ships without one.
// Model space: character's right side = -x, front = +z, height roughly -1..1.
// Use `npm run dev` and open /rigview.html to see these joints over the mesh while editing.

export type Vec3 = readonly [number, number, number];

export const JOINTS = {
  hips:       [0.02, -0.06, 0.14],
  spine:      [0.02,  0.16, 0.17],
  chest:      [0.02,  0.38, 0.16],
  neck:       [0.02,  0.60, 0.13],
  head:       [0.02,  0.70, 0.14],
  headTop:    [0.02,  0.92, 0.12],

  R_shoulder: [-0.14, 0.52, 0.12],
  R_elbow:    [-0.21, 0.22, 0.00],
  R_wrist:    [-0.27, -0.06, 0.00],
  R_handEnd:  [-0.31, -0.19, -0.01],

  L_shoulder: [0.17, 0.52, 0.15],
  L_elbow:    [0.26, 0.22, 0.22],
  L_wrist:    [0.31, 0.00, 0.35],
  L_handEnd:  [0.32, -0.10, 0.38],

  // hair chain hanging behind the head
  hair0:      [0.02,  0.74,  0.02],
  hair1:      [0.02,  0.55, -0.14],
  hair2:      [0.02,  0.38, -0.26],
  hair3:      [0.02,  0.16, -0.38],

  R_hip:      [-0.06, -0.12, 0.14],
  R_knee:     [-0.04, -0.46, 0.20],
  R_ankle:    [0.01, -0.82, 0.16],
  R_toe:      [0.01, -0.98, 0.26],

  L_hip:      [0.10, -0.12, 0.12],
  L_knee:     [0.10, -0.45, 0.04],
  L_ankle:    [0.10, -0.76, -0.22],
  L_toe:      [0.10, -0.95, -0.13],
} as const satisfies Record<string, Vec3>;

export type Joint = keyof typeof JOINTS;
export type Side = 'R' | 'L';

/** Every joint's parent (null for the root). Each bone runs from its joint toward its child. */
export const PARENT: Record<Joint, Joint | null> = {
  hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', headTop: 'head',
  R_shoulder: 'chest', R_elbow: 'R_shoulder', R_wrist: 'R_elbow', R_handEnd: 'R_wrist',
  L_shoulder: 'chest', L_elbow: 'L_shoulder', L_wrist: 'L_elbow', L_handEnd: 'L_wrist',
  R_hip: 'hips', R_knee: 'R_hip', R_ankle: 'R_knee', R_toe: 'R_ankle',
  hair0: 'head', hair1: 'hair0', hair2: 'hair1', hair3: 'hair2',
  L_hip: 'hips', L_knee: 'L_hip', L_ankle: 'L_knee', L_toe: 'L_ankle',
};

/** Segments that carry skin weight: [bone, fromJoint, toJoint]. */
export const SEGMENTS: readonly (readonly [Joint, Joint, Joint])[] = [
  ['hips', 'hips', 'spine'],
  ['spine', 'spine', 'chest'],
  ['chest', 'chest', 'neck'],
  ['neck', 'neck', 'head'],
  ['head', 'head', 'headTop'],
  ['R_shoulder', 'R_shoulder', 'R_elbow'],
  ['R_elbow', 'R_elbow', 'R_wrist'],
  ['R_wrist', 'R_wrist', 'R_handEnd'],
  ['L_shoulder', 'L_shoulder', 'L_elbow'],
  ['L_elbow', 'L_elbow', 'L_wrist'],
  ['L_wrist', 'L_wrist', 'L_handEnd'],
  ['R_hip', 'R_hip', 'R_knee'],
  ['R_knee', 'R_knee', 'R_ankle'],
  ['R_ankle', 'R_ankle', 'R_toe'],
  ['L_hip', 'L_hip', 'L_knee'],
  ['L_knee', 'L_knee', 'L_ankle'],
  ['L_ankle', 'L_ankle', 'L_toe'],
  ['hair0', 'hair0', 'hair1'],
  ['hair1', 'hair1', 'hair2'],
  ['hair2', 'hair2', 'hair3'],
];

/**
 * Typical limb radius per bone. Distance is divided by this before weighting,
 * so thick parts (torso) win over thin ones (arms) near the body. Default 0.08.
 */
export const RADIUS: Partial<Record<Joint, number>> = {
  hips: 0.13, spine: 0.13, chest: 0.13, neck: 0.06, head: 0.11,
  R_shoulder: 0.055, R_elbow: 0.05, R_wrist: 0.045,
  L_shoulder: 0.055, L_elbow: 0.05, L_wrist: 0.045,
  R_hip: 0.085, R_knee: 0.065, R_ankle: 0.055,
  L_hip: 0.085, L_knee: 0.065, L_ankle: 0.055,
  hair0: 0.12, hair1: 0.12, hair2: 0.12,
};

/** Hard cut-off distance: a bone never influences vertices farther than this. */
export const CUTOFF: Partial<Record<Joint, number>> = {
  R_shoulder: 0.11, R_elbow: 0.07, R_wrist: 0.058,
  L_shoulder: 0.11, L_elbow: 0.07, L_wrist: 0.058,
};

/** Primary child of each limb bone; defines the rest direction that poses aim from. */
export const TIP = {
  R_shoulder: 'R_elbow', R_elbow: 'R_wrist', R_wrist: 'R_handEnd',
  L_shoulder: 'L_elbow', L_elbow: 'L_wrist', L_wrist: 'L_handEnd',
  R_hip: 'R_knee', R_knee: 'R_ankle', R_ankle: 'R_toe',
  L_hip: 'L_knee', L_knee: 'L_ankle', L_ankle: 'L_toe',
} as const satisfies Partial<Record<Joint, Joint>>;

export type LimbBone = keyof typeof TIP;
