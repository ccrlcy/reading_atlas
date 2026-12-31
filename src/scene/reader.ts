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
  getPose(): { breathScaleY: number; swayX: number; swayZ: number; yaw: number } {
    return {
      breathScaleY: Number(this.breath.scale.y.toFixed(6)),
      swayX: Number(this.sway.rotation.x.toFixed(6)),
      swayZ: Number(this.sway.rotation.z.toFixed(6)),
      yaw: Number(this.group.rotation.y.toFixed(6))
    };
  }

  /** Idle motion driven by the render loop's elapsed seconds. */
  update(_dt: number, elapsed: number): void {
    if (!this.model) return;
    const w = (Math.PI * 2) / BREATH_PERIOD_S;
    // ±0.4 % vertical breathing, growing upward from the soles (origin y = 0).
    this.breath.scale.y = 1 + BREATH_AMPLITUDE * Math.sin(w * elapsed);

    // Faint weight shift + a slow, almost imperceptible glance drift.
    this.sway.rotation.x = SWAY_AMPLITUDE_X * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_X_S + 0.6);
    this.sway.rotation.z = SWAY_AMPLITUDE_Z * Math.sin((Math.PI * 2 * elapsed) / SWAY_PERIOD_Z_S);
    this.group.rotation.y = this.baseYaw + GAZE_AMPLITUDE * Math.sin((Math.PI * 2 * elapsed) / GAZE_PERIOD_S);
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
