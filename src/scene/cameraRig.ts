import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { DIM, SHELF_X, SHELF_Z } from './dimensions';

/**
 * Hard envelope for the camera in scene space (metres). The camera must never
 * drop below the marble floor (an orbit drag upward used to push it under the
 * tables), never rise through the laylight, and never leave the shelf-lined
 * interior of the atrium.
 */
export const CAMERA_BOUNDS = {
  minX: -(SHELF_X - 0.45),
  maxX: SHELF_X - 0.45,
  minY: 0.55,
  maxY: DIM.height - 1.3,
  minZ: -(SHELF_Z - 0.45),
  maxZ: SHELF_Z - 0.45
} as const;
export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface CameraPreset {
  id: string;
  index: string;
  label: string;
  labelKo: string;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'entrance',
    index: '01',
    label: 'Entrance',
    labelKo: '입구 전경',
    pos: [0, 2.55, 11.15],
    target: [0, 6.8, -7.5],
    fov: 64
  },
  {
    id: 'aisle',
    index: '02',
    label: 'Central Aisle',
    labelKo: '중앙 통로',
    pos: [0, 1.72, 5.4],
    target: [0, 2.55, -6.0],
    fov: 60
  },
  {
    id: 'table',
    index: '03',
    label: 'Reading Table',
    labelKo: '열람 책상',
    pos: [-1.5, 1.62, 5.2],
    target: [-3.7, 0.72, 2.25],
    fov: 48
  },
  {
    id: 'gallery',
    index: '04',
    label: 'Gallery · Tier 3',
    labelKo: '3층 회랑',
    pos: [7.1, 11.62, 6.6],
    target: [-2.8, 8.8, -3.4],
    fov: 62
  },
  {
    id: 'lookup',
    index: '05',
    label: 'Skylight Look-Up',
    labelKo: '천창 올려보기',
    pos: [0.45, 1.5, 4.5],
    target: [0.0, 14.4, -2.6],
    fov: 76
  },
  {
    id: 'reader',
    index: '06',
    label: 'Reader',
    labelKo: '열람자 클로즈업',
    pos: [-2.768, 1.36, 4.759],
    target: [-2.687, 1.12, 2.667],
    fov: 36
  }
];

interface Tween {
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  fromFov: number;
  toFov: number;
  t: number;
  duration: number;
}

const easeInOutCubic = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private tween: Tween | null = null;
  private userInterrupted = false;
  private cinematicMode = false;
  activePreset = CAMERA_PRESETS[0].id;

  /* ---- Explore follow camera (Milestone 1) ---- */
  private followMode = false;
  private followPos = new THREE.Vector3();
  private followTarget = new THREE.Vector3();
  private followFov = 55;

  constructor(camera: THREE.PerspectiveCamera, domElement: HTMLElement) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.7;
    this.controls.panSpeed = 0.6;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 26;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = 3.05;
    this.controls.screenSpacePanning = false;
    this.controls.zoomToCursor = false;
    this.controls.enablePan = true;

    this.controls.addEventListener('start', () => {
      if (this.tween) {
        this.tween = null;
        this.userInterrupted = true;
      }
    });

    // OrbitControls also calls update() from its own pointer/wheel handlers,
    // outside the render loop — clamp right there too so the camera position is
    // never transiently outside the envelope, not even between frames.
    this.controls.addEventListener('change', () => {
      if (this.clampCamera()) this.camera.lookAt(this.controls.target);
    });
  }

  applyPreset(preset: CameraPreset, instant = false): void {
    if (this.followMode) this.setFollowMode(false);
    this.activePreset = preset.id;
    const toPos = new THREE.Vector3(...preset.pos);
    const toTarget = new THREE.Vector3(...preset.target);
    if (instant) {
      this.tween = null;
      this.camera.position.copy(toPos);
      this.controls.target.copy(toTarget);
      this.camera.fov = preset.fov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.clampCamera();
      this.camera.lookAt(this.controls.target);
      return;
    }
    this.tween = {
      fromPos: this.camera.position.clone(),
      toPos,
      fromTarget: this.controls.target.clone(),
      toTarget,
      fromFov: this.camera.fov,
      toFov: preset.fov,
      t: 0,
      duration: 1.7
    };
    this.userInterrupted = false;
  }

  /** Temporarily transfers camera ownership to a scripted opening sequence. */
  beginCinematic(): CameraPose {
    const pose: CameraPose = {
      position: this.camera.position.toArray() as [number, number, number],
      target: this.controls.target.toArray() as [number, number, number],
      fov: this.camera.fov
    };
    if (this.followMode) this.setFollowMode(false);
    this.tween = null;
    this.cinematicMode = true;
    this.controls.enabled = false;
    return pose;
  }

  /** Apply a camera pose while the cinematic owns the camera. */
  setCinematicPose(pose: CameraPose): void {
    if (!this.cinematicMode) return;
    this.camera.position.set(...pose.position);
    this.controls.target.set(...pose.target);
    this.camera.fov = pose.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.controls.target);
  }

  /** Return camera ownership to the player, restoring the pre-intro view. */
  endCinematic(pose?: CameraPose): void {
    if (!this.cinematicMode) return;
    this.cinematicMode = false;
    this.controls.enabled = true;
    if (pose) {
      this.camera.position.set(...pose.position);
      this.controls.target.set(...pose.target);
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  /**
   * Switch between orbit mode and the third-person explore follow camera.
   * Follow frames are fed by `updateFollow`; the orbit controls are parked so
   * they cannot fight the follow position. The orbit envelope (including the
   * `y >= 0.55` marble-floor clamp) still applies to every follow frame.
   */
  setFollowMode(active: boolean): void {
    if (this.followMode === active) return;
    this.followMode = active;
    this.controls.enabled = !active;
    if (active) {
      this.tween = null;
      this.followPos.copy(this.camera.position);
      this.followTarget.copy(this.controls.target);
    }
  }

  get isFollowing(): boolean {
    return this.followMode;
  }

  /** Damped third-person follow frame; clamps to the atrium envelope & floor. */
  updateFollow(desiredPos: THREE.Vector3, desiredTarget: THREE.Vector3, dt: number, fov = 58): void {
    if (!this.followMode) return;
    // PR #16: calmer position/target follow (was 3.4 / 5.2) so the view settles gently.
    const kp = 1 - Math.exp(-3.0 * dt);
    const kt = 1 - Math.exp(-4.6 * dt);
    this.followFov = fov;
    this.followPos.lerp(desiredPos, kp);
    this.followTarget.lerp(desiredTarget, kt);
    this.camera.position.copy(this.followPos);
    this.clampCamera();
    this.followPos.copy(this.camera.position);
    this.controls.target.copy(this.followTarget);
    if (Math.abs(this.camera.fov - this.followFov) > 0.01) {
      this.camera.fov += (this.followFov - this.camera.fov) * kp;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.followTarget);
  }

  setViewport(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    if (this.cinematicMode || this.followMode) return;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + dt / tw.duration);
      const k = easeInOutCubic(tw.t);
      this.camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
      this.controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
      const fov = tw.fromFov + (tw.toFov - tw.fromFov) * k;
      if (Math.abs(fov - this.camera.fov) > 0.001) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      if (tw.t >= 1) this.tween = null;
      this.clampCamera();
    }
    this.controls.update();

    // keep the orbit target inside the building envelope
    const t = this.controls.target;
    const maxTargetX = SHELF_X - 0.7;
    t.x = THREE.MathUtils.clamp(t.x, -maxTargetX, maxTargetX);
    t.y = THREE.MathUtils.clamp(t.y, 0.3, 17.2);
    t.z = THREE.MathUtils.clamp(t.z, -12.2, 12.2);

    // hard floor / ceiling / wall clamp on every frame, right after the orbit
    // has moved the camera — then re-aim at the (clamped) target so the view
    // keeps framing the room instead of snapping sideways when the clamp hits.
    if (this.clampCamera()) this.camera.lookAt(t);
  }

  /** Returns true when any axis had to be clamped. */
  private clampCamera(): boolean {
    const p = this.camera.position;
    const x = THREE.MathUtils.clamp(p.x, CAMERA_BOUNDS.minX, CAMERA_BOUNDS.maxX);
    const y = THREE.MathUtils.clamp(p.y, CAMERA_BOUNDS.minY, CAMERA_BOUNDS.maxY);
    const z = THREE.MathUtils.clamp(p.z, CAMERA_BOUNDS.minZ, CAMERA_BOUNDS.maxZ);
    const hit = x !== p.x || y !== p.y || z !== p.z;
    if (hit) p.set(x, y, z);
    return hit;
  }

  get isTweening(): boolean {
    return this.tween !== null;
  }

  get wasInterrupted(): boolean {
    return this.userInterrupted;
  }
}
