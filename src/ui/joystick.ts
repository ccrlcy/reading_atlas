/**
 * Reading Atlas — minimalist hairline virtual joystick (Milestone 1, touch only).
 *
 * A thin 1px ring with brass cardinal ticks and a small emerald thumb. Pointer
 * drags emit a normalized (x right, y forward) vector to the explore controller.
 */
export interface JoystickCallbacks {
  onChange: (x: number, y: number) => void;
}

const MAX_TRAVEL = 34; // px thumb travel from the centre

export class VirtualJoystick {
  readonly element: HTMLElement;
  private readonly base: HTMLElement;
  private readonly thumb: HTMLElement;
  private readonly cb: JoystickCallbacks;
  private pointerId: number | null = null;
  private visible = false;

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

    this.base.addEventListener('pointerdown', this.onPointerDown);
    this.base.addEventListener('pointermove', this.onPointerMove);
    this.base.addEventListener('pointerup', this.onPointerUp);
    this.base.addEventListener('pointercancel', this.onPointerUp);
    this.base.addEventListener('lostpointercapture', this.onPointerUp);
    this.element.hidden = true;
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.visible || this.pointerId !== null) return;
    e.preventDefault();
    this.pointerId = e.pointerId;
    try {
      this.base.setPointerCapture(e.pointerId);
    } catch {
      /* capture unavailable — window-level pointermove still works via event bubbling */
    }
    this.base.classList.add('is-active');
    this.updateFromPointer(e);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    e.preventDefault();
    this.updateFromPointer(e);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerId === null || (e.pointerId !== undefined && e.pointerId !== this.pointerId)) return;
    this.reset();
  };

  private updateFromPointer(e: PointerEvent): void {
    const rect = this.base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const len = Math.hypot(dx, dy);
    if (len > MAX_TRAVEL) {
      dx = (dx / len) * MAX_TRAVEL;
      dy = (dy / len) * MAX_TRAVEL;
    }
    this.thumb.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const nx = dx / MAX_TRAVEL;
    const ny = -dy / MAX_TRAVEL; // screen up = forward
    this.cb.onChange(Math.abs(nx) < 0.06 ? 0 : nx, Math.abs(ny) < 0.06 ? 0 : ny);
  }

  private reset(): void {
    this.pointerId = null;
    this.base.classList.remove('is-active');
    this.thumb.style.transform = 'translate(0px, 0px)';
    this.cb.onChange(0, 0);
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
    const t = this.thumb.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    if (!t) return { x: 0, y: 0 };
    return { x: Number(t[1]) / MAX_TRAVEL, y: -Number(t[2]) / MAX_TRAVEL };
  }
}
