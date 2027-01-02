import * as THREE from 'three';

/**
 * Reading Atlas — procedural 65-bone Mixamo animation rig (`readerRig.ts`).
 *
 * Drives the `mixamorig*` skeleton of both v4 readers (`reader_male.glb` 66
 * joints · `reader_female.glb` 65 joints) with a bespoke, silky procedural
 * animation engine — no baked `AnimationClip` required:
 *
 *   idle · walk · sit · read · wave · nod
 *
 * Design
 * ──────
 * • **Rest-relative local deltas.** At model load every mapped bone captures
 *   its local rest quaternion + its rest orientation in character space
 *   (model root axes: +X = reader's left, +Y = up, +Z = the way the reader
 *   faces). Each frame a pose is assembled as a rotation D in that character
 *   space (e.g. "swing the left thigh 24° forward") and converted to the
 *   bone's own local frame with  L = L_rest · (W_rest⁻¹ · D · W_rest).
 *   Because D is defined in character space and conjugated through the GLB's
 *   own bind orientation, the same pose numbers work identically on the male
 *   and the female mesh regardless of their different rest axes.
 * • **Axis sign conventions (verified against both GLBs):**
 *     rotation about +X  +  →  tilt "up" toward "forward"  (head pitch + = look down)
 *     rotation about +Y  +  →  turn toward the reader's left (yaw + = left)
 *     rotation about +Z  +  →  left side up (roll)
 *     thigh/arm forward flexion = rotation about −X, knee flexion = +X,
 *     ankle + = toe down, elbow flexion = −X, arm abduction = ±Z.
 * • **Grounded feet.** Hips height is solved every frame from the actual leg
 *   kinematics (thigh/shin lengths read from the rest skeleton) so the lowest
 *   sole point (heel or toe) stays on the floor in idle / walk, and the sit
 *   pose lowers the pelvis onto the seat while solving the thigh angle so the
 *   feet still rest on the marble.
 * • **State blending.** Channels (angles in radians, metres for the pelvis
 *   offset) are linearly mixed from the state weights the `ReaderCharacter`
 *   already smooths (`walkBlend`, `seatBlend`, `readBlend`) plus one-shot
 *   gesture envelopes, then written to the skeleton as quaternions.
 * • **AnimationMixer yield.** `weight` (0…1) slerps every delta from identity
 *   to the procedural pose, so when real clips are attached through
 *   `attachAnimationMixer()` the rig smoothly fades out and back without
 *   fighting the mixer.
 * • **prefers-reduced-motion.** Oscillation amplitudes (breathing, weight
 *   shift, head drift, stride swing, wave flick) are scaled to ~20 % so the
 *   reader holds a calm, still pose.
 */

export type ReaderGestureKind = 'wave' | 'nod';

/** One-shot gesture lengths (seconds). */
export const GESTURE_DURATION_S: Record<ReaderGestureKind, number> = { wave: 1.8, nod: 1.1 };

const AX = new THREE.Vector3(1, 0, 0);
const AY = new THREE.Vector3(0, 1, 0);
const AZ = new THREE.Vector3(0, 0, 1);

/** Breath cycle (matches the legacy whole-body breathing in `reader.ts`). */
const BREATH_PERIOD_S = 4.5;

const BONE_KEYS = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase'
] as const;

export type RigBoneKey = (typeof BONE_KEYS)[number];

/** Flat pose channel set — every value is a delta from the rest pose. */
export interface RigChannels {
  /* pelvis */
  hipsUp: number;
  hipsSide: number;
  hipsFwd: number;
  hipsPitch: number;
  hipsYaw: number;
  hipsRoll: number;
  /* breathing (chest rise, radians) */
  breath: number;
  /* spine chain (total across Spine / Spine1 / Spine2) */
  spinePitch: number;
  spineYaw: number;
  spineRoll: number;
  /* neck + head (split 40 / 60) */
  headPitch: number;
  headYaw: number;
  headRoll: number;
  /* clavicles */
  shUpL: number;
  shUpR: number;
  /* left arm */
  armOutL: number;
  armFwdL: number;
  armTwistL: number;
  elbowL: number;
  foreTwistL: number;
  wristPitchL: number;
  wristSideL: number;
  /* right arm */
  armOutR: number;
  armFwdR: number;
  armTwistR: number;
  elbowR: number;
  foreTwistR: number;
  wristPitchR: number;
  wristSideR: number;
  /* left leg */
  legFwdL: number;
  legOutL: number;
  legTwistL: number;
  kneeL: number;
  ankleL: number;
  toeL: number;
  /* right leg */
  legFwdR: number;
  legOutR: number;
  legTwistR: number;
  kneeR: number;
  ankleR: number;
  toeR: number;
}

const CHANNEL_KEYS: Array<keyof RigChannels> = [
  'hipsUp',
  'hipsSide',
  'hipsFwd',
  'hipsPitch',
  'hipsYaw',
  'hipsRoll',
  'breath',
  'spinePitch',
  'spineYaw',
  'spineRoll',
  'headPitch',
  'headYaw',
  'headRoll',
  'shUpL',
  'shUpR',
  'armOutL',
  'armFwdL',
  'armTwistL',
  'elbowL',
  'foreTwistL',
  'wristPitchL',
  'wristSideL',
  'armOutR',
  'armFwdR',
  'armTwistR',
  'elbowR',
  'foreTwistR',
  'wristPitchR',
  'wristSideR',
  'legFwdL',
  'legOutL',
  'legTwistL',
  'kneeL',
  'ankleL',
  'toeL',
  'legFwdR',
  'legOutR',
  'legTwistR',
  'kneeR',
  'ankleR',
  'toeR'
];

/** Channels that the seated / reading overlay replaces on the upper body. */
const UPPER_KEYS: Array<keyof RigChannels> = [
  'spinePitch',
  'spineYaw',
  'spineRoll',
  'headPitch',
  'headYaw',
  'headRoll',
  'shUpL',
  'shUpR',
  'armOutL',
  'armFwdL',
  'armTwistL',
  'elbowL',
  'foreTwistL',
  'wristPitchL',
  'wristSideL',
  'armOutR',
  'armFwdR',
  'armTwistR',
  'elbowR',
  'foreTwistR',
  'wristPitchR',
  'wristSideR'
];

const RIGHT_ARM_KEYS: Array<keyof RigChannels> = [
  'shUpR',
  'armOutR',
  'armFwdR',
  'armTwistR',
  'elbowR',
  'foreTwistR',
  'wristPitchR',
  'wristSideR'
];


/** Per-frame inputs (all weights are already smoothed by `ReaderCharacter`). */
export interface ReaderRigFrame {
  /** Scene elapsed seconds (drives breathing / idle drift). */
  time: number;
  reducedMotion: boolean;
  walkBlend: number;
  seatBlend: number;
  readBlend: number;
  seatHeight: number;
  stridePhase: number;
  gesture: ReaderGestureKind | null;
  /** Seconds since the active gesture started. */
  gestureT: number;
  /** Procedural weight 1 → 0 while a real AnimationMixer clip drives the rig. */
  weight: number;
}

/** Joint readout for QA / debug (`window.__readingAtlas.readerInfo().rig`). */
export interface ReaderRigDebug {
  /** Mapped bones found on the loaded GLB (22 expected). */
  mapped: number;
  weight: number;
  gesture: ReaderGestureKind | null;
  gestureT: number;
  /** Metres above the floor in character space (heel/toe sole points). */
  soleY: { leftHeel: number; leftToe: number; rightHeel: number; rightToe: number };
  joints: {
    hips: [number, number, number];
    head: [number, number, number];
    leftHand: [number, number, number];
    rightHand: [number, number, number];
    leftFoot: [number, number, number];
    rightFoot: [number, number, number];
    leftKnee: [number, number, number];
    rightKnee: [number, number, number];
  };
  /** Head bone drop versus the rest pose (m, negative when seated). */
  headDrop: number;
  rest: {
    armOutDeg: { left: number; right: number };
    hipsY: number;
    hipJointY: number;
    thighLen: number;
    shinLen: number;
    ankleY: number;
  };
}

const RAD2DEG = 180 / Math.PI;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function emptyChannels(): RigChannels {
  const ch = {} as Record<keyof RigChannels, number>;
  for (const k of CHANNEL_KEYS) ch[k] = 0;
  return ch as unknown as RigChannels;
}

/** dst = Σ weight_i · src_i (weights need not sum to 1; hipsUp is handled separately). */
function mixInto(dst: RigChannels, parts: Array<[RigChannels, number]>, keys: Array<keyof RigChannels> = CHANNEL_KEYS): void {
  for (const k of keys) {
    let sum = 0;
    for (const [src, w] of parts) sum += src[k] * w;
    dst[k] = sum;
  }
}

/** dst = lerp(dst, src, t) for the listed keys. */
function lerpInto(dst: RigChannels, src: RigChannels, t: number, keys: Array<keyof RigChannels>): void {
  for (const k of keys) dst[k] = dst[k] + (src[k] - dst[k]) * t;
}

/** Mixamo joint names arrive either raw (`mixamorig:Hips`) or sanitised (`mixamorigHips`). */
function boneKeyOf(rawName: string): RigBoneKey | null {
  const name = rawName.replace(/^mixamorig:?/, '');
  for (const k of BONE_KEYS) if (name === k) return k;
  return null;
}

/**
 * Wave gesture envelope over its 1.8 s life: quick rise, easy hold, soft drop.
 * Returns 0 outside a wave.
 */
function waveEnvelope(t: number): number {
  const dur = GESTURE_DURATION_S.wave;
  if (t < 0 || t >= dur) return 0;
  const rise = smoothstep(0, 0.3, t);
  const fall = 1 - smoothstep(dur - 0.42, dur, t);
  return rise * fall;
}

/** Two calm nods over 1.1 s: peaks at ~0.28 s and ~0.83 s. */
function nodAmount(t: number): number {
  const dur = GESTURE_DURATION_S.nod;
  if (t < 0 || t >= dur) return 0;
  const p = t / dur;
  const s = Math.sin(Math.PI * 2 * p);
  const pulse = s * s; // two full peaks at p = 0.25 and p = 0.75, zero at 0 / 0.5 / 1
  const ramp = Math.min(1, t / 0.1, (dur - t) / 0.16);
  return pulse * clamp01(ramp);
}

/**
 * The procedural rig. One instance per loaded GLB; `ReaderCharacter` owns it
 * and calls `update()` each frame before rendering.
 */
export class ReaderRig {
  readonly ready: boolean;
  /** Number of mapped `mixamorig*` bones captured. */
  readonly mapped: number;

  private readonly root: THREE.Object3D;
  private readonly parentSpace: THREE.Object3D;
  private readonly bones = {} as Record<RigBoneKey, THREE.Bone>;
  private readonly restLocal = {} as Record<RigBoneKey, THREE.Quaternion>;
  private readonly restWorld = {} as Record<RigBoneKey, THREE.Quaternion>;
  private readonly invRestWorld = {} as Record<RigBoneKey, THREE.Quaternion>;
  private readonly restPos = {} as Record<RigBoneKey, THREE.Vector3>;
  private readonly twistAxis = {} as Record<RigBoneKey, THREE.Vector3>;
  private readonly restHipsPos = new THREE.Vector3();
  private readonly hipsParentInvLinear = new THREE.Matrix4();

  /* rest skeleton measurements (metres in character space) */
  /** Hips bone (pelvis) rest height. */
  private readonly restHipsY: number = 0;
  /** Hip joint (UpLeg) rest height — the pivot the legs hang from. */
  private readonly hipJointY: number = 0;
  private readonly ankleRestY: number = 0;
  private readonly thighVec = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  private readonly shinVec = { left: new THREE.Vector3(), right: new THREE.Vector3() };
  private readonly armRestOut = { left: 0, right: 0 };
  private readonly restHeadY: number = 0;

  /* foot sole probe points relative to the ankle joint (rest pose) */
  private readonly heelPoint = new THREE.Vector3(0, 0, -0.045);
  private readonly toePoint = new THREE.Vector3(0, 0, 0.118);

  /* channel buffers */
  private readonly chIdle = emptyChannels();
  private readonly chWalk = emptyChannels();
  private readonly chSit = emptyChannels();
  private readonly chRead = emptyChannels();
  private readonly chWave = emptyChannels();
  private readonly chAcc = emptyChannels();
  private sitHipsOffset = 0;

  /* scratch */
  private readonly delta = new THREE.Quaternion();
  private readonly qTmp = new THREE.Quaternion();
  private readonly qThigh = new THREE.Quaternion();
  private readonly qChild = new THREE.Quaternion();
  private readonly qChild2 = new THREE.Quaternion();
  private readonly qRoot = new THREE.Quaternion();
  private readonly vTmp = new THREE.Vector3();
  private readonly vTmp2 = new THREE.Vector3();
  private readonly vKnee = new THREE.Vector3();
  private readonly vAnkle = new THREE.Vector3();
  private readonly vSole = new THREE.Vector3();

  /* last applied frame (debug) */
  private lastWeight = 0;
  private lastGesture: ReaderGestureKind | null = null;
  private lastGestureT = 0;

  constructor(model: THREE.Object3D) {
    this.root = model;
    this.parentSpace = model.parent ?? model;

    const found = new Map<RigBoneKey, THREE.Bone>();
    model.traverse((obj) => {
      const bone = obj as THREE.Bone;
      if (!bone.isBone) return;
      const key = boneKeyOf(bone.name || '');
      if (key && !found.has(key)) found.set(key, bone);
    });

    model.updateMatrixWorld(true);
    const modelWorldQ = model.getWorldQuaternion(new THREE.Quaternion());
    const invModelQ = modelWorldQ.clone().invert();

    for (const key of BONE_KEYS) {
      const bone = found.get(key);
      if (bone) {
        this.bones[key] = bone;
        this.restLocal[key] = bone.quaternion.clone();
        const w = invModelQ.clone().multiply(bone.getWorldQuaternion(new THREE.Quaternion())).normalize();
        this.restWorld[key] = w;
        this.invRestWorld[key] = w.clone().invert();
        this.restPos[key] = bone.getWorldPosition(new THREE.Vector3());
        this.parentSpace.worldToLocal(this.restPos[key]);
      }
    }
    this.mapped = found.size;
    this.ready = BONE_KEYS.every((k) => found.has(k));
    if (!this.ready) return;

    // Hips position delta lives in the Hips parent's local space: map a world
    // (metre) delta through the inverse linear transform of the parent's world matrix.
    const hipsParent = this.bones.Hips.parent;
    this.restHipsPos.copy(this.bones.Hips.position);
    const invLinear = new THREE.Matrix4().copy(hipsParent?.matrixWorld ?? model.matrixWorld).invert();
    invLinear.setPosition(0, 0, 0);
    this.hipsParentInvLinear.copy(invLinear);

    // Rest skeleton measurements.
    this.restHipsY = this.restPos.Hips.y;
    this.hipJointY = this.restPos.LeftUpLeg.y;
    this.ankleRestY = this.restPos.LeftFoot.y;
    this.restHeadY = this.restPos.Head.y;
    this.thighVec.left.copy(this.restPos.LeftLeg).sub(this.restPos.LeftUpLeg);
    this.thighVec.right.copy(this.restPos.RightLeg).sub(this.restPos.RightUpLeg);
    this.shinVec.left.copy(this.restPos.LeftFoot).sub(this.restPos.LeftLeg);
    this.shinVec.right.copy(this.restPos.RightFoot).sub(this.restPos.RightLeg);

    // Twist axes = the bone's own rest direction (local +Y along the limb).
    this.twistAxis.LeftArm = this.restPos.LeftForeArm.clone().sub(this.restPos.LeftArm).normalize();
    this.twistAxis.RightArm = this.restPos.RightForeArm.clone().sub(this.restPos.RightArm).normalize();
    this.twistAxis.LeftForeArm = this.restPos.LeftHand.clone().sub(this.restPos.LeftForeArm).normalize();
    this.twistAxis.RightForeArm = this.restPos.RightHand.clone().sub(this.restPos.RightForeArm).normalize();
    this.twistAxis.LeftUpLeg = this.thighVec.left.clone().normalize();
    this.twistAxis.RightUpLeg = this.thighVec.right.clone().normalize();
    this.twistAxis.LeftLeg = this.shinVec.left.clone().normalize();
    this.twistAxis.RightLeg = this.shinVec.right.clone().normalize();

    // Rest arm abduction (angle from straight-down, in the frontal plane).
    const armDirL = this.restPos.LeftForeArm.clone().sub(this.restPos.LeftArm);
    const armDirR = this.restPos.RightForeArm.clone().sub(this.restPos.RightArm);
    this.armRestOut.left = Math.atan2(armDirL.x, -armDirL.y);
    this.armRestOut.right = Math.atan2(-armDirR.x, -armDirR.y);

    this.heelPoint.y = -this.ankleRestY;
    this.toePoint.y = -this.ankleRestY;
  }

  /* ------------------------------------------------------------------ */
  /* Channel → bone deltas                                               */
  /* ------------------------------------------------------------------ */

  private push(axis: THREE.Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-5) return;
    this.qTmp.setFromAxisAngle(axis, angle);
    this.delta.premultiply(this.qTmp);
  }

  /** L = L_rest · (W_rest⁻¹ · D · W_rest), with D slerped from identity by `weight`. */
  private commit(key: RigBoneKey, weight: number): void {
    const bone = this.bones[key];
    if (weight < 0.999) {
      this.qTmp.identity();
      this.delta.slerp(this.qTmp, 1 - weight);
    }
    this.qTmp.copy(this.invRestWorld[key]).multiply(this.delta).multiply(this.restWorld[key]);
    bone.quaternion.copy(this.restLocal[key]).multiply(this.qTmp);
  }

  /** Restore every mapped bone to its loaded rest pose. */
  resetToRest(): void {
    if (!this.ready) return;
    for (const key of BONE_KEYS) {
      this.bones[key].quaternion.copy(this.restLocal[key]);
    }
    this.bones.Hips.position.copy(this.restHipsPos);
  }

  private applyChannels(ch: RigChannels, weight: number): void {
    /* ---- pelvis ---- */
    this.delta.identity();
    this.push(AX, ch.hipsPitch);
    this.push(AY, ch.hipsYaw);
    this.push(AZ, ch.hipsRoll);
    this.commit('Hips', weight);

    this.root.getWorldQuaternion(this.qRoot);
    this.vTmp.set(ch.hipsSide * weight, ch.hipsUp * weight, ch.hipsFwd * weight);
    this.vTmp.applyQuaternion(this.qRoot).applyMatrix4(this.hipsParentInvLinear);
    this.bones.Hips.position.copy(this.restHipsPos).add(this.vTmp);

    /* ---- spine chain (breath lifts Spine1/Spine2 into a soft chest rise) ---- */
    const breath = ch.breath;
    this.delta.identity();
    this.push(AX, ch.spinePitch * 0.33);
    this.push(AY, ch.spineYaw * 0.3);
    this.push(AZ, ch.spineRoll * 0.35);
    this.commit('Spine', weight);

    this.delta.identity();
    this.push(AX, ch.spinePitch * 0.34 - breath * 0.45);
    this.push(AY, ch.spineYaw * 0.35);
    this.push(AZ, ch.spineRoll * 0.35);
    this.commit('Spine1', weight);

    this.delta.identity();
    this.push(AX, ch.spinePitch * 0.33 - breath * 0.55);
    this.push(AY, ch.spineYaw * 0.35);
    this.push(AZ, ch.spineRoll * 0.3);
    this.commit('Spine2', weight);

    /* ---- neck + head (40 / 60 split) ---- */
    this.delta.identity();
    this.push(AX, ch.headPitch * 0.4);
    this.push(AY, ch.headYaw * 0.4);
    this.push(AZ, ch.headRoll * 0.35);
    this.commit('Neck', weight);

    this.delta.identity();
    this.push(AX, ch.headPitch * 0.6);
    this.push(AY, ch.headYaw * 0.6);
    this.push(AZ, ch.headRoll * 0.65);
    this.commit('Head', weight);

    /* ---- arms ---- */
    this.applyArm('left', weight, ch);
    this.applyArm('right', weight, ch);

    /* ---- legs ---- */
    this.applyLeg('left', weight, ch);
    this.applyLeg('right', weight, ch);
  }

  private applyArm(side: 'left' | 'right', weight: number, ch: RigChannels): void {
    const L = side === 'left';
    const sign = L ? 1 : -1;
    const shoulder: RigBoneKey = L ? 'LeftShoulder' : 'RightShoulder';
    const arm: RigBoneKey = L ? 'LeftArm' : 'RightArm';
    const fore: RigBoneKey = L ? 'LeftForeArm' : 'RightForeArm';
    const hand: RigBoneKey = L ? 'LeftHand' : 'RightHand';

    const up = (L ? ch.shUpL : ch.shUpR) + ch.breath * 0.8;
    this.delta.identity();
    this.push(AZ, sign * up);
    this.commit(shoulder, weight);

    // Chronological character-space steps: swing forward → twist about the
    // humerus → abduct out to the side.
    this.delta.identity();
    this.push(AX, -(L ? ch.armFwdL : ch.armFwdR));
    this.push(this.twistAxis[arm], L ? ch.armTwistL : ch.armTwistR);
    this.push(AZ, sign * (L ? ch.armOutL : ch.armOutR));
    this.commit(arm, weight);

    this.delta.identity();
    this.push(AX, -(L ? ch.elbowL : ch.elbowR));
    this.push(this.twistAxis[fore], L ? ch.foreTwistL : ch.foreTwistR);
    this.commit(fore, weight);

    this.delta.identity();
    this.push(AX, -(L ? ch.wristPitchL : ch.wristPitchR));
    this.push(AZ, sign * (L ? ch.wristSideL : ch.wristSideR));
    this.commit(hand, weight);
  }

  private applyLeg(side: 'left' | 'right', weight: number, ch: RigChannels): void {
    const L = side === 'left';
    const sign = L ? 1 : -1;
    const thigh: RigBoneKey = L ? 'LeftUpLeg' : 'RightUpLeg';
    const shin: RigBoneKey = L ? 'LeftLeg' : 'RightLeg';
    const foot: RigBoneKey = L ? 'LeftFoot' : 'RightFoot';
    const toe: RigBoneKey = L ? 'LeftToeBase' : 'RightToeBase';

    this.delta.identity();
    this.push(AX, -(L ? ch.legFwdL : ch.legFwdR));
    this.push(this.twistAxis[thigh], L ? ch.legTwistL : ch.legTwistR);
    this.push(AZ, sign * (L ? ch.legOutL : ch.legOutR));
    this.commit(thigh, weight);

    this.delta.identity();
    this.push(AX, L ? ch.kneeL : ch.kneeR);
    this.commit(shin, weight);

    this.delta.identity();
    this.push(AX, L ? ch.ankleL : ch.ankleR);
    this.commit(foot, weight);

    this.delta.identity();
    this.push(AX, L ? ch.toeL : ch.toeR);
    this.commit(toe, weight);
  }

  /* ------------------------------------------------------------------ */
  /* Leg kinematics (used for foot grounding and the sit height solve)   */
  /* ------------------------------------------------------------------ */

  /** Character-space delta of the thigh (same composition as `applyLeg`). */
  private thighDelta(out: THREE.Quaternion, side: 'left' | 'right', c: { fwd: number; out: number; twist: number }): void {
    const L = side === 'left';
    const sign = L ? 1 : -1;
    const axis = this.twistAxis[L ? 'LeftUpLeg' : 'RightUpLeg'];
    // Chronological: swing forward → twist about the femur → abduct out.
    out.setFromAxisAngle(AX, -c.fwd);
    out.premultiply(this.qTmp.setFromAxisAngle(axis, c.twist));
    out.premultiply(this.qTmp.setFromAxisAngle(AZ, sign * c.out));
  }

  /**
   * Lowest sole point (heel / toe) height above the floor for one leg with the
   * pelvis at its rest height. Positive = floating, negative = under the floor.
   */
  private soleHeight(side: 'left' | 'right', c: { fwd: number; out: number; twist: number; knee: number; ankle: number }): { heel: number; toe: number } {
    const L = side === 'left';
    const thighVec = L ? this.thighVec.left : this.thighVec.right;
    const shinVec = L ? this.shinVec.left : this.shinVec.right;
    this.thighDelta(this.qThigh, side, c);
    // knee = hip joint + D_thigh · v_thigh
    this.vKnee.copy(thighVec).applyQuaternion(this.qThigh);
    // shin world delta = D_thigh · Rx(+knee)
    this.qChild.setFromAxisAngle(AX, c.knee).premultiply(this.qThigh);
    this.vAnkle.copy(shinVec).applyQuaternion(this.qChild).add(this.vKnee);
    // foot world delta = shin delta · Rx(+ankle)
    this.qChild2.setFromAxisAngle(AX, c.ankle).premultiply(this.qChild);

    const baseY = this.hipJointY + this.vAnkle.y;
    this.vSole.copy(this.heelPoint).applyQuaternion(this.qChild2);
    const heel = baseY + this.vSole.y;
    this.vSole.copy(this.toePoint).applyQuaternion(this.qChild2);
    const toe = baseY + this.vSole.y;
    return { heel, toe };
  }

  /** Hips vertical offset that puts the lowest sole on the floor (≤ 0). */
  private groundOffset(ch: RigChannels): number {
    const l = this.soleHeight('left', { fwd: ch.legFwdL, out: ch.legOutL, twist: ch.legTwistL, knee: ch.kneeL, ankle: ch.ankleL });
    const r = this.soleHeight('right', { fwd: ch.legFwdR, out: ch.legOutR, twist: ch.legTwistR, knee: ch.kneeR, ankle: ch.ankleR });
    const min = Math.min(l.heel, l.toe, r.heel, r.toe);
    return -min;
  }

  /* ------------------------------------------------------------------ */
  /* State pose builders                                                 */
  /* ------------------------------------------------------------------ */

  /** Relaxed standing posture: arms lowered beside the torso, gentle breath. */
  private buildIdle(t: number, motion: number, ch: RigChannels): void {
    for (const k of CHANNEL_KEYS) ch[k] = 0;

    const br = Math.sin((Math.PI * 2 * t) / BREATH_PERIOD_S) * motion;
    const shift = Math.sin((Math.PI * 2 * t) / 11.3 + 0.4) * motion;
    const drift = Math.sin((Math.PI * 2 * t) / 16.1) * motion;
    const gaze = Math.sin((Math.PI * 2 * t) / 13.7 + 0.9) * motion;

    ch.breath = 0.020 * br;
    ch.hipsSide = 0.007 * shift;
    ch.hipsRoll = 0.011 * shift;
    ch.hipsYaw = 0.008 * Math.sin((Math.PI * 2 * t) / 15.9) * motion;
    ch.spinePitch = 0.022;
    ch.spineRoll = -0.010 * shift;
    ch.spineYaw = 0.004 * drift;
    ch.headPitch = 0.012 + 0.012 * gaze;
    ch.headYaw = 0.05 * drift;
    ch.headRoll = 0.010 * Math.sin((Math.PI * 2 * t) / 9.4) * motion;

    ch.shUpL = -0.02;
    ch.shUpR = -0.02;
    // Arms: drop from the rest A-pose to ~10° beside the torso, elbows softly bent.
    // (Twist is mirrored: + on the left / − on the right turns both arms inward.)
    const idleOut = 0.19;
    ch.armOutL = idleOut - this.armRestOut.left;
    ch.armOutR = idleOut - this.armRestOut.right;
    ch.armFwdL = 0.05;
    ch.armFwdR = 0.05;
    ch.armTwistL = 0.05;
    ch.armTwistR = -0.05;
    ch.elbowL = 0.16;
    ch.elbowR = 0.16;
    ch.foreTwistL = 0.0;
    ch.foreTwistR = 0.0;

    // Feet planted, soft knees.
    ch.legFwdL = 0.015;
    ch.legFwdR = 0.015;
    ch.legOutL = -0.01;
    ch.legOutR = -0.01;
    ch.kneeL = 0.025;
    ch.kneeR = 0.025;
    ch.ankleL = ch.legFwdL - ch.kneeL;
    ch.ankleR = ch.legFwdR - ch.kneeR;
  }

  /** Calm library walk: alternating gait synced to `stridePhase`, opposite arms. */
  private buildWalk(phase: number, motion: number, ch: RigChannels): void {
    for (const k of CHANNEL_KEYS) ch[k] = 0;

    const thighAmp = 0.40 * motion;
    const kneeAmp = 0.80 * motion;
    const armAmp = 0.34 * motion;
    const idleOut = 0.15;

    for (const side of ['left', 'right'] as const) {
      const L = side === 'left';
      const p = phase + (L ? 0 : Math.PI);
      const s = Math.sin(p);
      const c = Math.cos(p);

      const fwd = 0.04 + thighAmp * s;
      const swing = Math.max(0, c); // 0 in stance → 1 at mid-swing
      const knee = 0.07 + kneeAmp * Math.pow(swing, 1.5);
      const flat = fwd - knee; // ankle that keeps the sole parallel to the floor
      const heelStrike = -0.15 * Math.pow(Math.max(0, s), 2);
      const toeOff = 0.42 * Math.pow(Math.max(0, -s), 2) * (1 - swing);
      const stanceAnkle = Math.min(0.85, Math.max(-0.5, flat + heelStrike + toeOff));
      const ankle = lerp(stanceAnkle, 0.2 * motion, Math.pow(swing, 1.3));

      if (L) {
        ch.legFwdL = fwd;
        ch.kneeL = knee;
        ch.ankleL = ankle;
        ch.legOutL = 0.0;
        ch.toeL = c > 0 ? 0 : 0;
      } else {
        ch.legFwdR = fwd;
        ch.kneeR = knee;
        ch.ankleR = ankle;
        ch.legOutR = 0.0;
        ch.toeR = c > 0 ? 0 : 0;
      }
    }

    // Pelvis: counter-twist opposite the leading leg, slight forward lean.
    ch.hipsYaw = -0.10 * motion * Math.sin(phase);
    ch.hipsRoll = -0.03 * motion * Math.cos(phase);
    ch.hipsSide = 0.012 * motion * Math.sin(phase - Math.PI / 2);
    ch.hipsPitch = 0.03;

    // Spine + shoulders counter-rotate; head keeps looking forward.
    ch.spinePitch = 0.05;
    ch.spineYaw = 0.15 * motion * Math.sin(phase);
    ch.spineRoll = 0.035 * motion * Math.cos(phase);
    ch.headYaw = -0.05 * motion * Math.sin(phase);
    ch.headPitch = 0.015;
    ch.headRoll = -0.015 * motion * Math.cos(phase);

    // Arms swing opposite to the same-side leg.
    const armOutlet = idleOut - this.armRestOut.left;
    const armOutRet = idleOut - this.armRestOut.right;
    ch.armOutL = armOutlet;
    ch.armOutR = armOutRet;
    ch.armFwdL = 0.05 - armAmp * Math.sin(phase);
    ch.armFwdR = 0.05 + armAmp * Math.sin(phase);
    ch.armTwistL = 0.05;
    ch.armTwistR = -0.05;
    // Elbow bends more on the forward swing.
    ch.elbowL = 0.24 + 0.28 * Math.max(0, -Math.sin(phase)) * motion;
    ch.elbowR = 0.24 + 0.28 * Math.max(0, Math.sin(phase)) * motion;
    ch.shUpL = -0.02;
    ch.shUpR = -0.02;

    ch.breath = 0.012 * Math.sin((Math.PI * 2 * phase) / (Math.PI * 2) + 0.6) * motion;
  }

  /** Seated: pelvis lowered onto the seat, thighs forward, shins down, hands on lap. */
  private buildSit(seatHeight: number, ch: RigChannels): void {
    for (const k of CHANNEL_KEYS) ch[k] = 0;

    // Hip joint sits a few centimetres above the seat surface.
    const hipTarget = Math.min(this.hipJointY - 0.05, seatHeight + 0.085);
    this.sitHipsOffset = hipTarget - this.hipJointY;

    const legOut = 0.07;
    // Solve the thigh flexion so that, with vertical shins (knee = thigh), the
    // soles rest exactly on the floor at this pelvis height. The sole rises
    // monotonically with the thigh angle, so a plain bisection converges.
    let lo = 0;
    let hi = 1.62;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) * 0.5;
      const sole = this.soleHeight('left', { fwd: mid, out: legOut, twist: 0, knee: mid, ankle: 0 });
      const height = Math.min(sole.heel, sole.toe) + this.sitHipsOffset;
      if (height < 0) lo = mid;
      else hi = mid;
    }
    const thigh = Math.min(1.62, Math.max(0.12, (lo + hi) * 0.5));
    const footYaw = 0.0;

    ch.legFwdL = thigh;
    ch.legFwdR = thigh;
    ch.legOutL = legOut;
    ch.legOutR = legOut;
    ch.legTwistL = footYaw;
    ch.legTwistR = footYaw;
    ch.kneeL = thigh;
    ch.kneeR = thigh;
    ch.ankleL = 0;
    ch.ankleR = 0;

    ch.hipsPitch = -0.06;
    ch.spinePitch = 0.09;
    ch.headPitch = 0.02;

    // Hands resting on the lap: elbows tucked in, forearms angled onto the thighs.
    const idleOut = 0.175;
    ch.armOutL = idleOut - this.armRestOut.left;
    ch.armOutR = idleOut - this.armRestOut.right;
    ch.armFwdL = 0.28;
    ch.armFwdR = 0.28;
    ch.armTwistL = 0.50;
    ch.armTwistR = -0.50;
    ch.elbowL = 0.52;
    ch.elbowR = 0.52;
    ch.shUpL = -0.02;
    ch.shUpR = -0.02;
  }

  /** Reading overlay (upper body): soft downward gaze, forearms raised as if holding a book. */
  private buildRead(motion: number, t: number, ch: RigChannels): void {
    for (const k of CHANNEL_KEYS) ch[k] = 0;

    const scan = Math.sin((Math.PI * 2 * t) / 6.7) * motion;
    ch.spinePitch = 0.12;
    ch.headPitch = 0.33 + 0.012 * scan; // ≈ 19° downward gaze across neck + head
    ch.headYaw = 0.02 * scan;
    ch.headRoll = 0.01 * Math.sin((Math.PI * 2 * t) / 8.3) * motion;

    // Forearms lifted calm and forward, hands meeting as if cradling a book.
    const idleOut = 0.175;
    ch.shUpL = -0.02;
    ch.shUpR = -0.02;
    ch.armOutL = idleOut - this.armRestOut.left;
    ch.armOutR = idleOut - this.armRestOut.right;
    ch.armFwdL = 0.30;
    ch.armFwdR = 0.30;
    ch.armTwistL = 0.58;
    ch.armTwistR = -0.58;
    ch.elbowL = 1.18;
    ch.elbowR = 1.18;
    ch.foreTwistL = 0.0;
    ch.foreTwistR = 0.0;
  }

  /** Wave gesture: right arm raises, forearm upright, hand sways side to side. */
  private buildWave(gestureT: number, motion: number, ch: RigChannels): void {
    for (const k of CHANNEL_KEYS) ch[k] = 0;
    // ~1.9 Hz flick of the raised forearm.
    const swing = Math.sin((Math.PI * 2 * gestureT) / 0.54 + 0.4) * motion;

    // Arm wave: raise to ~95° beside the head, then sway the hand side to side.
    ch.shUpR = 0.22;
    ch.armOutR = 1.66 - this.armRestOut.right + 0.26 * swing;
    ch.armFwdR = 0.16;
    ch.armTwistR = 0.05 + 0.06 * swing;
    ch.elbowR = 1.95 + 0.05 * swing;
    ch.foreTwistR = 0.12 * swing;
    ch.wristPitchR = 0.0;
    ch.wristSideR = 0.10 * swing;

    ch.spineYaw = -0.06;
    ch.spineRoll = 0.03;
    ch.headYaw = -0.10;
    ch.headRoll = 0.04;
    ch.headPitch = -0.02;
  }

  /* ------------------------------------------------------------------ */
  /* Frame update                                                        */
  /* ------------------------------------------------------------------ */

  update(frame: ReaderRigFrame): void {
    if (!this.ready) return;
    const motion = frame.reducedMotion ? 0.2 : 1;
    const t = frame.time;

    this.buildIdle(t, motion, this.chIdle);
    this.buildWalk(frame.stridePhase, motion, this.chWalk);
    this.buildSit(frame.seatHeight, this.chSit);

    const wWalk = clamp01(frame.walkBlend);
    const wSeat = clamp01(frame.seatBlend) * (1 - wWalk);
    const wIdle = Math.max(0, 1 - wWalk - wSeat);
    const wRead = clamp01(frame.readBlend);

    mixInto(this.chAcc, [
      [this.chIdle, wIdle],
      [this.chWalk, wWalk],
      [this.chSit, wSeat]
    ]);

    // Reading overlay replaces the upper body (works seated or standing).
    if (wRead > 0.001) {
      this.buildRead(motion, t, this.chRead);
      // Keep the breathing modulation alive under the overlay.
      this.chRead.breath = 0.018 * Math.sin((Math.PI * 2 * t) / BREATH_PERIOD_S) * motion;
      lerpInto(this.chAcc, this.chRead, wRead, UPPER_KEYS);
    }

    // One-shot gestures layer over the base pose.
    this.lastGesture = frame.gesture;
    this.lastGestureT = frame.gestureT;
    if (frame.gesture === 'wave') {
      const env = waveEnvelope(frame.gestureT);
      if (env > 0.001) {
        this.buildWave(frame.gestureT, motion, this.chWave);
        lerpInto(this.chAcc, this.chWave, env, RIGHT_ARM_KEYS);
        this.chAcc.spineYaw += this.chWave.spineYaw * env;
        this.chAcc.spineRoll += this.chWave.spineRoll * env;
        this.chAcc.headYaw += this.chWave.headYaw * env;
        this.chAcc.headRoll += this.chWave.headRoll * env;
        this.chAcc.headPitch += this.chWave.headPitch * env;
      }
    } else if (frame.gesture === 'nod') {
      const amount = nodAmount(frame.gestureT) * (frame.reducedMotion ? 0.35 : 1);
      this.chAcc.headPitch += 0.36 * amount;
      this.chAcc.spinePitch += 0.045 * amount;
    }

    // Feet stay grounded in idle / walk; the sit pose pins the pelvis to the seat.
    const ground = this.groundOffset(this.chAcc);
    this.chAcc.hipsUp = lerp(ground, this.sitHipsOffset, wSeat);

    this.lastWeight = frame.weight;
    if (frame.weight <= 0.002) return;
    this.applyChannels(this.chAcc, clamp01(frame.weight));
  }

  /** Head bone drop relative to the rest pose (metres, negative when seated). */
  getHeadDrop(): number {
    if (!this.ready) return 0;
    const p = this.bones.Head.getWorldPosition(this.vTmp);
    this.parentSpace.worldToLocal(p);
    return p.y - this.restHeadY;
  }

  /** Full joint readout for QA — model-space metres, y = 0 is the marble floor. */
  getDebug(): ReaderRigDebug {
    const joint = (key: RigBoneKey): [number, number, number] => {
      if (!this.ready) return [0, 0, 0];
      const p = this.bones[key].getWorldPosition(this.vTmp2);
      this.parentSpace.worldToLocal(p);
      return [Number(p.x.toFixed(3)), Number(p.y.toFixed(3)), Number(p.z.toFixed(3))];
    };
    let soleY = { leftHeel: 0, leftToe: 0, rightHeel: 0, rightToe: 0 };
    if (this.ready) {
      const l = this.soleHeight('left', { fwd: this.chAcc.legFwdL, out: this.chAcc.legOutL, twist: this.chAcc.legTwistL, knee: this.chAcc.kneeL, ankle: this.chAcc.ankleL });
      const r = this.soleHeight('right', { fwd: this.chAcc.legFwdR, out: this.chAcc.legOutR, twist: this.chAcc.legTwistR, knee: this.chAcc.kneeR, ankle: this.chAcc.ankleR });
      const up = this.chAcc.hipsUp;
      soleY = {
        leftHeel: Number((l.heel + up).toFixed(4)),
        leftToe: Number((l.toe + up).toFixed(4)),
        rightHeel: Number((r.heel + up).toFixed(4)),
        rightToe: Number((r.toe + up).toFixed(4))
      };
    }
    return {
      mapped: this.mapped,
      weight: Number(this.lastWeight.toFixed(3)),
      gesture: this.lastGesture,
      gestureT: Number(this.lastGestureT.toFixed(2)),
      soleY,
      joints: {
        hips: joint('Hips'),
        head: joint('Head'),
        leftHand: joint('LeftHand'),
        rightHand: joint('RightHand'),
        leftFoot: joint('LeftFoot'),
        rightFoot: joint('RightFoot'),
        leftKnee: joint('LeftLeg'),
        rightKnee: joint('RightLeg')
      },
      headDrop: Number(this.getHeadDrop().toFixed(3)),
      rest: {
        armOutDeg: {
          left: Number((this.armRestOut.left * RAD2DEG).toFixed(1)),
          right: Number((this.armRestOut.right * RAD2DEG).toFixed(1))
        },
        hipsY: Number(this.restHipsY.toFixed(4)),
        hipJointY: Number(this.hipJointY.toFixed(4)),
        thighLen: Number(this.thighVec.left.length().toFixed(4)),
        shinLen: Number(this.shinVec.left.length().toFixed(4)),
        ankleY: Number(this.ankleRestY.toFixed(4))
      }
    };
  }
}
