/**
 * Reading Atlas — minimalist hairline floating virtual joystick (touch, PR #16).
 *
 * A thin 1px ring with brass cardinal ticks and a small emerald thumb. The whole
 * lower-left touch zone is the handle: touching anywhere on the game canvas in that
 * zone (or on the resting ring itself) floats the ring to the finger and starts the
 * drag. Dragging past MAX_TRAVEL re-centres the ring (draggable follow anchor) so the
 * thumb stays at full deflection and reversing direction is instant. Pointer ids are
 * tracked independently, so a second finger on the right half can rotate the camera
 * at the same time without ever fighting the stick or getting it stuck.
 */
export interface JoystickCallbacks {
  onChange: (x: number, y: number) => void;
}

export const JOYSTICK_MAX_TRAVEL = 50; // px thumb travel from the anchor centre
export const JOYSTICK_DEADZONE = 0.12; // normalized magnitude ignored near the centre

/** Lower-left touch zone: left half of the viewport, below 45% of its height. */
const ZONE_MAX_X_RATIO = 0.5;
const ZONE_MIN_Y_RATIO = 0.45;

export class VirtualJoystick {
  readonly element: HTMLElement;
  private readonly base: HTMLElement;
  private readonly thumb: HTMLElement;
  private readonly cb: JoystickCallbacks;
  private pointerId: number | null = null;
  private captureEl: Element | null = null;
  private visible = false;

  /* Floating anchor geometry (viewport px). */
  private anchorX = 0;
  private anchorY = 0;
  private restingCx = 0;
  private restingCy = 0;
  private outX = 0;
  private outY = 0;

  constructor(root: HTMLElement, cb: JoystickCallbacks) {
    this.cb = cb;
    root.classList.add('joystick');
    root.innerHTML = `
      <div class="joystick__base" tabindex="-1" aria-label="Touch to move the reader">
        <span class="joystick__tick joystick__tick--n" aria-hidden="true"></span>
        <span class="joystick__tick joystick__tick--e" aria-hidden="true"></span>
        <span class="joystick__tick joystick__tick--s" aria-hidden="true"></span>
        <span class="joystick__tick joystick__tick--w" aria-hidden="true"></span>
        <div class="joystick__thumb"></div>
      </div>
      <span class="joystick__label" aria-hidden="true">Move · drag</span>
    `;
    this.element = root;
    this.base = root.querySelector<HTMLElement>('.joystick__base')!;
    this.thumb = root.querySelector<HTMLElement>('.joystick__thumb')!;

    // Window-level listeners so the touch may start anywhere in the lower-left zone
    // (on the canvas) or on the resting ring, and keeps tracking after leaving it.
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('blur', this.onWindowBlur);
    this.element.hidden = true;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.visible || this.pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // A hidden HUD ancestor (e.g. the shared-building HUD while in Peabody) must not
    // keep reacting to canvas touches.
    if (this.element.getClientRects().length === 0) return;

    const target = e.target as Element | null;
    if (!target) return;
    const onRing = this.element.contains(target);
    if (!onRing) {
      if (!(target instanceof HTMLCanvasElement)) return;
      if (e.clientX > window.innerWidth * ZONE_MAX_X_RATIO) return;
      if (e.clientY < window.innerHeight * ZONE_MIN_Y_RATIO) return;
    }

    this.pointerId = e.pointerId;
    this.captureEl = target;
    try {
      target.setPointerCapture?.(e.pointerId);
    } catch {
      /* capture unavailable — window-level listeners still track the pointer */
    }

    // Resting ring centre in viewport px (the base transform is cleared on reset, but
    // compute from layout offsets so a mid-transition rect can never skew the anchor).
    const rootRect = this.element.getBoundingClientRect();
    this.restingCx = rootRect.left + this.base.offsetLeft + this.base.offsetWidth / 2;
    this.restingCy = rootRect.top + this.base.offsetTop + this.base.offsetHeight / 2;
    this.anchorX = e.clientX;
    this.anchorY = e.clientY;

    this.element.classList.add('is-active');
    this.base.classList.add('is-active');
    if (e.cancelable) e.preventDefault();
    this.updateFromPointer(e);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointerId === null || e.pointerId !== this.pointerId) return;
    if (e.cancelable) e.preventDefault();
    this.updateFromPointer(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerId === null || e.pointerId !== this.pointerId) return;
    this.reset();
  };

  private onWindowBlur = (): void => {
    this.reset();
  };

  private updateFromPointer(e: PointerEvent): void {
    let dx = e.clientX - this.anchorX;
    let dy = e.clientY - this.anchorY;
    const len = Math.hypot(dx, dy);
    if (len > JOYSTICK_MAX_TRAVEL) {
      // Draggable follow anchor: slide the ring along with the finger so the thumb
      // holds full deflection at its rim and reversing direction responds at once.
      const shift = len - JOYSTICK_MAX_TRAVEL;
      this.anchorX += (dx / len) * shift;
      this.anchorY += (dy / len) * shift;
      dx = e.clientX - this.anchorX;
      dy = e.clientY - this.anchorY;
    }
    const bx = this.anchorX - this.restingCx;
    const by = this.anchorY - this.restingCy;
    this.base.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px)`;
    this.thumb.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;

    const nx = dx / JOYSTICK_MAX_TRAVEL;
    const ny = -dy / JOYSTICK_MAX_TRAVEL; // screen up = forward
    const mag = Math.hypot(nx, ny);
    if (mag <= JOYSTICK_DEADZONE) {
      this.emit(0, 0);
      return;
    }
    const scaled = Math.min(1, (mag - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE));
    this.emit((nx / mag) * scaled, (ny / mag) * scaled);
  }

  private emit(x: number, y: number): void {
    const rx = Math.round(x * 1000) / 1000;
    const ry = Math.round(y * 1000) / 1000;
    if (rx === this.outX && ry === this.outY) return;
    this.outX = rx;
    this.outY = ry;
    this.cb.onChange(rx, ry);
  }

  private reset(): void {
    const pid = this.pointerId;
    this.pointerId = null;
    if (pid !== null && this.captureEl) {
      try {
        this.captureEl.releasePointerCapture?.(pid);
      } catch {
        /* already released */
      }
    }
    this.captureEl = null;
    this.element.classList.remove('is-active');
    this.base.classList.remove('is-active');
    this.base.style.transform = '';
    this.thumb.style.transform = 'translate(0px, 0px)';
    this.emit(0, 0);
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.element.hidden = !visible;
    if (!visible) this.reset();
  }

  get isVisible(): boolean {
    return this.visible;
  }

  get value(): { x: number; y: number } {
    return { x: this.outX, y: this.outY };
  }

  dispose(): void {
    this.reset();
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }
}
