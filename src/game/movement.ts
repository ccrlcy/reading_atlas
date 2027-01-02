/**
 * Reading Atlas — Explore (Walk) mode controller (Milestone 1).
 *
 * - WASD / Arrow keys (desktop) + hairline floating virtual joystick (touch, see ui/joystick.ts)
 * - Camera-relative movement inside the atrium bounds (x ±5.1, z ±12.8) with AABB
 *   collision against the eight reading tables and all 24 reading chairs.
 * - Smooth facing turn, gentle stride bob / lean (via ReaderCharacter hooks) and
 *   clean AnimationMixer hand-off points for the rigged A-pose GLB.
 * - Third-person follow camera fed into CameraRig.updateFollow — the rig's own
 *   envelope clamp (y ≥ 0.55 marble floor, walls, laylight) still applies to
 *   every follow frame.
 * - PR #16 — calm, decoupled camera: walking never auto-spins the camera behind the
 *   reader. Camera yaw / pitch move only from a gentle manual drag (mouse anywhere on
 *   the canvas; touch on the right half, leaving the lower-left zone to the joystick)
 *   and ease toward the dragged target with exponential damping.
 */
import * as THREE from 'three';
import type { CameraRig } from '../scene/cameraRig';
import type { ReaderCharacter } from '../scene/reader';
import { TABLE_HALF, TABLE_X, TABLE_Z, type SeatSpot } from '../scene/furniture';
import { SHELF_X } from '../scene/dimensions';
import { findNearestAnchor, type AnchorKind, type InteractableAnchor } from './anchors';

export const MOVEMENT_BOUNDS = {
  minX: -(SHELF_X - 0.6),
  maxX: SHELF_X - 0.6,
  minZ: -12.8,
  maxZ: 12.8
} as const;
export const WALK_SPEED_MPS = 1.15; // docs/CHARACTER_SPEC.md — Walk clip, slow library stride
export const PLAYER_RADIUS = 0.27;
const CAMERA_FLOOR_MIN_Y = 0.55;

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ExplorePrompt {
  id: string;
  kind: AnchorKind | 'stand';
  label: string;
  anchor: InteractableAnchor | null;
}

export interface ExploreCallbacks {
  /** Fired only when the proximity prompt changes (or clears). */
  onPrompt?: (prompt: ExplorePrompt | null) => void;
  /** Fired once when movement input starts (used to clear the quiet-sit emote). */
  onMoveStart?: () => void;
  onSeatChange?: (seated: boolean) => void;
  /** Movement / interaction is paused while a drawer is open. */
  canAct?: () => boolean;
}

export interface ExploreSnapshot {
  active: boolean;
  seated: boolean;
  seatId: string | null;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  stridePhase: number;
  camX: number;
  camY: number;
  camZ: number;
  camYaw: number;
  camPitch: number;
  following: boolean;
  prompt: { id: string; kind: string; label: string } | null;
}

const CAM = {
  dist: 4.4,
  distSeated: 3.3,
  lookHeight: 1.16,
  lookHeightSeated: 0.92,
  lookAhead: 0.35,
  fov: 58,
  pitch: 0.31,
  pitchMin: 0.18,
  pitchMax: 0.72,
  yawPerPx: 0.0042,
  pitchPerPx: 0.003,
  angleLambda: 14
} as const;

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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
}

export function buildAtriumColliders(seats: SeatSpot[]): ColliderBox[] {
  const boxes: ColliderBox[] = [];
  for (const tx of TABLE_X) {
    for (const tz of TABLE_Z) {
      boxes.push({
        minX: tx - TABLE_HALF.x,
        maxX: tx + TABLE_HALF.x,
        minZ: tz - TABLE_HALF.z,
        maxZ: tz + TABLE_HALF.z
      });
    }
  }
  for (const s of seats) {
    // chair seat 0.46 m square sits on the anchor; a touch of slack for the backrest
    boxes.push({ minX: s.x - 0.25, maxX: s.x + 0.25, minZ: s.z - 0.25, maxZ: s.z + 0.25 });
  }
  return boxes;
}

export class ExploreController {
  active = false;
  seated = false;

  private readonly anchors: InteractableAnchor[];
  private readonly colliders: ColliderBox[];
  private readonly cameraRig: CameraRig;
  private readonly reader: ReaderCharacter;
  private readonly cb: ExploreCallbacks;

  private px: number;
  private pz: number;
  private yaw: number;
  private targetYaw: number;
  private camYaw: number;
  private camYawTarget: number;
  private camPitch: number = CAM.pitch;
  private camPitchTarget: number = CAM.pitch;
  private autoTurnYaw: number | null = null;
  private readonly dragSurface: HTMLElement;
  private dragPointerId: number | null = null;
  private dragLastX = 0;
  private dragLastY = 0;
  private hasWalked = false;

  private vx = 0;
  private vz = 0;
  private speed = 0;
  private stridePhase = 0;
  private wasInputActive = false;

  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;

  private seatAnchor: InteractableAnchor | null = null;
  private prompt: ExplorePrompt | null = null;
  private promptKey = '';

  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredTarget = new THREE.Vector3();

  constructor(
    cameraRig: CameraRig,
    reader: ReaderCharacter,
    seats: SeatSpot[],
    anchors: InteractableAnchor[],
    callbacks: ExploreCallbacks = {}
  ) {
    this.cameraRig = cameraRig;
    this.reader = reader;
    this.anchors = anchors;
    this.colliders = buildAtriumColliders(seats);
    this.cb = callbacks;

    // Start from the reader's current placement in the atrium.
    this.px = THREE.MathUtils.clamp(reader.group.position.x, MOVEMENT_BOUNDS.minX, MOVEMENT_BOUNDS.maxX);
    this.pz = THREE.MathUtils.clamp(reader.group.position.z, MOVEMENT_BOUNDS.minZ, MOVEMENT_BOUNDS.maxZ);
    this.yaw = reader.group.rotation.y;
    this.targetYaw = this.yaw;
    this.camYaw = this.yaw;
    this.camYawTarget = this.camYaw;

    // The Canvas the rig's OrbitControls listens on — camera drag lives on the same surface.
    this.dragSurface = cameraRig.controls.domElement as HTMLElement;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.dragSurface.addEventListener('pointerdown', this.onDragPointerDown);
    window.addEventListener('pointermove', this.onDragPointerMove);
    window.addEventListener('pointerup', this.onDragPointerUp);
    window.addEventListener('pointercancel', this.onDragPointerUp);
  }

  /* ---------------- public control ---------------- */

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      this.cameraRig.setFollowMode(true);
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.dragPointerId = null;
      if (!this.hasWalked) {
        // First entry: turn to face down the central aisle (−Z) so the follow
        // camera opens onto the same hero view as the 01 Entrance preset.
        this.autoTurnYaw = Math.PI;
        this.targetYaw = Math.PI;
        this.camYaw = Math.PI;
        this.camYawTarget = Math.PI;
        this.camPitch = CAM.pitch;
        this.camPitchTarget = CAM.pitch;
      }
      this.recomputePrompt(true);
    } else {
      if (this.seated) this.standUp();
      this.keys.clear();
      this.joyX = 0;
      this.joyY = 0;
      this.dragPointerId = null;
      this.autoTurnYaw = null;
      this.vx = 0;
      this.vz = 0;
      this.speed = 0;
      this.wasInputActive = false;
      this.cameraRig.setFollowMode(false);
      this.reader.setLocomotion({ moving: false, speed: 0, stridePhase: this.stridePhase });
      this.reader.setSeated(false);
      this.reader.setReading(false);
      this.reader.releaseFacing();
      this.setPrompt(null, true);
    }
  }

  setJoystick(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.joyX = x / len;
      this.joyY = y / len;
    } else {
      this.joyX = x;
      this.joyY = y;
    }
  }

  clearInput(): void {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
  }

  /** Turn in place toward an anchor (desk / shelf / portal). */
  faceAnchor(anchor: InteractableAnchor): void {
    this.targetYaw = anchor.yaw;
    this.autoTurnYaw = anchor.yaw;
    this.vx = 0;
    this.vz = 0;
  }

  sitAt(anchor: InteractableAnchor): void {
    if (anchor.kind !== 'seat') return;
    this.seated = true;
    this.seatAnchor = anchor;
    this.px = anchor.position[0];
    this.pz = anchor.position[2];
    this.yaw = anchor.yaw;
    this.targetYaw = anchor.yaw;
    this.autoTurnYaw = null;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.reader.setSeated(true, anchor.seatHeight ?? 0.45);
    this.reader.setFacingYaw(anchor.yaw);
    this.reader.group.position.x = this.px;
    this.reader.group.position.z = this.pz;
    this.cb.onSeatChange?.(true);
    this.recomputePrompt(true);
  }

  standUp(): void {
    if (!this.seated) return;
    const anchor = this.seatAnchor;
    const stand = anchor?.standPoint ?? [this.px, this.pz];
    this.px = THREE.MathUtils.clamp(stand[0], MOVEMENT_BOUNDS.minX, MOVEMENT_BOUNDS.maxX);
    this.pz = THREE.MathUtils.clamp(stand[1], MOVEMENT_BOUNDS.minZ, MOVEMENT_BOUNDS.maxZ);
    this.seated = false;
    this.seatAnchor = null;
    this.reader.setSeated(false);
    this.reader.group.position.x = this.px;
    this.reader.group.position.z = this.pz;
    this.cb.onSeatChange?.(false);
    this.recomputePrompt(true);
  }

  setReading(open: boolean): void {
    this.reader.setReading(open);
  }

  /** Verification helper — place the reader upright at a free spot (no input simulation). */
  debugTeleport(x: number, z: number, yaw?: number): void {
    if (this.seated) this.standUp();
    this.px = THREE.MathUtils.clamp(x, MOVEMENT_BOUNDS.minX, MOVEMENT_BOUNDS.maxX);
    this.pz = THREE.MathUtils.clamp(z, MOVEMENT_BOUNDS.minZ, MOVEMENT_BOUNDS.maxZ);
    if (yaw !== undefined) {
      this.yaw = yaw;
      this.targetYaw = yaw;
      this.autoTurnYaw = null;
      this.camYaw = yaw;
      this.camYawTarget = yaw;
    }
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.reader.group.position.x = this.px;
    this.reader.group.position.z = this.pz;
    this.reader.setFacingYaw(this.yaw);
    this.recomputePrompt(true);
  }

  /** The anchor currently offered by the prompt (seat / desk / shelf / portal). */
  getCurrentAnchor(): InteractableAnchor | null {
    if (this.seated) return this.seatAnchor;
    return this.prompt?.anchor ?? null;
  }

  getPrompt(): ExplorePrompt | null {
    return this.prompt;
  }

  /* ---------------- input ---------------- */

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!MOVE_KEYS.has(e.code)) return;
    if (isTypingTarget(e.target)) return;
    if (!this.active || !(this.cb.canAct?.() ?? true)) return;
    this.keys.add(e.code);
    if (e.code.startsWith('Arrow')) e.preventDefault();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (MOVE_KEYS.has(e.code)) this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.dragPointerId = null;
  };

  /* ---------------- manual camera drag ---------------- */

  private onDragPointerDown = (e: PointerEvent): void => {
    if (!this.active || !(this.cb.canAct?.() ?? true)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.pointerType !== 'mouse') {
      // Touch: only the right half rotates the camera; the lower-left zone is the joystick.
      const rect = this.dragSurface.getBoundingClientRect();
      if (e.clientX - rect.left < rect.width * DRAG_RIGHT_HALF_RATIO) return;
    }
    if (this.dragPointerId !== null) return;
    this.dragPointerId = e.pointerId;
    this.dragLastX = e.clientX;
    this.dragLastY = e.clientY;
  };

  private onDragPointerMove = (e: PointerEvent): void => {
    if (this.dragPointerId === null || e.pointerId !== this.dragPointerId) return;
    const dx = e.clientX - this.dragLastX;
    const dy = e.clientY - this.dragLastY;
    this.dragLastX = e.clientX;
    this.dragLastY = e.clientY;
    this.camYawTarget -= dx * CAM.yawPerPx;
    this.camPitchTarget = THREE.MathUtils.clamp(
      this.camPitchTarget + dy * CAM.pitchPerPx,
      CAM.pitchMin,
      CAM.pitchMax
    );
  };

  private onDragPointerUp = (e: PointerEvent): void => {
    if (this.dragPointerId !== null && e.pointerId === this.dragPointerId) {
      this.dragPointerId = null;
    }
  };

  /* ---------------- per-frame update ---------------- */

  update(dt: number): void {
    if (!this.active) return;
    const canAct = this.cb.canAct?.() ?? true;

    let forward = 0;
    let right = 0;
    if (canAct) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
      forward += this.joyY;
      right += this.joyX;
    }
    let inputMag = Math.hypot(forward, right);
    if (inputMag > 1) {
      forward /= inputMag;
      right /= inputMag;
      inputMag = 1;
    }
    const hasInput = inputMag > 0.08;

    if (hasInput && this.seated) this.standUp();

    if (hasInput && !this.wasInputActive) this.cb.onMoveStart?.();
    this.wasInputActive = hasInput;

    // Camera-relative movement basis (forward = view direction on XZ).
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    const rx = -fz;
    const rz = fx;
    let dirX = fx * forward + rx * right;
    let dirZ = fz * forward + rz * right;
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 1) {
      dirX /= dirLen;
      dirZ /= dirLen;
    }

    const targetVx = dirX * WALK_SPEED_MPS;
    const targetVz = dirZ * WALK_SPEED_MPS;
    const accel = 1 - Math.exp(-(hasInput ? 10 : 14) * dt);
    this.vx += (targetVx - this.vx) * accel;
    this.vz += (targetVz - this.vz) * accel;
    if (Math.abs(this.vx) < 0.001) this.vx = 0;
    if (Math.abs(this.vz) < 0.001) this.vz = 0;

    // Per-axis AABB slide so furniture blocks without stopping diagonal motion dead.
    const nextX = THREE.MathUtils.clamp(this.px + this.vx * dt, MOVEMENT_BOUNDS.minX, MOVEMENT_BOUNDS.maxX);
    if (!this.collides(nextX, this.pz)) this.px = nextX;
    else this.vx = 0;
    const nextZ = THREE.MathUtils.clamp(this.pz + this.vz * dt, MOVEMENT_BOUNDS.minZ, MOVEMENT_BOUNDS.maxZ);
    if (!this.collides(this.px, nextZ)) this.pz = nextZ;
    else this.vz = 0;

    this.speed = Math.hypot(this.vx, this.vz);
    const moving = this.speed > 0.12;

    // Facing: toward movement direction, or toward an auto-turn target when idle.
    if (moving) {
      this.targetYaw = Math.atan2(this.vx, this.vz);
      this.autoTurnYaw = null;
    }
    if (moving || this.autoTurnYaw !== null) {
      const turn = this.autoTurnYaw !== null ? 6.5 : 10.5;
      this.yaw += angleDelta(this.yaw, this.targetYaw) * (1 - Math.exp(-turn * dt));
      if (this.autoTurnYaw !== null && Math.abs(angleDelta(this.yaw, this.autoTurnYaw)) < 0.015) {
        this.yaw = this.autoTurnYaw;
        this.autoTurnYaw = null;
      }
    }

    if (moving) this.stridePhase += this.speed * 4.4 * dt;
    if (this.hasWalked === false && (moving || Math.abs(angleDelta(this.yaw, Math.PI)) < 0.02)) {
      this.hasWalked = true;
    }

    // Drive the reader pose hooks.
    this.reader.setFacingYaw(this.yaw);
    this.reader.setLocomotion({ moving, speed: this.speed, stridePhase: this.stridePhase });
    this.reader.group.position.x = this.px;
    this.reader.group.position.z = this.pz;

    // Camera yaw / pitch are fully decoupled from walking: only the manual drag
    // moves them. Ease toward the dragged target with calm exponential damping so
    // the view glides and then settles without any carousel spin.
    const angleK = 1 - Math.exp(-CAM.angleLambda * dt);
    this.camYaw += angleDelta(this.camYaw, this.camYawTarget) * angleK;
    this.camPitch += (this.camPitchTarget - this.camPitch) * angleK;

    const seatBlend = this.reader.getPose().seatBlend;
    const cfx = Math.sin(this.camYaw);
    const cfz = Math.cos(this.camYaw);
    const dist = lerp(CAM.dist, CAM.distSeated, seatBlend);
    const lookH = lerp(CAM.lookHeight, CAM.lookHeightSeated, seatBlend);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    const hDist = dist * cosP;
    this.desiredPos.set(
      this.px - cfx * hDist,
      Math.max(CAMERA_FLOOR_MIN_Y, lookH + dist * sinP),
      this.pz - cfz * hDist
    );
    this.desiredTarget.set(this.px + cfx * CAM.lookAhead, lookH, this.pz + cfz * CAM.lookAhead);
    this.cameraRig.updateFollow(this.desiredPos, this.desiredTarget, dt, CAM.fov);

    this.recomputePrompt(false);
  }

  private collides(x: number, z: number): boolean {
    for (const b of this.colliders) {
      if (
        x > b.minX - PLAYER_RADIUS &&
        x < b.maxX + PLAYER_RADIUS &&
        z > b.minZ - PLAYER_RADIUS &&
        z < b.maxZ + PLAYER_RADIUS
      ) {
        return true;
      }
    }
    return false;
  }

  private recomputePrompt(force: boolean): void {
    if (!this.active) {
      this.setPrompt(null, force);
      return;
    }
    const canAct = this.cb.canAct?.() ?? true;
    if (!canAct) {
      this.setPrompt(null, force);
      return;
    }
    if (this.seated && this.seatAnchor) {
      this.setPrompt(
        { id: `${this.seatAnchor.id}:stand`, kind: 'stand', label: 'Stand Up', anchor: this.seatAnchor },
        force
      );
      return;
    }
    const near = findNearestAnchor(this.anchors, this.px, this.pz);
    if (!near) {
      this.setPrompt(null, force);
      return;
    }
    this.setPrompt(
      { id: near.anchor.id, kind: near.anchor.kind, label: near.anchor.label, anchor: near.anchor },
      force
    );
  }

  private setPrompt(prompt: ExplorePrompt | null, force: boolean): void {
    const key = prompt ? `${prompt.id}|${prompt.label}` : '';
    if (!force && key === this.promptKey) return;
    this.promptKey = key;
    this.prompt = prompt;
    this.cb.onPrompt?.(prompt);
  }

  getSnapshot(): ExploreSnapshot {
    const cam = this.cameraRig.camera.position;
    const r = (n: number): number => Number(n.toFixed(3));
    return {
      active: this.active,
      seated: this.seated,
      seatId: this.seatAnchor?.id ?? null,
      x: r(this.px),
      z: r(this.pz),
      yaw: r(this.yaw),
      speed: r(this.speed),
      stridePhase: r(this.stridePhase),
      camX: r(cam.x),
      camY: r(cam.y),
      camZ: r(cam.z),
      camYaw: r(this.camYaw),
      camPitch: r(this.camPitch),
      following: this.cameraRig.isFollowing,
      prompt: this.prompt ? { id: this.prompt.id, kind: this.prompt.kind, label: this.prompt.label } : null
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.dragSurface.removeEventListener('pointerdown', this.onDragPointerDown);
    window.removeEventListener('pointermove', this.onDragPointerMove);
    window.removeEventListener('pointerup', this.onDragPointerUp);
    window.removeEventListener('pointercancel', this.onDragPointerUp);
  }
}
