import * as THREE from 'three';
import {
  buildLibraryInteractions,
  findNearestLibraryInteraction,
  type FurnitureInteractionTarget
} from '../library/FurnitureInteraction';
import {
  buildLibraryColliders,
  resolveLibraryMovement,
  type OrientedCollider
} from '../library/LibraryCollision';
import type { FurniturePlacement, RoomBounds } from '../library/LibrarySpace';
import type { ReaderCharacter } from '../scene/reader';
import { isSeatedCharacterState, type CharacterState } from './CharacterState';

export const LIBRARY_WALK_SPEED = 1.45;
export const LIBRARY_PLAYER_RADIUS = 0.27;

/* PR #16 — calm, cohesive third-person camera shared by rooms & the shared building. */
export const CAMERA_PITCH_MIN = 0.18;
export const CAMERA_PITCH_MAX = 0.72;
export const CAMERA_PITCH_DEFAULT = 0.3;
export const CAMERA_DISTANCE_DEFAULT = 4.4;
export const CAMERA_DISTANCE_SEATED = 3.3;
const CAMERA_YAW_PER_PX = 0.0042;
const CAMERA_PITCH_PER_PX = 0.003;
const CAMERA_ANGLE_LAMBDA = 14;
const CAMERA_FOLLOW_LAMBDA = 7;
/** Touch starts on the right half rotate the camera; the lower-left is the joystick. */
const DRAG_RIGHT_HALF_RATIO = 0.5;

const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight'
]);

function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
}

export interface CharacterPromptInfo {
  id: string;
  label: string;
  labelKo: string;
  kind: 'sit' | 'desk' | 'bookshelf' | 'stand' | 'door';
  target: FurnitureInteractionTarget | null;
  door?: DoorInteractionTarget | null;
}

/**
 * A doorway the character can walk up to and activate with [E] / TAP.
 * Used for both room doors inside the shared building (입장하기) and the
 * exit door inside a personal room (나가기).
 */
export interface DoorInteractionTarget {
  id: string;
  kind: 'enter' | 'exit';
  /** World XZ of the spot where the prompt appears (in front of the door). */
  interactX: number;
  interactZ: number;
  /** Facing angle toward the door (radians, 0 = +Z). */
  interactYaw: number;
  radius: number;
  label: string;
  labelKo: string;
}

export interface CharacterControllerCallbacks {
  onStateChange?: (state: CharacterState, target: FurnitureInteractionTarget | null) => void;
  onPromptChange?: (prompt: CharacterPromptInfo | null) => void;
  onInteractFurniture?: (target: FurnitureInteractionTarget, state: CharacterState) => void;
  onDoorInteract?: (target: DoorInteractionTarget) => void;
}

export interface CharacterControllerOptions {
  /** Set false when the placement list is used only for collision (e.g. shared-building decor). */
  furnitureInteractions?: boolean;
  /** Additional static OBB colliders that are not furniture placements (e.g. archway pilasters). */
  extraColliders?: OrientedCollider[];
}

export interface CharacterDebugSnapshot {
  active: boolean;
  state: CharacterState;
  x: number;
  y: number;
  z: number;
  yaw: number;
  camYaw: number;
  camPitch: number;
  camDistance: number;
  prompt: string | null;
  activeTargetId: string | null;
}

export class CharacterController {
  private readonly canvas: HTMLCanvasElement;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly reader: ReaderCharacter;
  private readonly bounds: RoomBounds;
  private readonly cb: CharacterControllerCallbacks;

  private readonly furnitureInteractionsEnabled: boolean;
  private readonly extraColliders: OrientedCollider[];
  private colliders: OrientedCollider[] = [];
  private interactions: FurnitureInteractionTarget[] = [];

  private enabled = false;
  private state: CharacterState = 'IDLE';
  private activeTarget: FurnitureInteractionTarget | null = null;
  private doorTarget: DoorInteractionTarget | null = null;
  private currentPrompt: CharacterPromptInfo | null = null;

  private px = 0;
  private pz = 1.6;
  private yaw = Math.PI;
  private targetYaw = Math.PI;
  private vx = 0;
  private vz = 0;
  private stridePhase = 0;

  private camYaw = Math.PI;
  private camYawTarget = Math.PI;
  private camPitch = CAMERA_PITCH_DEFAULT;
  private camPitchTarget = CAMERA_PITCH_DEFAULT;
  private camDistance = CAMERA_DISTANCE_DEFAULT;
  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly desiredCamTarget = new THREE.Vector3();

  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;

  private dragPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(
    canvas: HTMLCanvasElement,
    camera: THREE.PerspectiveCamera,
    reader: ReaderCharacter,
    bounds: RoomBounds,
    placements: FurniturePlacement[],
    callbacks: CharacterControllerCallbacks = {},
    options: CharacterControllerOptions = {}
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.reader = reader;
    this.bounds = bounds;
    this.cb = callbacks;
    this.furnitureInteractionsEnabled = options.furnitureInteractions !== false;
    this.extraColliders = options.extraColliders ? [...options.extraColliders] : [];

    this.updateLayout(placements);
    const spawn = resolveLibraryMovement(0, bounds.halfDepth * 0.42, LIBRARY_PLAYER_RADIUS, this.colliders, this.bounds);
    this.px = spawn.x;
    this.pz = spawn.z;
    this.reader.group.position.set(this.px, 0, this.pz);
    this.reader.setFacingYaw(this.yaw);
    this.snapCamera();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.dragPointerId = null;
    if (enabled) {
      this.snapCamera();
      this.recomputePrompt(true);
    } else {
      this.camYawTarget = this.camYaw;
      this.camPitchTarget = this.camPitch;
      this.vx = 0;
      this.vz = 0;
      this.reader.setLocomotion({ moving: false, speed: 0, stridePhase: this.stridePhase });
      this.setPrompt(null);
    }
  }

  updateLayout(placements: FurniturePlacement[]): void {
    this.colliders = [...buildLibraryColliders(placements), ...this.extraColliders];
    this.interactions = this.furnitureInteractionsEnabled
      ? buildLibraryInteractions(placements, this.bounds)
      : [];
    if (!isSeatedCharacterState(this.state)) {
      const resolved = resolveLibraryMovement(this.px, this.pz, LIBRARY_PLAYER_RADIUS, this.colliders, this.bounds);
      this.px = resolved.x;
      this.pz = resolved.z;
      this.reader.group.position.x = this.px;
      this.reader.group.position.z = this.pz;
    }
    this.recomputePrompt(true);
  }

  setJoystick(x: number, y: number): void {
    this.joyX = Math.max(-1, Math.min(1, x));
    this.joyY = Math.max(-1, Math.min(1, y));
  }

  /** Sets (or clears) the single doorway prompt this scene offers the character. */
  setDoorTarget(target: DoorInteractionTarget | null): void {
    const prevId = this.doorTarget ? `${this.doorTarget.id}:${this.doorTarget.labelKo}` : '';
    const nextId = target ? `${target.id}:${target.labelKo}` : '';
    if (prevId === nextId) return;
    this.doorTarget = target;
    this.recomputePrompt(true);
  }

  getDoorTarget(): DoorInteractionTarget | null {
    return this.doorTarget;
  }

  private doorDistance(door: DoorInteractionTarget): number {
    return Math.hypot(door.interactX - this.px, door.interactZ - this.pz);
  }

  private findNearestDoor(): DoorInteractionTarget | null {
    if (!this.doorTarget) return null;
    return this.doorDistance(this.doorTarget) <= this.doorTarget.radius ? this.doorTarget : null;
  }

  debugTeleport(x: number, z: number, yaw?: number): void {
    if (isSeatedCharacterState(this.state)) this.standUp();
    const resolved = resolveLibraryMovement(x, z, LIBRARY_PLAYER_RADIUS, this.colliders, this.bounds);
    this.px = resolved.x;
    this.pz = resolved.z;
    if (yaw !== undefined) {
      this.yaw = yaw;
      this.targetYaw = yaw;
      this.camYaw = yaw;
      this.camYawTarget = yaw;
    }
    this.reader.group.position.x = this.px;
    this.reader.group.position.z = this.pz;
    this.reader.setFacingYaw(this.yaw);
    this.snapCamera();
    this.recomputePrompt(true);
  }

  setCameraAngles(camYaw: number, camPitch = CAMERA_PITCH_DEFAULT, camDistance = CAMERA_DISTANCE_DEFAULT): void {
    this.camYaw = camYaw;
    this.camYawTarget = camYaw;
    this.camPitch = Math.max(CAMERA_PITCH_MIN, Math.min(CAMERA_PITCH_MAX, camPitch));
    this.camPitchTarget = this.camPitch;
    this.camDistance = Math.max(2.1, Math.min(6.4, camDistance));
    this.snapCamera();
  }

  getState(): CharacterState {
    return this.state;
  }

  getCharacterWorldPosition(): THREE.Vector3 {
    return this.reader.group.position;
  }

  getSnapshot(): CharacterDebugSnapshot {
    return {
      active: this.enabled,
      state: this.state,
      x: Number(this.px.toFixed(3)),
      y: Number(this.reader.group.position.y.toFixed(3)),
      z: Number(this.pz.toFixed(3)),
      yaw: Number(this.yaw.toFixed(3)),
      camYaw: Number(this.camYaw.toFixed(3)),
      camPitch: Number(this.camPitch.toFixed(3)),
      camDistance: Number(this.camDistance.toFixed(2)),
      prompt: this.currentPrompt ? this.currentPrompt.labelKo : null,
      activeTargetId: this.activeTarget ? this.activeTarget.id : null
    };
  }

  interact(): boolean {
    if (!this.enabled) return false;
    if (isSeatedCharacterState(this.state)) {
      this.standUp();
      return true;
    }
    const nearest = findNearestLibraryInteraction(this.interactions, this.px, this.pz);
    const door = this.findNearestDoor();
    if (door && (!nearest || this.doorDistance(door) <= Math.hypot(nearest.interactX - this.px, nearest.interactZ - this.pz))) {
      this.vx = 0;
      this.vz = 0;
      this.reader.setLocomotion({ moving: false, speed: 0, stridePhase: this.stridePhase });
      this.yaw = door.interactYaw;
      this.targetYaw = door.interactYaw;
      this.reader.setFacingYaw(this.yaw);
      this.cb.onDoorInteract?.(door);
      return true;
    }
    if (!nearest) return false;

    this.vx = 0;
    this.vz = 0;
    this.reader.setLocomotion({ moving: false, speed: 0, stridePhase: this.stridePhase });

    if (nearest.interactionType === 'sit') {
      this.activeTarget = nearest;
      this.px = nearest.interactX;
      this.pz = nearest.interactZ;
      this.yaw = nearest.interactYaw;
      this.targetYaw = nearest.interactYaw;
      this.reader.group.position.x = this.px;
      this.reader.group.position.z = this.pz;
      this.reader.setFacingYaw(this.yaw);
      this.reader.setSeated(true, nearest.seatHeight ?? 0.45);
      this.reader.setReading(false);
      this.setState('SITTING', nearest);
      this.cb.onInteractFurniture?.(nearest, 'SITTING');
      this.recomputePrompt(true);
      return true;
    }

    if (nearest.interactionType === 'desk') {
      this.activeTarget = nearest;
      this.px = nearest.interactX;
      this.pz = nearest.interactZ;
      this.yaw = nearest.interactYaw;
      this.targetYaw = nearest.interactYaw;
      this.reader.group.position.x = this.px;
      this.reader.group.position.z = this.pz;
      this.reader.setFacingYaw(this.yaw);
      if (nearest.seatHeight !== undefined) {
        this.reader.setSeated(true, nearest.seatHeight);
        this.reader.setReading(true);
        this.setState('WRITING', nearest);
        this.cb.onInteractFurniture?.(nearest, 'WRITING');
      } else {
        this.reader.setSeated(false);
        this.reader.setReading(true);
        this.setState('READING', nearest);
        this.cb.onInteractFurniture?.(nearest, 'READING');
      }
      this.recomputePrompt(true);
      return true;
    }

    if (nearest.interactionType === 'bookshelf') {
      this.activeTarget = nearest;
      this.yaw = nearest.interactYaw;
      this.targetYaw = nearest.interactYaw;
      this.reader.setFacingYaw(this.yaw);
      this.reader.setReading(true);
      this.setState('INTERACTING', nearest);
      this.cb.onInteractFurniture?.(nearest, 'INTERACTING');
      this.recomputePrompt(true);
      return true;
    }

    return false;
  }

  standUp(): void {
    if (!isSeatedCharacterState(this.state) && this.state !== 'INTERACTING') return;
    const target = this.activeTarget;
    this.reader.setReading(false);
    this.reader.setSeated(false);
    if (target && isSeatedCharacterState(this.state)) {
      const resolved = resolveLibraryMovement(
        target.standX,
        target.standZ,
        LIBRARY_PLAYER_RADIUS,
        this.colliders,
        this.bounds
      );
      this.px = resolved.x;
      this.pz = resolved.z;
      this.reader.group.position.x = this.px;
      this.reader.group.position.z = this.pz;
    }
    this.activeTarget = null;
    this.setState('IDLE', null);
    this.recomputePrompt(true);
  }

  private setState(next: CharacterState, target: FurnitureInteractionTarget | null): void {
    if (this.state === next && this.activeTarget === target) return;
    this.state = next;
    this.cb.onStateChange?.(next, target);
  }

  private setPrompt(next: CharacterPromptInfo | null): void {
    const prevKey = this.currentPrompt ? `${this.currentPrompt.id}:${this.currentPrompt.kind}:${this.currentPrompt.labelKo}` : '';
    const nextKey = next ? `${next.id}:${next.kind}:${next.labelKo}` : '';
    if (prevKey === nextKey) return;
    this.currentPrompt = next;
    this.cb.onPromptChange?.(next);
  }

  private recomputePrompt(force = false): void {
    if (!this.enabled) {
      if (force) this.setPrompt(null);
      return;
    }
    if (isSeatedCharacterState(this.state)) {
      this.setPrompt({
        id: 'stand',
        label: 'Stand Up',
        labelKo: '일어서기',
        kind: 'stand',
        target: this.activeTarget
      });
      return;
    }
    const nearest = findNearestLibraryInteraction(this.interactions, this.px, this.pz);
    const door = this.findNearestDoor();
    const doorCloser =
      !!door &&
      (!nearest || this.doorDistance(door) <= Math.hypot(nearest.interactX - this.px, nearest.interactZ - this.pz));
    if (door && doorCloser) {
      this.setPrompt({
        id: door.id,
        label: door.label,
        labelKo: door.labelKo,
        kind: 'door',
        target: null,
        door
      });
      return;
    }
    if (!nearest) {
      this.setPrompt(null);
      return;
    }
    this.setPrompt({
      id: nearest.id,
      label: nearest.label,
      labelKo: nearest.labelKo,
      kind: nearest.interactionType === 'sit' ? 'sit' : nearest.interactionType === 'desk' ? 'desk' : 'bookshelf',
      target: nearest
    });
  }

  private snapCamera(): void {
    const seated = isSeatedCharacterState(this.state);
    const dist = seated ? CAMERA_DISTANCE_SEATED : this.camDistance;
    const backX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const backZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);
    const upY = Math.sin(this.camPitch);
    const lookY = seated ? 0.95 : 1.18;

    this.camTarget.set(this.px, lookY, this.pz);
    this.camPos.set(
      this.px - backX * dist,
      lookY + 0.3 + upY * dist,
      this.pz - backZ * dist
    );
    this.clampCameraPos(this.camPos);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  private clampCameraPos(pos: THREE.Vector3): void {
    const pad = 0.28;
    pos.x = Math.max(-this.bounds.halfWidth + pad, Math.min(this.bounds.halfWidth - pad, pos.x));
    pos.z = Math.max(-this.bounds.halfDepth + pad, Math.min(this.bounds.halfDepth - pad, pos.z));
    pos.y = Math.max(0.55, Math.min(this.bounds.wallHeight - 0.3, pos.y));
  }

  update(dt: number, elapsed: number): void {
    this.reader.update(dt, elapsed);
    if (!this.enabled) return;

    const kForward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const kStrafe =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

    let inForward = kForward + this.joyY;
    let inStrafe = kStrafe + this.joyX;
    const len = Math.hypot(inForward, inStrafe);
    if (len > 1) {
      inForward /= len;
      inStrafe /= len;
    }

    const hasInput = len > 0.08;

    // Stand up first when movement input arrives while seated or interacting
    if (hasInput && (isSeatedCharacterState(this.state) || this.state === 'INTERACTING')) {
      this.standUp();
    }

    const fwdX = Math.sin(this.camYaw);
    const fwdZ = Math.cos(this.camYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    const desiredVx = hasInput ? (fwdX * inForward + rightX * inStrafe) * LIBRARY_WALK_SPEED : 0;
    const desiredVz = hasInput ? (fwdZ * inForward + rightZ * inStrafe) * LIBRARY_WALK_SPEED : 0;

    const accel = 1 - Math.exp(-(hasInput ? 12 : 14) * dt);
    this.vx += (desiredVx - this.vx) * accel;
    this.vz += (desiredVz - this.vz) * accel;

    const speed = Math.hypot(this.vx, this.vz);
    const moving = speed > 0.04 && !isSeatedCharacterState(this.state);

    if (moving) {
      const resolved = resolveLibraryMovement(
        this.px + this.vx * dt,
        this.pz + this.vz * dt,
        LIBRARY_PLAYER_RADIUS,
        this.colliders,
        this.bounds
      );
      this.px = resolved.x;
      this.pz = resolved.z;
      this.reader.group.position.x = this.px;
      this.reader.group.position.z = this.pz;

      if (hasInput) {
        const moveYaw = Math.atan2(desiredVx, desiredVz);
        this.targetYaw = moveYaw;
      }
      this.yaw += angleDelta(this.yaw, this.targetYaw) * (1 - Math.exp(-12 * dt));
      this.reader.setFacingYaw(this.yaw);
      this.stridePhase += dt * speed * 5.2;

      if (this.state !== 'WALKING') {
        this.setState('WALKING', null);
      }
    } else if (!isSeatedCharacterState(this.state) && this.state !== 'INTERACTING') {
      if (this.state !== 'IDLE') {
        this.setState('IDLE', null);
      }
    }

    // Cancel bookshelf interaction if player walks away
    if (this.state === 'INTERACTING' && this.activeTarget) {
      const d = Math.hypot(this.activeTarget.interactX - this.px, this.activeTarget.interactZ - this.pz);
      if (d > this.activeTarget.radius + 0.35) {
        this.reader.setReading(false);
        this.activeTarget = null;
        this.setState('IDLE', null);
      }
    }

    this.reader.setLocomotion({
      moving,
      speed,
      stridePhase: this.stridePhase
    });

    this.recomputePrompt();

    // PR #16 — camera yaw / pitch only move from a manual drag; ease toward the
    // dragged target so the view glides calmly (walking never spins the camera).
    const angleK = 1 - Math.exp(-CAMERA_ANGLE_LAMBDA * dt);
    this.camYaw += angleDelta(this.camYaw, this.camYawTarget) * angleK;
    this.camPitch += (this.camPitchTarget - this.camPitch) * angleK;

    // Third-person follow camera update
    const seated = isSeatedCharacterState(this.state);
    const dist = seated ? CAMERA_DISTANCE_SEATED : this.camDistance;
    const backX = Math.sin(this.camYaw) * Math.cos(this.camPitch);
    const backZ = Math.cos(this.camYaw) * Math.cos(this.camPitch);
    const upY = Math.sin(this.camPitch);
    const lookY = seated ? 0.95 : 1.18;

    this.desiredCamTarget.set(this.px, lookY, this.pz);
    this.desiredCamPos.set(
      this.px - backX * dist,
      lookY + 0.3 + upY * dist,
      this.pz - backZ * dist
    );
    this.clampCameraPos(this.desiredCamPos);

    const camLerp = 1 - Math.exp(-CAMERA_FOLLOW_LAMBDA * dt);
    this.camPos.lerp(this.desiredCamPos, camLerp);
    this.camTarget.lerp(this.desiredCamTarget, camLerp);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.enabled || isTypingTarget(e.target)) return;
    if (MOVE_KEYS.has(e.code)) {
      this.keys.add(e.code);
    } else if (e.code === 'KeyE' && !e.repeat) {
      this.interact();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.dragPointerId = null;
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return;
    } else {
      // Touch: only the right half rotates the camera; the lower-left zone belongs to the joystick.
      const rect = this.canvas.getBoundingClientRect();
      if (e.clientX - rect.left < rect.width * DRAG_RIGHT_HALF_RATIO) return;
    }
    if (this.dragPointerId !== null) return;
    this.dragPointerId = e.pointerId;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.enabled || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.camYawTarget -= dx * CAMERA_YAW_PER_PX;
    this.camPitchTarget = Math.max(
      CAMERA_PITCH_MIN,
      Math.min(CAMERA_PITCH_MAX, this.camPitchTarget + dy * CAMERA_PITCH_PER_PX)
    );
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.dragPointerId) {
      this.dragPointerId = null;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.enabled) return;
    e.preventDefault();
    this.camDistance = Math.max(2.1, Math.min(6.4, this.camDistance + e.deltaY * 0.0035));
  };

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
  }
}
