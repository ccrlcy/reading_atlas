/**
 * Reading Atlas — read-only shared room banner (PR #12 · `/?room=<slug>`).
 *
 * A sleek editorial banner that sits above a shared 3D room visited via link:
 *   SHARED READING ROOM · 읽기 전용
 *   <room title>
 *   공유된 서재 (읽기 전용)
 *   [ 내 서재로 복제하기 ]  [ 피바디로 돌아가기 ]
 *
 * It replaces the editing HUD (LibraryEditorUI) for visit mode, so no edit, theme,
 * visibility or save controls are ever mounted. Touch users still get the hairline
 * joystick and the [E]/TAP furniture prompt chip.
 */
import type { CharacterPromptInfo } from '../character/CharacterController';
import { VirtualJoystick } from './joystick';

export interface SharedRoomBannerOptions {
  mode: 'visit' | 'error';
  title?: string;
  themeLabel?: string;
  message?: string;
  isTouch?: boolean;
  onClone?: () => void;
  onExit: () => void;
  onInteract?: () => void;
  onJoystickChange?: (x: number, y: number) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class SharedRoomBanner {
  readonly root: HTMLElement;
  readonly mode: 'visit' | 'error';
  private readonly isTouch: boolean;
  private readonly promptEl: HTMLButtonElement | null = null;
  private readonly toastEl: HTMLElement | null = null;
  private toastTimer: number | null = null;
  private joystick: VirtualJoystick | null = null;

  constructor(parent: HTMLElement, opts: SharedRoomBannerOptions) {
    this.mode = opts.mode;
    this.isTouch = opts.isTouch === true;

    const container = document.createElement('div');
    container.className = `shared-visit-root${opts.mode === 'error' ? ' shared-visit-root--error' : ''}`;
    container.id = 'shared-visit-root';

    if (opts.mode === 'error') {
      container.innerHTML = `
        <section class="shared-banner shared-banner--error" id="shared-room-banner" role="alert">
          <div class="shared-banner__inner">
            <div class="shared-banner__id">
              <span class="shared-banner__kicker">SHARED READING ROOM · 링크 열기 실패</span>
              <h2 class="shared-banner__title">공유된 서재를 열 수 없습니다</h2>
              <p class="shared-banner__sub" data-shared-sub>${escapeHtml(opts.message ?? '')}</p>
            </div>
            <div class="shared-banner__actions">
              <button class="lib-btn lib-btn--primary" type="button" data-shared-exit>피바디로 돌아가기</button>
            </div>
          </div>
        </section>
      `;
    } else {
      container.innerHTML = `
        <section class="shared-banner" id="shared-room-banner" role="region" aria-label="공유된 서재 (읽기 전용)">
          <div class="shared-banner__inner">
            <div class="shared-banner__id">
              <span class="shared-banner__kicker">SHARED READING ROOM · 읽기 전용</span>
              <h2 class="shared-banner__title" data-shared-title>${escapeHtml(opts.title ?? '공유된 서재')}</h2>
              <p class="shared-banner__sub" data-shared-sub>공유된 서재 (읽기 전용)${opts.themeLabel ? ` · ${escapeHtml(opts.themeLabel)}` : ''}</p>
            </div>
            <div class="shared-banner__actions">
              <button class="lib-btn lib-btn--primary" type="button" data-shared-clone>내 서재로 복제하기</button>
              <button class="lib-btn" type="button" data-shared-exit>피바디로 돌아가기</button>
            </div>
          </div>
        </section>
        <button class="prompt-chip shared-prompt-chip" id="shared-prompt-chip" type="button" hidden>
          <span class="prompt-chip__key" data-shared-prompt-key>E</span>
          <span class="prompt-chip__label" data-shared-prompt-label></span>
        </button>
        <div class="pl-toast shared-toast" data-shared-toast hidden></div>
        <div class="joystick-root shared-joystick-root" data-shared-joystick hidden></div>
      `;
    }

    parent.appendChild(container);
    this.root = container;

    container.querySelector<HTMLButtonElement>('[data-shared-exit]')?.addEventListener('click', () => opts.onExit());
    container.querySelector<HTMLButtonElement>('[data-shared-clone]')?.addEventListener('click', () => opts.onClone?.());

    if (opts.mode === 'visit') {
      this.promptEl = container.querySelector<HTMLButtonElement>('#shared-prompt-chip');
      this.toastEl = container.querySelector<HTMLElement>('[data-shared-toast]');
      this.promptEl?.addEventListener('click', () => opts.onInteract?.());

      if (this.isTouch && opts.onJoystickChange) {
        const joyRoot = container.querySelector<HTMLElement>('[data-shared-joystick]');
        if (joyRoot) {
          this.joystick = new VirtualJoystick(joyRoot, { onChange: opts.onJoystickChange });
          this.joystick.setVisible(true);
        }
      }
    }
  }

  /** Mirrors the character's current furniture prompt ([E] on desktop, TAP on touch). */
  setPrompt(prompt: CharacterPromptInfo | null): void {
    if (!this.promptEl) return;
    if (!prompt) {
      this.promptEl.hidden = true;
      return;
    }
    const keyEl = this.promptEl.querySelector<HTMLElement>('[data-shared-prompt-key]');
    const labelEl = this.promptEl.querySelector<HTMLElement>('[data-shared-prompt-label]');
    if (keyEl) keyEl.textContent = this.isTouch ? 'TAP' : 'E';
    if (labelEl) labelEl.textContent = prompt.labelKo;
    this.promptEl.hidden = false;
  }

  showToast(text: string): void {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3200);
  }

  dispose(): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = null;
    this.joystick?.dispose();
    this.joystick = null;
    this.root.remove();
  }
}
