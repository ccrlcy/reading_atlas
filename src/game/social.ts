/**
 * Reading Atlas — quiet non-verbal presence (Milestone 4).
 *
 * Greeting chips (Wave / Nod / Sit Quietly) never open a free-text chat: each
 * one draws a gentle minimalist halo ring above the reader. The transport is a
 * tiny interface (`PresenceTransport`) so a Durable Object / WebSocket room can
 * later broadcast the same events to other visitors without touching the UI.
 */
import * as THREE from 'three';

export type GreetingKind = 'wave' | 'nod' | 'sit';

export interface PresenceEvent {
  kind: GreetingKind;
  /** Wave / Nod are momentary (on: true); Sit Quietly toggles on/off. */
  on: boolean;
  at: number;
  /** Visitor id once multiplayer lands; omitted for local preview. */
  from?: string;
}

export type PresenceListener = (event: PresenceEvent) => void;

/** Transport seam for future Durable Objects multiplayer. */
export interface PresenceTransport {
  announce(event: PresenceEvent): void;
  subscribe(listener: PresenceListener): () => void;
}

export class LocalPresenceBus implements PresenceTransport {
  private readonly listeners = new Set<PresenceListener>();

  announce(event: PresenceEvent): void {
    this.listeners.forEach((fn) => fn(event));
  }

  subscribe(listener: PresenceListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

const ENVELOPE: Record<GreetingKind, number> = { wave: 2.3, nod: 2.1, sit: 3.2 };
const TEX_SIZE = 256;

function makeHaloTexture(kind: GreetingKind): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // soft cream under-stroke so the ring reads on bright laylight & dark dusk alike
  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(245, 243, 238, 0.82)';
  ctx.lineWidth = 13;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.strokeStyle = '#B88A44';
  ctx.lineWidth = 5;
  ctx.stroke();

  ctx.strokeStyle = '#1E4D3B';
  ctx.fillStyle = '#1E4D3B';
  ctx.lineWidth = 9;

  if (kind === 'wave') {
    // two small arcs — a quiet hand wave
    ctx.beginPath();
    ctx.arc(104, 128, 30, -0.72, 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(104, 128, 54, -0.62, 0.62);
    ctx.stroke();
  } else if (kind === 'nod') {
    // gentle downward chevron + brow line
    ctx.beginPath();
    ctx.moveTo(98, 110);
    ctx.lineTo(128, 140);
    ctx.lineTo(158, 110);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(112, 94);
    ctx.lineTo(144, 94);
    ctx.stroke();
  } else {
    // sitting quietly: a calm dot above a thin seat line
    ctx.beginPath();
    ctx.arc(128, 108, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(86, 148);
    ctx.lineTo(170, 148);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(104, 164);
    ctx.lineTo(152, 164);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface Burst {
  kind: GreetingKind;
  t: number;
}

export class PresenceHalo {
  readonly group = new THREE.Group();
  private readonly sprites: Record<GreetingKind, THREE.Sprite>;
  private burst: Burst | null = null;
  private quiet = false;
  private clock = 0;

  constructor() {
    this.group.name = 'presence-halo';
    const make = (kind: GreetingKind): THREE.Sprite => {
      const mat = new THREE.SpriteMaterial({
        map: makeHaloTexture(kind),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(0.8, 0.8, 1);
      sprite.visible = false;
      sprite.renderOrder = 4;
      this.group.add(sprite);
      return sprite;
    };
    this.sprites = { wave: make('wave'), nod: make('nod'), sit: make('sit') };
  }

  applyEvent(event: PresenceEvent): void {
    if (event.kind === 'sit') {
      this.quiet = event.on;
      if (event.on) this.burst = null;
      return;
    }
    if (event.on) {
      this.burst = { kind: event.kind, t: 0 };
      this.quiet = false;
    } else if (this.burst?.kind === event.kind) {
      this.burst = null;
    }
  }

  clearQuiet(): void {
    this.quiet = false;
  }

  get state(): { burst: GreetingKind | null; quiet: boolean } {
    return { burst: this.burst?.kind ?? null, quiet: this.quiet };
  }

  /** Place the halo above the reader's head and animate. */
  update(dt: number, x: number, z: number, headY: number): void {
    this.clock += dt;
    const baseY = headY + 0.3;
    const show = (kind: GreetingKind, opacity: number, scale: number, yOffset: number): void => {
      const s = this.sprites[kind];
      s.visible = opacity > 0.01;
      (s.material as THREE.SpriteMaterial).opacity = opacity;
      s.scale.set(scale, scale, 1);
      s.position.set(x, baseY + yOffset, z);
    };

    if (this.burst) {
      const b = this.burst;
      const dur = ENVELOPE[b.kind];
      b.t += dt;
      if (b.t >= dur) {
        this.burst = null;
      } else {
        const u = b.t / dur;
        const fadeIn = Math.min(1, u / 0.12);
        const fadeOut = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
        const ease = 1 - Math.pow(1 - Math.min(1, u / 0.5), 3);
        show(b.kind, fadeIn * fadeOut, 0.66 + 0.16 * ease, 0.08 * ease);
        for (const k of ['wave', 'nod', 'sit'] as GreetingKind[]) {
          if (k !== b.kind) show(k, 0, 0.6, 0);
        }
        return;
      }
    }

    if (this.quiet) {
      const pulse = 0.62 + 0.1 * Math.sin(this.clock * 1.7);
      show('sit', pulse, 0.72 + 0.015 * Math.sin(this.clock * 1.7), 0.02 * Math.sin(this.clock * 1.1));
      show('wave', 0, 0.6, 0);
      show('nod', 0, 0.6, 0);
      return;
    }

    show('wave', 0, 0.6, 0);
    show('nod', 0, 0.6, 0);
    show('sit', 0, 0.6, 0);
  }
}
