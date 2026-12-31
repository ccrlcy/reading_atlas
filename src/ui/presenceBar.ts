/**
 * Reading Atlas — quiet non-verbal greeting chips (Milestone 4).
 *
 * Three hairline chips (Wave / Nod / Sit Quietly); no text chat. Selecting one
 * announces a PresenceEvent on the shared bus, which drives the halo ring above
 * the reader.
 */
import type { GreetingKind } from '../game/social';

export type PresenceChipHandler = (kind: GreetingKind, on: boolean) => void;

const CHIPS: Array<{ kind: GreetingKind; label: string; ko: string }> = [
  { kind: 'wave', label: 'Wave', ko: '손 흔들기' },
  { kind: 'nod', label: 'Nod', ko: '고개 끄덕이기' },
  { kind: 'sit', label: 'Sit Quietly', ko: '조용히 앉아 있기' }
];

export class PresenceBar {
  private readonly handler: PresenceChipHandler;
  private readonly buttons = new Map<GreetingKind, HTMLButtonElement>();
  private quiet = false;
  private burstTimer: number | null = null;

  constructor(root: HTMLElement, handler: PresenceChipHandler) {
    this.handler = handler;
    root.classList.add('presence');
    root.innerHTML = `
      <span class="presence__kicker" aria-hidden="true">Presence</span>
      <div class="presence__chips" role="group" aria-label="Non-verbal greetings">
        ${CHIPS.map(
          (c) =>
            `<button class="presence-chip" type="button" data-greet="${c.kind}" title="${c.ko}" aria-pressed="false">${c.label}</button>`
        ).join('')}
      </div>
    `;
    root.querySelectorAll<HTMLButtonElement>('[data-greet]').forEach((btn) => {
      const kind = btn.dataset.greet as GreetingKind;
      this.buttons.set(kind, btn);
      btn.addEventListener('click', () => this.click(kind));
    });
  }

  private click(kind: GreetingKind): void {
    if (kind === 'sit') {
      this.quiet = !this.quiet;
      this.buttons.get('sit')?.classList.toggle('is-active', this.quiet);
      this.buttons.get('sit')?.setAttribute('aria-pressed', String(this.quiet));
      this.handler('sit', this.quiet);
      return;
    }
    const btn = this.buttons.get(kind);
    if (!btn) return;
    this.clearQuietInternal();
    btn.classList.add('is-active');
    btn.setAttribute('aria-pressed', 'true');
    if (this.burstTimer !== null) window.clearTimeout(this.burstTimer);
    this.burstTimer = window.setTimeout(() => {
      btn.classList.remove('is-active');
      btn.setAttribute('aria-pressed', 'false');
      this.burstTimer = null;
    }, 3000);
    this.handler(kind, true);
  }

  private clearQuietInternal(): void {
    if (!this.quiet) return;
    this.quiet = false;
    this.buttons.get('sit')?.classList.remove('is-active');
    this.buttons.get('sit')?.setAttribute('aria-pressed', 'false');
    this.handler('sit', false);
  }

  /** Clear the persistent Sit Quietly state (e.g. when the reader starts walking). */
  clearQuiet(): void {
    this.clearQuietInternal();
  }

  /** Programmatic trigger (used by the debug API / verification). */
  trigger(kind: GreetingKind): void {
    this.click(kind);
  }

  getState(): { quiet: boolean; activeBurst: GreetingKind | null } {
    let burst: GreetingKind | null = null;
    this.buttons.forEach((btn, kind) => {
      if (kind !== 'sit' && btn.classList.contains('is-active')) burst = kind;
    });
    return { quiet: this.quiet, activeBurst: burst };
  }
}
