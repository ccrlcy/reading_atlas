import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ThemeMode } from './lighting';

/**
 * Reading Atlas — Phase 2 · the adult male reader character.
 *
 * A single optimized GLB (Tripo export → glTF-Transform: 35,980 tris, one PBR
 * material, three embedded 1024² WebP maps: base colour / normal / metal-rough).
 * No Draco, no external CDN: `GLTFLoader` decodes the WebP maps natively and
 * the file is served as a plain static asset from `/models/reader_male.glb`.
 *
 * Everything here is self-contained (no code shared with any other project).
 */

/** Real-world standing height (docs/CHARACTER_SPEC.md — 남 1.70 m). */
export const READER_HEIGHT = 1.70;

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
export const READER_PLACEMENT = { x: -0.62, y: 0, z: 2.62, yaw: -0.34 } as const;

/** The accepted Tripo export follows glTF's convention: the figure faces +Z. */
const MODEL_FORWARD_CORRECTION = 0;

const MODEL_URL = `${import.meta.env.BASE_URL}models/reader_male.glb`;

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
 * sit approximation below drives the static mesh.
 */
export type ReaderPoseState = 'idle' | 'walk' | 'sit' | 'read' | 'wave' | 'nod';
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
  triangles: number;
  vertices: number;
  drawCalls: number;
  materials: number;
  castShadow: boolean;
  receiveShadow: boolean;
  textures: Array<{ name: string; width: number; height: number }>;
  /** Measured world-space height at rest (should be 1.700 m). */
  heightM: number;
  /** World-space AABB at rest, before any breathing/sway. */
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
  placement: { x: number; y: number; z: number; yaw: number };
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
  private metrics: ReaderMetrics = {
    loaded: false,
    error: null,
    url: MODEL_URL,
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
  }

  get loaded(): boolean {
    return this.metrics.loaded;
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
   * Fetch + normalize the GLB: scale to exactly 1.70 m, drop the soles onto
   * y = 0.000, centre the bounding box on the root so yaw/micro-sway rotate
   * about his own axis. Never throws — failures are recorded in `metrics.error`
   * and the scene keeps rendering without the character.
   */
  async load(): Promise<boolean> {
    try {
      const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
      const model = gltf.scene;

      // 1. Normalize scale + ground the feet (raw GLB is 0 … 0.9996 m tall).
      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const scale = READER_HEIGHT / rawSize.y;
      model.scale.setScalar(scale);
      model.updateMatrixWorld(true);

      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = scaledBox.getCenter(new THREE.Vector3());
      model.position.x -= center.x;
      model.position.z -= center.z;
      model.position.y -= scaledBox.min.y; // soles flush with y = 0.000
      model.updateMatrixWorld(true);

      // 2. Materials + shadow flags.
      let triangles = 0;
      let vertices = 0;
      let drawCalls = 0;
      const seenTextures = new Map<string, THREE.Texture>();
      const aniso = Math.min(8, this.maxAniso);

      model.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        drawCalls++;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        this.shadowMeshes.push(mesh);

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
          this.materials.push(std);
          for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
            if (!tex) continue;
            tex.anisotropy = aniso;
            tex.needsUpdate = true;
            if (!seenTextures.has(tex.uuid)) seenTextures.set(tex.uuid, tex);
          }
        }
      });

      this.breath.add(model);
      this.model = model;

      // 3. Measure the placed, resting character in world space.
      this.group.updateMatrixWorld(true);
      const worldBox = new THREE.Box3().setFromObject(this.sway);
      const wmin = worldBox.min;
      const wmax = worldBox.max;

      const textures: Array<{ name: string; width: number; height: number }> = [];
      let ti = 0;
      seenTextures.forEach((tex) => {
        const img = tex.image as { width?: number; height?: number } | undefined;
        textures.push({ name: tex.name || `texture-${ti}`, width: img?.width ?? 0, height: img?.height ?? 0 });
        ti++;
      });

      this.metrics = {
        loaded: true,
        error: null,
        url: MODEL_URL,
        triangles: Math.round(triangles),
        vertices,
        drawCalls,
        materials: this.materials.length,
        castShadow: this.shadowMeshes.length > 0 && this.shadowMeshes.every((m) => m.castShadow),
        receiveShadow: this.shadowMeshes.length > 0 && this.shadowMeshes.every((m) => m.receiveShadow),
        textures,
        heightM: Number((wmax.y - wmin.y).toFixed(4)),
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

  /** Live idle-motion values (for verification that the breathing/sway is running). */
  getPose(): {
    breathScaleY: number;
    swayX: number;
    swayZ: number;
    yaw: number;
    walkBlend: number;
    seatBlend: number;
    state: ReaderPoseState;
  } {
    return {
      breathScaleY: Number(this.breath.scale.y.toFixed(6)),
      swayX: Number(this.sway.rotation.x.toFixed(6)),
      swayZ: Number(this.sway.rotation.z.toFixed(6)),
      yaw: Number(this.group.rotation.y.toFixed(6)),
      walkBlend: Number(this.walkBlend.toFixed(3)),
      seatBlend: Number(this.seatBlend.toFixed(3)),
      state: this.poseState
    };
  }

  /** Height of the crown of the head in world space (used by the presence halo). */
  getHeadY(): number {
    return this.group.position.y + this.sway.position.y + READER_HEIGHT + 0.06;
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

  /** Optional AnimationMixer bridge for the rigged A-pose GLB (docs/CHARACTER_SPEC.md). */
  attachAnimationMixer(mixer: THREE.AnimationMixer, clips: THREE.AnimationClip[]): void {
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

  private refreshPoseState(): void {
    const next: ReaderPoseState = this.reading
      ? 'read'
      : this.walkTarget
        ? 'walk'
        : this.seatedTarget
          ? 'sit'
          : 'idle';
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
    if (!this.model) return;
    if (this.animMixer) this.animMixer.update(dt);

    const blend = 1 - Math.exp(-8 * dt);
    this.walkBlend += ((this.walkTarget ? 1 : 0) - this.walkBlend) * blend;
    this.seatBlend += ((this.seatedTarget ? 1 : 0) - this.seatBlend) * (1 - Math.exp(-6 * dt));

    const w = (Math.PI * 2) / BREATH_PERIOD_S;
    // ±0.4 % vertical breathing, growing upward from the soles (origin y = 0).
    this.breath.scale.y = 1 + BREATH_AMPLITUDE * Math.sin(w * elapsed) * (1 - 0.45 * this.seatBlend);

    // Idle: faint weight shift + slow glance drift.
    const idleSwayX = SWAY_AMPLITUDE_X * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_X_S + 0.6);
    const idleSwayZ = SWAY_AMPLITUDE_Z * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_Z_S);
    // Walk: gentle vertical bob + stride lean toward the leading side.
    const stride = Math.sin(this.stridePhase);
    const bob = Math.abs(Math.sin(this.stridePhase)) * 0.016 * this.walkBlend;
    this.sway.position.y = bob;
    this.sway.rotation.x =
      idleSwayX * (1 - this.walkBlend) + 0.056 * this.walkBlend + 0.05 * this.seatBlend * (1 - this.walkBlend);
    this.sway.rotation.z = idleSwayZ * (1 - this.walkBlend) + stride * 0.034 * this.walkBlend + 0.018 * this.seatBlend;

    // Facing: explore owns yaw while walking; otherwise the idle glance drifts around the base yaw.
    const gaze = GAZE_AMPLITUDE * (1 - this.walkBlend);
    this.group.rotation.y = (this.externalFacing ? this.facingYaw : this.baseYaw) + gaze * Math.sin((Math.PI * 2 * elapsed) / GAZE_PERIOD_S);

    // Seated approximation for the static mesh: sink the figure so the hips meet the 0.45 m seat.
    const sink = SEAT_SINK_M - (this.seatHeight - 0.45);
    this.group.position.y = -sink * this.seatBlend;
  }

  setTheme(mode: ThemeMode, _instant = false): void {
    this.theme = mode;
    for (const m of this.materials) m.envMapIntensity = ENV_INTENSITY[mode];
  }

  setQuality(high: boolean): void {
    for (const mesh of this.shadowMeshes) {
      mesh.castShadow = high;
      mesh.receiveShadow = high;
    }
  }
}
