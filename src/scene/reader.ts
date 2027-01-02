import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ThemeMode } from './lighting';
import {
  GESTURE_DURATION_S,
  ReaderRig,
  type ReaderGestureKind,
  type ReaderRigDebug
} from './readerRig';

/**
 * Reading Atlas — Phase 2 · the 20s readers (v4, Mixamo-rigged GLBs).
 *
 * Two optimized GLBs (Tripo HD → retopology 80k → Mixamo auto-rig → glTF-Transform:
 * light simplify 0.65 → ~52k tris, one PBR material, three embedded 1536² WebP
 * maps: base colour / normal / metal-rough). Every `mixamorig:*` joint, skin
 * weights and TEXCOORD_0 UVs are preserved. No Draco, no external CDN:
 * `GLTFLoader` decodes the WebP maps natively and the files are served as plain
 * static assets from `/models/reader_male.glb` and `/models/reader_female.glb`.
 *
 * The active avatar (`male` | `female`) is persisted in
 * `localStorage['reading_atlas_avatar_v1']` and shared across every scene that
 * owns a `ReaderCharacter` (Peabody atrium, Personal Room, Shared Building).
 *
 * Everything here is self-contained (no code shared with any other project).
 */

export type ReaderAvatar = 'male' | 'female';

/** Real-world standing heights (docs/CHARACTER_SPEC.md — 남 1.70 m · 여 1.62 m). */
export const READER_HEIGHTS: Record<ReaderAvatar, number> = { male: 1.70, female: 1.62 };

/** Backwards-compatible default standing height (male). */
export const READER_HEIGHT = READER_HEIGHTS.male;

/** localStorage key holding the chosen reader (`"male"` | `"female"`). */
export const AVATAR_STORAGE_KEY = 'reading_atlas_avatar_v1';

const MODEL_URLS: Record<ReaderAvatar, string> = {
  male: `${import.meta.env.BASE_URL}models/reader_male.glb`,
  female: `${import.meta.env.BASE_URL}models/reader_female.glb`
};

function normalizeAvatar(value: unknown): ReaderAvatar {
  return value === 'female' ? 'female' : 'male';
}

let activeAvatar: ReaderAvatar | null = null;

/** Read the persisted avatar (falls back to `male` when storage is blocked). */
export function getReaderAvatar(): ReaderAvatar {
  if (activeAvatar) return activeAvatar;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(AVATAR_STORAGE_KEY);
  } catch {
    raw = null;
  }
  let value: unknown = raw;
  if (raw && (raw.startsWith('"') || raw.startsWith('{'))) {
    try {
      const parsed = JSON.parse(raw) as string | { avatar?: string };
      value = typeof parsed === 'string' ? parsed : parsed?.avatar;
    } catch {
      value = raw;
    }
  }
  activeAvatar = normalizeAvatar(value);
  return activeAvatar;
}

/** Persist the chosen avatar; every live ReaderCharacter picks it up on its next frame. */
export function setReaderAvatar(avatar: ReaderAvatar): ReaderAvatar {
  const next = normalizeAvatar(avatar);
  activeAvatar = next;
  try {
    window.localStorage.setItem(AVATAR_STORAGE_KEY, next);
  } catch {
    /* storage blocked — keep the in-memory choice for this session */
  }
  return next;
}

/**
 * World placement (metres, scene space). The hero reading table at x = −1.55,
 * z = 2.2 spans x −2.03…−1.07 and z 0.70…3.70 (top edge at x = −1.07, aisle-side
 * leg at x = −1.19, chairs on the far row at x = −2.35). The reader stands in
 * the central aisle right beside that table — 8+ cm clear of the top edge even
 * with his sway — turned 19.5° toward the desk so that `01 Entrance`,
 * `02 Central Aisle`, `03 Reading Table` and `06 Reader` all frame him with
 * the emerald banker lamps and mahogany table.
 *
 * `yaw` compass convention: 0 = facing the entrance (+Z), negative = turned
 * toward the left-hand table (−X).
 */
export const READER_PLACEMENT = { x: -2.67, y: 0, z: 2.62, yaw: -0.34 } as const;

/** Locate the Mixamo Head bone (GLTFLoader sanitises `mixamorig:Head` → `mixamorigHead`). */
function findHeadBone(root: THREE.Object3D): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (!bone.isBone) return;
    const nm = bone.name || '';
    if (nm.endsWith('Head') && !nm.includes('HeadTop')) found = bone;
  });
  return found;
}

/** The accepted Tripo export follows glTF's convention: the figure faces +Z. */
const MODEL_FORWARD_CORRECTION = 0;

/* ------------------------------------------------------------------ */
/* Idle motion — tiny so he reads as quietly alive, never robotic.    */
/* ------------------------------------------------------------------ */
const BREATH_PERIOD_S = 4.5; // one full breath in / out
const BREATH_AMPLITUDE = 0.004; // ±0.4 % vertical scale, anchored at the soles
const SWAY_PERIOD_X_S = 7.4;
const SWAY_PERIOD_Z_S = 9.2;
const SWAY_AMPLITUDE_X = 0.0032; // rad (≈ 0.18°)
const SWAY_AMPLITUDE_Z = 0.0042; // rad (≈ 0.24°)
const GAZE_PERIOD_S = 12.5;
const GAZE_AMPLITUDE = 0.006; // rad (≈ 0.34°) around the placement yaw

/* PBR tuning per lighting theme (scene.environmentIntensity is 0.36 day / 0.10 dusk). */
const ENV_INTENSITY: Record<ThemeMode, number> = { day: 0.55, dusk: 1.35 };

/**
 * High-level pose states from docs/CHARACTER_SPEC.md §4. When a rigged GLB
 * with an AnimationMixer is attached later (`attachAnimationMixer`), each state
 * crossfades to the matching clip name; until then the procedural idle / walk /
 * sit approximation below drives the rigged mesh (all 65 `mixamorig:*` bones
 * stay live so future clips drive them without re-rigging).
 */
export type ReaderPoseState = 'idle' | 'walk' | 'sit' | 'read' | 'wave' | 'nod';

/**
 * Subtle procedural look cues (radians) for scripted scenes such as the opening
 * cinematic. Applied on top of the rest pose through the rigged Head bone and a
 * small whole-body turn — no animation clip required. Ignored while an
 * AnimationMixer clip is driving the rig.
 */
export interface ReaderLookCue {
  /** Head yaw around the character's up axis (+ turns toward the character's local +X). */
  yaw?: number;
  /** Head pitch around the character's side axis (+ looks down, − looks up). */
  pitch?: number;
  /** Subtle whole-body turn around the up axis. */
  bodyYaw?: number;
}
const STATE_CLIP_NAMES: Record<ReaderPoseState, string[]> = {
  idle: ['Idle_Stand', 'Idle'],
  walk: ['Walk', 'Hold_Book_Walk'],
  sit: ['Idle_Sit', 'Sit_Enter', 'Sit'],
  read: ['Read_Open', 'Read'],
  wave: ['Wave'],
  nod: ['Nod', 'Bow']
};

/** Locomotion inputs pushed by the explore controller each frame. */
export interface ReaderLocomotion {
  moving: boolean;
  speed: number;
  stridePhase: number;
}

/** Seated approximation: the static standing mesh sinks so its hips rest on the 0.45 m seat. */
export const SEAT_SINK_M = 0.32;

export interface ReaderMetrics {
  loaded: boolean;
  error: string | null;
  url: string;
  /** Which v4 GLB is currently loaded. */
  avatar: ReaderAvatar;
  /** `mixamorig:*` bones found in the loaded skin (65 on both v4 GLBs). */
  bones: number;
  /** Total joints in the skeleton (male 66 incl. `neutral_bone`, female 65). */
  skinJoints: number;
  skinned: boolean;
  triangles: number;
  vertices: number;
  drawCalls: number;
  materials: number;
  castShadow: boolean;
  receiveShadow: boolean;
  textures: Array<{ name: string; width: number; height: number }>;
  /** Rest-pose normalized height (male 1.700 m · female 1.620 m). */
  heightM: number;
  /** World-space AABB at rest, before any breathing/sway. */
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  placement: { x: number; y: number; z: number; yaw: number };
}

interface PreparedModel {
  model: THREE.Object3D;
  meshes: THREE.Mesh[];
  materials: THREE.MeshStandardMaterial[];
  triangles: number;
  vertices: number;
  drawCalls: number;
  bones: number;
  skinJoints: number;
  skinned: boolean;
  textures: Array<{ name: string; width: number; height: number }>;
  /** Rest-pose height after normalization (exact target, independent of breathing). */
  heightM: number;
}

export class ReaderCharacter {
  /** Placed root — added to the scene. Origin sits on the marble at (x, 0, z). */
  readonly group = new THREE.Group();
  /** Micro-sway pivot (rotation only). */
  private readonly sway = new THREE.Group();
  /** Breathing pivot (scale.y only, origin at the soles so feet stay planted). */
  private readonly breath = new THREE.Group();
  /** Meshes that cast/receive shadows (registered with the scene quality tier). */
  readonly shadowMeshes: THREE.Mesh[] = [];

  private model: THREE.Object3D | null = null;
  private materials: THREE.MeshStandardMaterial[] = [];
  private baseYaw: number = READER_PLACEMENT.yaw + MODEL_FORWARD_CORRECTION;
  private theme: ThemeMode = 'day';
  private qualityHigh = true;

  /* ---- v4 rigged avatar state ---- */
  private avatar: ReaderAvatar = getReaderAvatar();
  private modelHeight: number = READER_HEIGHTS[this.avatar];
  private loadSeq = 0;
  private pending: { avatar: ReaderAvatar; promise: Promise<boolean> } | null = null;

  /* ---- Phase 2 gameplay hooks (Milestone 1: walk · sit · read) ---- */
  /** Live facing yaw driven by the explore controller (external facing). */
  private facingYaw: number = this.baseYaw;
  private externalFacing = false;
  private walkTarget = false;
  private walkBlend = 0;
  private stridePhase = 0;
  private seatedTarget = false;
  private seatBlend = 0;
  private seatHeight = 0.45;
  private reading = false;
  private poseState: ReaderPoseState = 'idle';
  private poseListeners = new Set<(state: ReaderPoseState) => void>();
  private animMixer: THREE.AnimationMixer | null = null;
  private animActions = new Map<string, THREE.AnimationAction>();
  private currentAction: THREE.AnimationAction | null = null;

  /* ---- procedural 65-bone animation rig (readerRig.ts) ---- */
  private rig: ReaderRig | null = null;
  private rigWeight = 1; // 1 = procedural rig owns the skeleton, → 0 while an AnimationMixer clip drives
  private rigYielded = false;
  private readBlend = 0;
  private gesture: ReaderGestureKind | null = null;
  private gestureT = 0;
  private debugWalk = false;
  private debugWalkFrozen = false;
  private debugStride = 0;
  private readonly motionQuery: MediaQueryList | null = null;

  /* ---- procedural look cue (opening cinematic / scripted shots) ---- */
  private headBone: THREE.Bone | null = null;
  private readonly headRest = new THREE.Quaternion();
  private lookCueTarget: ReaderLookCue = {};
  private cueYaw = 0;
  private cuePitch = 0;
  private cueBodyYaw = 0;
  private readonly tmpGroupQ = new THREE.Quaternion();
  private readonly tmpParentQ = new THREE.Quaternion();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpDeltaA = new THREE.Quaternion();
  private readonly tmpDeltaB = new THREE.Quaternion();
  private metrics: ReaderMetrics = {
    loaded: false,
    error: null,
    url: MODEL_URLS[this.avatar],
    avatar: this.avatar,
    bones: 0,
    skinJoints: 0,
    skinned: false,
    triangles: 0,
    vertices: 0,
    drawCalls: 0,
    materials: 0,
    castShadow: false,
    receiveShadow: false,
    textures: [],
    heightM: 0,
    boundsMin: [0, 0, 0],
    boundsMax: [0, 0, 0],
    placement: { ...READER_PLACEMENT }
  };

  constructor(private readonly maxAniso: number) {
    this.group.name = 'reader-character';
    this.sway.name = 'reader-sway';
    this.breath.name = 'reader-breath';
    this.group.add(this.sway);
    this.sway.add(this.breath);
    this.group.position.set(READER_PLACEMENT.x, READER_PLACEMENT.y, READER_PLACEMENT.z);
    this.group.rotation.y = this.baseYaw;
    try {
      this.motionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    } catch {
      this.motionQuery = null;
    }
  }

  get loaded(): boolean {
    return this.metrics.loaded;
  }

  /** The avatar currently requested / loaded. */
  getAvatar(): ReaderAvatar {
    return this.avatar;
  }

  getMetrics(): ReaderMetrics {
    // Shadow flags are owned by the scene quality tier — report them live.
    const cast = this.shadowMeshes.length > 0 && this.shadowMeshes.every((m) => m.castShadow);
    const recv = this.shadowMeshes.length > 0 && this.shadowMeshes.every((m) => m.receiveShadow);
    return {
      ...this.metrics,
      castShadow: cast,
      receiveShadow: recv,
      textures: this.metrics.textures.map((t) => ({ ...t }))
    };
  }

  /**
   * Fetch + normalize the active avatar GLB: scale to the variant's real height
   * (male 1.70 m · female 1.62 m), drop the soles onto y = 0.000, centre the
   * bounding box on the root so yaw/micro-sway rotate about the figure's own
   * axis. Never throws — failures are recorded in `metrics.error` and the
   * scene keeps rendering without the character.
   */
  async load(): Promise<boolean> {
    return this.loadAvatar(this.avatar);
  }

  /**
   * Switch to the other v4 reader. With `persist` the choice is written to
   * `localStorage['reading_atlas_avatar_v1']` so every other scene follows.
   * The old model stays on screen until the new GLB is ready, then swaps in
   * place without touching placement, pose or gameplay state.
   */
  async setAvatar(avatar: ReaderAvatar, persist = false): Promise<boolean> {
    const next = normalizeAvatar(avatar);
    if (persist) setReaderAvatar(next);
    if (next === this.avatar && this.metrics.loaded && this.metrics.avatar === next && !this.metrics.error) {
      return true;
    }
    this.avatar = next;
    return this.loadAvatar(next);
  }

  private loadAvatar(avatar: ReaderAvatar): Promise<boolean> {
    if (this.pending && this.pending.avatar === avatar) return this.pending.promise;
    const seq = ++this.loadSeq;
    const promise = this.performLoad(avatar, seq);
    this.pending = { avatar, promise };
    void promise.finally(() => {
      if (this.pending?.promise === promise) this.pending = null;
    });
    return promise;
  }

  private async performLoad(avatar: ReaderAvatar, seq: number): Promise<boolean> {
    try {
      const gltf = await new GLTFLoader().loadAsync(MODEL_URLS[avatar]);
      if (seq !== this.loadSeq) return false;

      const prepared = this.prepareModel(gltf.scene, avatar);
      if (seq !== this.loadSeq) {
        this.disposeModel(prepared.model);
        return false;
      }

      // Swap the new rig in place: drop the old model (and its GPU resources).
      const previous = this.model;
      if (previous) {
        this.breath.remove(previous);
        this.disposeModel(previous);
      }
      this.materials = prepared.materials;
      this.shadowMeshes.length = 0;
      this.shadowMeshes.push(...prepared.meshes);
      this.breath.add(prepared.model);
      this.model = prepared.model;
      this.modelHeight = READER_HEIGHTS[avatar];

      // Locate the rigged Head bone for subtle procedural look cues.
      const headBone = findHeadBone(prepared.model);
      this.headBone = headBone;
      this.headRest.copy(headBone ? headBone.quaternion : new THREE.Quaternion());

      // Capture the Mixamo rest pose for the procedural 65-bone rig.
      this.group.updateMatrixWorld(true);
      this.rig = new ReaderRig(prepared.model);
      this.rigWeight = 1;
      this.rigYielded = false;

      // Measure the placed, resting character in world space.
      this.group.updateMatrixWorld(true);
      const worldBox = new THREE.Box3().setFromObject(this.sway);
      const wmin = worldBox.min;
      const wmax = worldBox.max;

      this.metrics = {
        loaded: true,
        error: null,
        url: MODEL_URLS[avatar],
        avatar,
        bones: prepared.bones,
        skinJoints: prepared.skinJoints,
        skinned: prepared.skinned,
        triangles: Math.round(prepared.triangles),
        vertices: prepared.vertices,
        drawCalls: prepared.drawCalls,
        materials: prepared.materials.length,
        castShadow: prepared.meshes.length > 0 && prepared.meshes.every((m) => m.castShadow),
        receiveShadow: prepared.meshes.length > 0 && prepared.meshes.every((m) => m.receiveShadow),
        textures: prepared.textures,
        // Rest-pose normalized height (the live world AABB below includes breathing/sway).
        heightM: prepared.heightM,
        boundsMin: [Number(wmin.x.toFixed(3)), Number(wmin.y.toFixed(4)), Number(wmin.z.toFixed(3))],
        boundsMax: [Number(wmax.x.toFixed(3)), Number(wmax.y.toFixed(4)), Number(wmax.z.toFixed(3))],
        placement: { ...READER_PLACEMENT }
      };
      return true;
    } catch (err) {
      this.metrics.error = err instanceof Error ? err.message : String(err);
      return false;
    }
  }

  /** Scale/ground/materials/shadow flags for one GLB (pure — no scene mutation). */
  private prepareModel(model: THREE.Object3D, avatar: ReaderAvatar): PreparedModel {
    const targetHeight = READER_HEIGHTS[avatar];

    // 1. Normalize scale + ground the feet (raw GLB is 0 … 0.98 m tall).
    model.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const scale = targetHeight / (rawSize.y || targetHeight);
    model.scale.setScalar(scale);
    model.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBox.min.y; // soles flush with y = 0.000
    model.updateMatrixWorld(true);
    const heightM = Number((scaledBox.max.y - scaledBox.min.y).toFixed(4));

    // 2. Materials, shadow flags, skinning stats, texture inventory.
    let triangles = 0;
    let vertices = 0;
    let drawCalls = 0;
    let bones = 0;
    let skinJoints = 0;
    let skinned = false;
    const meshes: THREE.Mesh[] = [];
    const materials: THREE.MeshStandardMaterial[] = [];
    const seenTextures = new Map<string, THREE.Texture>();
    const aniso = Math.min(8, this.maxAniso);

    model.traverse((obj) => {
      const skinnedMesh = obj as THREE.SkinnedMesh;
      if (skinnedMesh.isSkinnedMesh && skinnedMesh.skeleton) {
        skinned = true;
        const skeletonBones = skinnedMesh.skeleton.bones;
        skinJoints = Math.max(skinJoints, skeletonBones.length);
        // GLTFLoader sanitises node names (`mixamorig:Hips` → `mixamorigHips`), so
        // match either spelling when counting the Mixamo humanoid joints.
        bones = Math.max(
          bones,
          skeletonBones.filter((b) => (b.name || '').startsWith('mixamorig')).length
        );
      }

      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      drawCalls++;
      mesh.castShadow = this.qualityHigh;
      mesh.receiveShadow = this.qualityHigh;
      mesh.frustumCulled = true;
      meshes.push(mesh);

      const geo = mesh.geometry as THREE.BufferGeometry;
      const pos = geo.getAttribute('position');
      vertices += pos ? pos.count : 0;
      triangles += geo.index ? geo.index.count / 3 : pos ? pos.count / 3 : 0;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std.isMeshStandardMaterial) continue;
        // Keep the baked PBR maps honest: matte wool / skin, only the brass
        // spectacle rim and leather pick up a small metallic response.
        std.envMapIntensity = ENV_INTENSITY[this.theme];
        std.normalScale.set(0.9, 0.9);
        std.roughness = 1.0; // multiplied by the roughness map's G channel
        std.metalness = 0.9; // multiplied by the metalness map's B channel
        std.shadowSide = THREE.FrontSide;
        std.needsUpdate = true;
        materials.push(std);
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
          if (!tex) continue;
          tex.anisotropy = aniso;
          tex.needsUpdate = true;
          if (!seenTextures.has(tex.uuid)) seenTextures.set(tex.uuid, tex);
        }
      }
    });

    const textures: Array<{ name: string; width: number; height: number }> = [];
    let ti = 0;
    seenTextures.forEach((tex) => {
      const img = tex.image as { width?: number; height?: number } | undefined;
      textures.push({ name: tex.name || `texture-${ti}`, width: img?.width ?? 0, height: img?.height ?? 0 });
      ti++;
    });

    return {
      model,
      meshes,
      materials,
      triangles,
      vertices,
      drawCalls,
      bones,
      skinJoints,
      skinned,
      textures,
      heightM
    };
  }

  private disposeModel(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry as THREE.BufferGeometry | undefined;
      geo?.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap, std.emissiveMap]) {
          tex?.dispose();
        }
        m.dispose();
      }
    });
  }

  /** Release the current GLB's GPU resources (called when a room scene is torn down). */
  dispose(): void {
    this.loadSeq++;
    this.pending = null;
    if (this.model) {
      this.breath.remove(this.model);
      this.disposeModel(this.model);
      this.model = null;
    }
    this.materials = [];
    this.shadowMeshes.length = 0;
    this.metrics.loaded = false;
    this.rig = null;
  }

  /** Live idle-motion values (for verification that the breathing/sway is running). */
  getPose(): {
    breathScaleY: number;
    swayX: number;
    swayZ: number;
    yaw: number;
    walkBlend: number;
    seatBlend: number;
    state: ReaderPoseState;
    cueYaw: number;
    cuePitch: number;
    cueBodyYaw: number;
    headCue: boolean;
    readBlend: number;
    procedural: number;
    gesture: ReaderGestureKind | null;
    gestureT: number;
  } {
    return {
      breathScaleY: Number(this.breath.scale.y.toFixed(6)),
      swayX: Number(this.sway.rotation.x.toFixed(6)),
      swayZ: Number(this.sway.rotation.z.toFixed(6)),
      yaw: Number(this.group.rotation.y.toFixed(6)),
      walkBlend: Number(this.walkBlend.toFixed(3)),
      seatBlend: Number(this.seatBlend.toFixed(3)),
      state: this.poseState,
      cueYaw: Number(this.cueYaw.toFixed(4)),
      cuePitch: Number(this.cuePitch.toFixed(4)),
      cueBodyYaw: Number(this.cueBodyYaw.toFixed(4)),
      headCue: this.headBone !== null,
      readBlend: Number(this.readBlend.toFixed(3)),
      procedural: Number((this.rig ? this.rigWeight : 0).toFixed(3)),
      gesture: this.gesture,
      gestureT: Number(this.gestureT.toFixed(2))
    };
  }

  /** Procedural rig readout (joint positions in character space, sole heights) for QA. */
  getRigInfo(): ReaderRigDebug | null {
    return this.rig && this.rig.ready ? this.rig.getDebug() : null;
  }

  /** Height of the crown of the head in world space (used by the presence halo). */
  getHeadY(): number {
    const drop = this.rig && this.rig.ready && this.rigWeight > 0.001 ? this.rig.getHeadDrop() * this.rigWeight : 0;
    return this.group.position.y + this.sway.position.y + this.modelHeight + 0.06 + drop;
  }

  /* ------------------------------------------------------------------ */
  /* Explore-mode hooks (Milestone 1) — facing, walk cycle, seat pose    */
  /* ------------------------------------------------------------------ */

  /** Set the live facing yaw from the explore controller. */
  setFacingYaw(yaw: number): void {
    this.facingYaw = yaw;
    this.externalFacing = true;
    this.group.rotation.y = yaw;
  }

  /** Hand facing back to the idle gaze drift, keeping the last walked direction. */
  releaseFacing(): void {
    this.baseYaw = this.facingYaw;
    this.externalFacing = false;
  }

  setLocomotion(loc: ReaderLocomotion): void {
    this.walkTarget = loc.moving;
    this.stridePhase = loc.stridePhase;
    this.refreshPoseState();
  }

  setSeated(seated: boolean, seatHeight = 0.45): void {
    this.seatedTarget = seated;
    this.seatHeight = seatHeight;
    this.refreshPoseState();
  }

  setReading(reading: boolean): void {
    this.reading = reading;
    this.refreshPoseState();
  }

  /**
   * Play a one-shot greeting gesture (`wave` ≈ 1.8 s, `nod` ≈ 1.1 s). The rig
   * layers it over the current pose and returns to the previous state on its own.
   */
  triggerGesture(kind: ReaderGestureKind): void {
    this.gesture = kind;
    this.gestureT = 0;
    this.refreshPoseState();
  }

  /**
   * QA / debug pose helper (`window.__readingAtlas.setPose`).
   * `idle` · `sit` · `walk` · `read` force the matching pose (walk plays an
   * in-place stride cycle, or holds a fixed `phase` in radians when given);
   * `wave` / `nod` fire the one-shot gesture; `null` releases the debug state.
   */
  setPose(state: ReaderPoseState | null, phase?: number): void {
    if (state === 'wave' || state === 'nod') {
      this.triggerGesture(state);
      return;
    }
    this.debugWalk = false;
    this.debugWalkFrozen = false;
    switch (state) {
      case null:
        this.refreshPoseState();
        return;
      case 'idle':
        this.reading = false;
        this.seatedTarget = false;
        break;
      case 'walk':
        this.reading = false;
        this.seatedTarget = false;
        this.debugWalk = true;
        if (phase !== undefined) {
          this.debugStride = phase;
          this.debugWalkFrozen = true;
        }
        break;
      case 'sit':
        this.reading = false;
        this.seatedTarget = true;
        this.seatHeight = 0.45;
        break;
      case 'read':
        this.reading = true;
        break;
    }
    this.refreshPoseState();
  }

  /**
   * Set (or clear) a subtle procedural look cue for scripted scenes. `instant`
   * snaps the cue instead of easing toward it.
   */
  setLookCue(cue: ReaderLookCue | null, instant = false): void {
    this.lookCueTarget = cue ? { ...cue } : {};
    if (instant) {
      this.cueYaw = this.lookCueTarget.yaw ?? 0;
      this.cuePitch = this.lookCueTarget.pitch ?? 0;
      this.cueBodyYaw = this.lookCueTarget.bodyYaw ?? 0;
      // Clearing the cue immediately restores the rest head pose (the procedural
      // rig re-applies its own head pose on the very next frame).
      if (!cue && this.headBone && !this.animMixer && !(this.rig && this.rigWeight > 0.5)) {
        this.headBone.quaternion.copy(this.headRest);
      }
    }
  }

  /** Optional AnimationMixer bridge for the rigged GLB (docs/CHARACTER_SPEC.md). */
  attachAnimationMixer(mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[]): void {
    if (this.headBone) this.headBone.quaternion.copy(this.headRest);
    this.animMixer = mixer;
    this.animActions.clear();
    for (const clip of clips) this.animActions.set(clip.name, mixer.clipAction(clip));
    this.currentAction = null;
    this.applyClipForState(this.poseState, true);
  }

  onPoseChange(listener: (state: ReaderPoseState) => void): () => void {
    this.poseListeners.add(listener);
    return () => this.poseListeners.delete(listener);
  }

  private baseState(): ReaderPoseState {
    return this.reading
      ? 'read'
      : this.walkTarget || this.debugWalk
        ? 'walk'
        : this.seatedTarget
          ? 'sit'
          : 'idle';
  }

  private refreshPoseState(): void {
    // A one-shot gesture reports itself as the active state while it plays.
    const next: ReaderPoseState = this.gesture ?? this.baseState();
    if (next === this.poseState) return;
    this.poseState = next;
    this.applyClipForState(next, false);
    this.poseListeners.forEach((fn) => fn(next));
  }

  private applyClipForState(state: ReaderPoseState, instant: boolean): void {
    if (!this.animMixer) return;
    let action: THREE.AnimationAction | null = null;
    for (const name of STATE_CLIP_NAMES[state]) {
      const found = this.animActions.get(name);
      if (found) {
        action = found;
        break;
      }
    }
    if (!action || action === this.currentAction) return;
    action.reset().setEffectiveWeight(1).play();
    if (this.currentAction && !instant) this.currentAction.crossFadeTo(action, 0.22, false);
    else if (this.currentAction && instant) this.currentAction.stop();
    this.currentAction = action;
  }

  /** Idle / walk / seated motion driven by the render loop's elapsed seconds. */
  update(dt: number, elapsed: number): void {
    // Follow the shared avatar choice (overlay M/F toggle, other scenes, other tab via reload).
    const desired = getReaderAvatar();
    if (desired !== this.avatar) void this.setAvatar(desired);

    if (!this.model) return;
    if (this.animMixer) this.animMixer.update(dt);

    // One-shot gesture timer (wave ≈ 1.8 s · nod ≈ 1.1 s) — auto-returns to the base state.
    if (this.gesture) {
      this.gestureT += dt;
      if (this.gestureT >= GESTURE_DURATION_S[this.gesture]) {
        this.gesture = null;
        this.gestureT = 0;
        this.refreshPoseState();
      }
    }

    const blend = 1 - Math.exp(-8 * dt);
    const wantWalk = this.walkTarget || this.debugWalk;
    this.walkBlend += ((wantWalk ? 1 : 0) - this.walkBlend) * blend;
    this.seatBlend += ((this.seatedTarget ? 1 : 0) - this.seatBlend) * (1 - Math.exp(-6 * dt));
    this.readBlend += ((this.reading ? 1 : 0) - this.readBlend) * (1 - Math.exp(-7 * dt));

    // Procedural rig weight: fades to 0 while a real AnimationClip drives the
    // skeleton through `attachAnimationMixer()`, and back to 1 when it stops.
    const rigReady = !!(this.rig && this.rig.ready);
    const mixerDriving = !!(this.animMixer && this.currentAction);
    if (rigReady) {
      this.rigWeight += ((mixerDriving ? 0 : 1) - this.rigWeight) * (1 - Math.exp(-7 * dt));
      if (mixerDriving && this.rigWeight < 0.02) {
        if (!this.rigYielded) {
          this.rig!.resetToRest();
          this.rigYielded = true;
        }
        this.rigWeight = 0;
      } else {
        this.rigYielded = false;
      }
    } else {
      this.rigWeight = 0;
    }
    const rigW = rigReady ? this.rigWeight : 0;
    const legacy = 1 - rigW; // legacy whole-body approximations hand over to the rig

    // In-place stride phase for the QA `setPose('walk')` override (or a fixed phase when frozen).
    const stridePhase = this.walkTarget ? this.stridePhase : this.debugWalk ? this.debugStride : this.stridePhase;
    if (this.debugWalk && !this.walkTarget && !this.debugWalkFrozen) this.debugStride += dt * 4.4 * 1.15;

    const w = (Math.PI * 2) / BREATH_PERIOD_S;
    // ±0.4 % vertical breathing, growing upward from the soles (origin y = 0).
    this.breath.scale.y = 1 + BREATH_AMPLITUDE * Math.sin(w * elapsed) * (1 - 0.45 * this.seatBlend) * legacy;

    // Idle: faint weight shift + slow glance drift.
    const idleSwayX = SWAY_AMPLITUDE_X * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_X_S + 0.6);
    const idleSwayZ = SWAY_AMPLITUDE_Z * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_Z_S);
    // Walk: gentle vertical bob + stride lean (legacy — the rig animates the gait itself).
    const stride = Math.sin(stridePhase);
    const bob = Math.abs(Math.sin(stridePhase)) * 0.016 * this.walkBlend;
    this.sway.position.y = bob * legacy;
    this.sway.rotation.x =
      idleSwayX * (1 - this.walkBlend) + (0.056 * this.walkBlend + 0.05 * this.seatBlend * (1 - this.walkBlend)) * legacy;
    this.sway.rotation.z = idleSwayZ * (1 - this.walkBlend) + (stride * 0.034 * this.walkBlend + 0.018 * this.seatBlend) * legacy;

    // Scripted look cue eases toward its target (then back to neutral when cleared).
    const cueBlend = 1 - Math.exp(-5 * dt);
    this.cueYaw += ((this.lookCueTarget.yaw ?? 0) - this.cueYaw) * cueBlend;
    this.cuePitch += ((this.lookCueTarget.pitch ?? 0) - this.cuePitch) * cueBlend;
    this.cueBodyYaw += ((this.lookCueTarget.bodyYaw ?? 0) - this.cueBodyYaw) * cueBlend;

    // Facing: explore owns yaw while walking; otherwise the idle glance drifts around the base yaw.
    const gaze = GAZE_AMPLITUDE * (1 - this.walkBlend);
    this.group.rotation.y =
      (this.externalFacing ? this.facingYaw : this.baseYaw) +
      gaze * Math.sin((Math.PI * 2 * elapsed) / GAZE_PERIOD_S) +
      this.cueBodyYaw;

    // Procedural 65-bone animation rig (idle · walk · sit · read · wave · nod).
    // Runs before the look cue so scripted cinematic cues layer on top of it.
    if (rigReady && rigW > 0.001) {
      this.rig!.update({
        time: elapsed,
        reducedMotion: this.motionQuery?.matches ?? false,
        walkBlend: this.walkBlend,
        seatBlend: this.seatBlend,
        readBlend: this.readBlend,
        seatHeight: this.seatHeight,
        stridePhase,
        gesture: this.gesture,
        gestureT: this.gestureT,
        weight: rigW
      });
    }

    // Procedural head cue on the rigged Head bone, layered over the rig's own
    // head pose (or the rest pose when the rig is yielded). Skipped whenever an
    // AnimationMixer is attached so future clips keep full ownership of the rig.
    if (this.headBone && !this.animMixer) {
      const head = this.headBone;
      const parent = head.parent;
      if (rigW < 0.999) head.quaternion.copy(this.headRest);
      if (parent && (Math.abs(this.cueYaw) > 1e-4 || Math.abs(this.cuePitch) > 1e-4)) {
        this.group.getWorldQuaternion(this.tmpGroupQ);
        parent.getWorldQuaternion(this.tmpParentQ).invert();
        // Yaw: character-local +Y carried into the parent's frame.
        this.tmpAxis.set(0, 1, 0).applyQuaternion(this.tmpGroupQ).applyQuaternion(this.tmpParentQ);
        this.tmpDeltaA.setFromAxisAngle(this.tmpAxis, this.cueYaw);
        // Pitch: character-local +X carried into the parent's frame (+ = look down).
        this.tmpAxis.set(1, 0, 0).applyQuaternion(this.tmpGroupQ).applyQuaternion(this.tmpParentQ);
        this.tmpDeltaB.setFromAxisAngle(this.tmpAxis, this.cuePitch);
        head.quaternion.premultiply(this.tmpDeltaB).premultiply(this.tmpDeltaA);
      }
    }

    // Legacy seated approximation (sink the whole mesh) is only used when the
    // procedural rig is yielded; the rig lowers the pelvis itself.
    const sink = (SEAT_SINK_M - (this.seatHeight - 0.45)) * (this.modelHeight / READER_HEIGHT);
    this.group.position.y = -sink * this.seatBlend * legacy;
  }

  setTheme(mode: ThemeMode, _instant = false): void {
    this.theme = mode;
    for (const m of this.materials) m.envMapIntensity = ENV_INTENSITY[mode];
  }

  setQuality(high: boolean): void {
    this.qualityHigh = high;
    for (const mesh of this.shadowMeshes) {
      mesh.castShadow = high;
      mesh.receiveShadow = high;
    }
  }
}
