import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildArchitecture } from './architecture';
import { createDustMotes, createGodrays, createHaloPoints, type DustResult, type GodrayResult, type HaloResult } from './atmosphere';
import { buildBookshelves, type BooksResult } from './books';
import { CAMERA_PRESETS, CameraRig } from './cameraRig';
import { DIM } from './dimensions';
import { buildFurniture, type FurnitureResult } from './furniture';
import { LightingRig, type ThemeMode } from './lighting';
import { createMaterials } from './materials';
import { PostFX } from './postfx';
import { ReaderCharacter, type ReaderMetrics } from './reader';
import { createFloorReflection, type FloorReflection } from './reflection';
import { DiscoveryObjects } from './DiscoveryObjects';
import { loadExploration } from '../exploration/explorationStore';

export type Quality = 'high' | 'standard';

export interface PeabodyCallbacks {
  onFrame?: (frame: number) => void;
  /** Called at the top of every rendered frame (dt clamped to 0.05 s), before camera/reader updates. */
  onUpdate?: (dt: number, elapsed: number) => void;
}

export class PeabodyScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly cameraRig: CameraRig;
  readonly postfx: PostFX;
  readonly lighting: LightingRig;
  readonly reader: ReaderCharacter;
  quality: Quality;
  theme: ThemeMode = 'day';
  private readerLoad: Promise<boolean>;

  private canvas: HTMLCanvasElement;
  private books: BooksResult;
  readonly furniture: FurnitureResult;
  readonly discoveries: DiscoveryObjects;
  private godrays: GodrayResult;
  private dust: DustResult;
  private lampHalos: HaloResult;
  private sconceHalos: HaloResult;
  private reflection: FloorReflection;
  private castShadowMeshes: THREE.Mesh[];
  private receiveShadowMeshes: THREE.Mesh[];
  private lastTime = 0;
  private elapsed = 0;
  private raf = 0;
  private frames = 0;
  private started = false;
  private callbacks: PeabodyCallbacks;
  private resizeHandler: () => void;
  ready = false;

  constructor(canvas: HTMLCanvasElement, quality: Quality, callbacks: PeabodyCallbacks = {}) {
    this.canvas = canvas;
    this.quality = quality;
    this.callbacks = callbacks;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = quality === 'high';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.renderer = renderer;

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd9d2c3);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, 140);
    camera.layers.enable(1);
    camera.position.set(...CAMERA_PRESETS[0].pos);
    this.camera = camera;

    // image-based ambient from a neutral studio room (for brass / marble sheen)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new RoomEnvironment();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.42;
    envScene.dispose();
    pmrem.dispose();

    /* ---------------- build the world ---------------- */
    const mats = createMaterials(maxAniso);

    const arch = buildArchitecture(mats);
    scene.add(arch.group);
    this.castShadowMeshes = [...arch.castShadowMeshes];
    this.receiveShadowMeshes = [...arch.receiveShadowMeshes];

    this.books = buildBookshelves(mats);
    scene.add(this.books.group);

    this.furniture = buildFurniture(mats, maxAniso);
    scene.add(this.furniture.group);
    this.castShadowMeshes.push(...this.furniture.castShadowMeshes);
    this.receiveShadowMeshes.push(...this.furniture.receiveShadowMeshes);

    const initialDiscovered = Object.keys(loadExploration().discoveries);
    this.discoveries = new DiscoveryObjects(initialDiscovered);
    scene.add(this.discoveries.group);

    /* ---------------- Phase 2 · v4 rigged reader character ------------- */
    // Loaded asynchronously (2.9–3.6 MB rigged GLB, the active M/F avatar); the
    // hall renders immediately and the reader appears once the file + WebP maps
    // are decoded. Switching avatars swaps the model in place.
    this.reader = new ReaderCharacter(maxAniso);
    scene.add(this.reader.group);
    this.readerLoad = this.reader.load().then((ok) => {
      if (!ok) {
        console.warn('[reader] character model unavailable:', this.reader.getMetrics().error);
        return false;
      }
      this.castShadowMeshes.push(...this.reader.shadowMeshes);
      this.receiveShadowMeshes.push(...this.reader.shadowMeshes);
      this.applyShadowFlags(this.quality === 'high');
      this.reader.setQuality(this.quality === 'high');
      this.reader.setTheme(this.theme, true);
      return true;
    });

    this.godrays = createGodrays();
    this.godrays.mesh.layers.set(1);
    scene.add(this.godrays.mesh);

    this.dust = createDustMotes(700);
    this.dust.points.layers.set(1);
    scene.add(this.dust.points);

    this.lampHalos = createHaloPoints(this.furniture.lampPositions, [1.0, 0.76, 0.42], 0.62, 0.48, 2.2);
    this.lampHalos.points.layers.set(1);
    scene.add(this.lampHalos.points);

    this.sconceHalos = createHaloPoints(this.furniture.sconcePositions, [1.0, 0.79, 0.5], 0.85, 0.46, 2.4);
    this.sconceHalos.points.layers.set(1);
    scene.add(this.sconceHalos.points);

    this.reflection = createFloorReflection(mats, 768, 432);
    scene.add(this.reflection.reflector);

    /* ---------------- lighting ---------------- */
    this.lighting = new LightingRig({
      scene,
      renderer,
      mats,
      godrayColor: this.godrays.uniforms.uColor,
      godrayOpacity: this.godrays.uniforms.uOpacity,
      dustColor: this.dust.uniforms.uColor,
      dustOpacity: this.dust.uniforms.uOpacity,
      lampHaloColor: this.lampHalos.uniforms.uColor,
      lampHaloOpacity: this.lampHalos.uniforms.uOpacity,
      sconceHaloColor: this.sconceHalos.uniforms.uColor,
      sconceHaloOpacity: this.sconceHalos.uniforms.uOpacity,
      poolMat: this.furniture.poolMat,
      setBloomStrength: (v) => this.postfx.setBloomStrength(v)
    });

    // shadow camera set-up
    const sun = this.lighting.sun;
    sun.castShadow = quality === 'high';
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -11;
    sun.shadow.camera.right = 11;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.035;

    /* ---------------- post-processing ---------------- */
    this.postfx = new PostFX(renderer, scene, camera);
    this.postfx.setEnabled(quality === 'high');

    this.cameraRig = new CameraRig(camera, canvas);
    this.cameraRig.applyPreset(CAMERA_PRESETS[0], true);

    // initial DPR
    const dpr = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5);
    renderer.setPixelRatio(dpr);
    this.applyShadowFlags(quality === 'high');
    this.reflection.reflector.visible = quality === 'high';
    this.lighting.setMode('day', true);
    this.resize();

    this.resizeHandler = () => this.resize();
    window.addEventListener('resize', this.resizeHandler);
    window.addEventListener('orientationchange', this.resizeHandler);
  }

  private applyShadowFlags(high: boolean): void {
    for (const m of this.castShadowMeshes) m.castShadow = high;
    for (const m of this.receiveShadowMeshes) m.receiveShadow = high;
    this.renderer.shadowMap.enabled = high;
  }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.cameraRig.setViewport(w / h);
    this.postfx.setSize(w, h, dpr);
    this.externalScene?.onResize?.(w, h);
    const rt = this.reflection.reflector.getRenderTarget();
    const rw = 768;
    rt.setSize(rw, Math.max(256, Math.round(rw / (w / h))));
  }

  setPreset(id: string, instant = false): void {
    const preset = CAMERA_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    this.cameraRig.applyPreset(preset, instant);
  }

  setTheme(mode: ThemeMode, instant = false): void {
    this.theme = mode;
    this.lighting.setMode(mode, instant);
    this.reader.setTheme(mode, instant);
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    const high = q === 'high';
    this.lighting.setShadows(high);
    this.postfx.setEnabled(high);
    this.reflection.reflector.visible = high;
    const dpr = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5);
    this.renderer.setPixelRatio(dpr);
    this.applyShadowFlags(high);
    this.reader.setQuality(high);
    this.renderer.shadowMap.needsUpdate = true;
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      if (Array.isArray(mat)) mat.forEach((m) => (m.needsUpdate = true));
      else mat.needsUpdate = true;
    });
    this.resize();
  }

  private updatePointScale(): void {
    const hPx = this.renderer.domElement.height; // device pixels
    const scale = hPx / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.dust.uniforms.uPointScale.value = scale;
    this.lampHalos.uniforms.uPointScale.value = scale;
    this.sconceHalos.uniforms.uPointScale.value = scale;
  }

  private externalScene: {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    onUpdate?: (dt: number, elapsed: number) => void;
    onResize?: (w: number, h: number) => void;
  } | null = null;

  setExternalScene(
    ext: {
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      onUpdate?: (dt: number, elapsed: number) => void;
      onResize?: (w: number, h: number) => void;
    } | null
  ): void {
    this.externalScene = ext;
    this.cameraRig.controls.enabled = !ext;
    if (ext) {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      ext.onResize?.(w, h);
    } else {
      this.resize();
    }
  }

  private renderOnce(dt: number): void {
    this.elapsed += dt;
    if (this.externalScene) {
      this.externalScene.onUpdate?.(dt, this.elapsed);
      this.renderer.info.reset();
      this.renderer.render(this.externalScene.scene, this.externalScene.camera);
      this.frames++;
      this.callbacks.onFrame?.(this.frames);
      return;
    }
    this.callbacks.onUpdate?.(dt, this.elapsed);
    this.godrays.uniforms.uTime.value = this.elapsed;
    this.dust.uniforms.uTime.value = this.elapsed;
    this.cameraRig.update(dt);
    this.lighting.update(dt);
    this.reader.update(dt, this.elapsed);
    this.discoveries.update(dt);
    this.updatePointScale();
    this.renderer.info.reset();
    this.postfx.render(this.scene, this.camera, this.renderer);
    this.frames++;
    this.callbacks.onFrame?.(this.frames);
  }

  private animate = (): void => {
    this.raf = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000 || 0.016, 0.05);
    this.lastTime = now;
    this.renderOnce(dt);
    if (!this.ready && this.frames >= 2) {
      this.ready = true;
    }
  };

  start(): void {
    if (this.started) return;
    this.started = true;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.animate);
  }

  stop(): void {
    this.started = false;
    cancelAnimationFrame(this.raf);
  }

  /** Render N frames synchronously-ish (used by capture tooling). */
  waitFrames(n: number): Promise<number> {
    return new Promise((resolve) => {
      const target = this.frames + Math.max(1, n);
      const check = (): void => {
        if (this.frames >= target) resolve(this.frames);
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  }

  getStats(): Record<string, number | string> {
    const info = this.renderer.info;
    return {
      quality: this.quality,
      theme: this.theme,
      frames: this.frames,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      books: this.books.bookCount,
      readerLoaded: this.reader.loaded ? 1 : 0,
      readerTriangles: this.reader.getMetrics().triangles,
      readerCastShadow: this.reader.getMetrics().castShadow ? 1 : 0,
      readerReceiveShadow: this.reader.getMetrics().receiveShadow ? 1 : 0,
      pixelRatio: this.renderer.getPixelRatio(),
      canvasWidth: this.renderer.domElement.width,
      canvasHeight: this.renderer.domElement.height,
      cameraPosition: this.camera.position.toArray().map((v) => Number(v.toFixed(2))).join(','),
      cameraTarget: this.cameraRig.controls.target.toArray().map((v) => Number(v.toFixed(2))).join(','),
      cameraFov: Number(this.camera.fov.toFixed(1))
    };
  }

  /** Resolves once the reader GLB has loaded (or failed) — used by capture tooling. */
  waitReader(): Promise<boolean> {
    return this.readerLoad;
  }

  getReaderInfo(): ReaderMetrics & { pose: ReturnType<ReaderCharacter['getPose']> } {
    return { ...this.reader.getMetrics(), pose: this.reader.getPose() };
  }

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.resizeHandler);
    window.removeEventListener('orientationchange', this.resizeHandler);
    this.discoveries.dispose();
    this.renderer.dispose();
  }
}

export { DIM };
