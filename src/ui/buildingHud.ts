import type { CharacterPromptInfo } from '../character/CharacterController';
import type { BuildingZone } from '../building/BuildingLayout';
import type { BuildingRegistrySnapshot } from '../building/BuildingRoomRegistry';
import type { SharedBuilding } from '../building/SharedBuilding';
import type { BuildingDoorFocus } from '../scene/SharedBuildingScene';
import { VirtualJoystick } from './joystick';

export interface BuildingHudCallbacks {
  onExitToPeabody: () => void;
  onInteractPrompt: () => void;
  onJoystickChange: (x: number, y: number) => void;
}

/**
 * Reading Atlas — Shared Building HUD.
 *
 * Editorial-reading-room chrome matching the personal-library HUD: building title,
 * current zone (로비 / 중앙 복도 / 휴식 라운지), assigned-room count, and a bottom-centre
 * stack holding the door plaque card, the [E]/TAP prompt chip and toasts. The stack is
 * a flex column, so the toast can never overlap the door prompt or plaque card.
 */
export class BuildingHud {
  readonly root: HTMLElement;
  readonly promptEl: HTMLButtonElement;
  readonly toastEl: HTMLElement;

  private readonly isTouch: boolean;
  private readonly joystick: VirtualJoystick;
  private readonly kickerEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly zoneLabelEl: HTMLElement;
  private readonly zoneEnEl: HTMLElement;
  private readonly roomCountEl: HTMLElement;
  private readonly doorCardEl: HTMLElement;
  private readonly doorNumEl: HTMLElement;
  private readonly doorKickerEl: HTMLElement;
  private readonly doorNameEl: HTMLElement;
  private readonly doorMetaEl: HTMLElement;
  private readonly promptKeyEl: HTMLElement;
  private readonly promptLabelEl: HTMLElement;
  private toastTimer: number | null = null;
  private touch: boolean;

  constructor(parent: HTMLElement, isTouch: boolean, cb: BuildingHudCallbacks) {
    this.isTouch = isTouch;
    this.touch = isTouch;

    this.root = document.createElement('div');
    this.root.className = 'bld-hud';
    this.root.id = 'shared-building-hud';
    this.root.innerHTML = this.template();
    parent.appendChild(this.root);

    this.kickerEl = this.root.querySelector<HTMLElement>('[data-bld-kicker]')!;
    this.titleEl = this.root.querySelector<HTMLElement>('[data-bld-title]')!;
    this.zoneLabelEl = this.root.querySelector<HTMLElement>('[data-bld-zone-label]')!;
    this.zoneEnEl = this.root.querySelector<HTMLElement>('[data-bld-zone-en]')!;
    this.roomCountEl = this.root.querySelector<HTMLElement>('[data-bld-room-count]')!;
    this.doorCardEl = this.root.querySelector<HTMLElement>('[data-bld-door-card]')!;
    this.doorNumEl = this.root.querySelector<HTMLElement>('[data-bld-door-num]')!;
    this.doorKickerEl = this.root.querySelector<HTMLElement>('[data-bld-door-kicker]')!;
    this.doorNameEl = this.root.querySelector<HTMLElement>('[data-bld-door-name]')!;
    this.doorMetaEl = this.root.querySelector<HTMLElement>('[data-bld-door-meta]')!;
    this.promptEl = this.root.querySelector<HTMLButtonElement>('#bld-prompt-chip')!;
    this.promptKeyEl = this.root.querySelector<HTMLElement>('[data-bld-prompt-key]')!;
    this.promptLabelEl = this.root.querySelector<HTMLElement>('[data-bld-prompt-label]')!;
    this.toastEl = this.root.querySelector<HTMLElement>('[data-bld-toast]')!;
    const joystickRoot = this.root.querySelector<HTMLElement>('[data-bld-joystick]')!;

    this.joystick = new VirtualJoystick(joystickRoot, {
      onChange: (x, y) => cb.onJoystickChange(x, y)
    });
    this.joystick.setVisible(isTouch);

    this.promptEl.addEventListener('click', () => cb.onInteractPrompt());
    this.root.querySelector('[data-bld-exit]')!.addEventListener('click', () => cb.onExitToPeabody());
    this.setTouch(isTouch);
  }

  private template(): string {
    return `
      <header class="bld-top">
        <div class="bld-top__id">
          <div class="bld-top__kicker" data-bld-kicker>SHARED BUILDING · CLASSIC HALL</div>
          <h2 class="bld-top__title" data-bld-title>클래식 공동 도서관</h2>
        </div>
        <div class="bld-top__right">
          <span class="bld-zone" data-bld-zone-wrap>
            <span class="bld-zone__dot" aria-hidden="true"></span>
            <span data-bld-zone-label>로비</span>
            <span class="bld-zone__en" data-bld-zone-en>LOBBY</span>
          </span>
          <span class="lib-badge bld-top__count" data-bld-room-count>개인 방 0 / 10</span>
          <button class="nav-btn" type="button" data-bld-exit>피바디 도서관</button>
        </div>
      </header>

      <div class="bld-stack" data-bld-stack>
        <div class="bld-door-card" data-bld-door-card hidden>
          <div class="bld-door-card__num" data-bld-door-num>101</div>
          <div class="bld-door-card__body">
            <div class="bld-door-card__kicker" data-bld-door-kicker>ROOM 101</div>
            <div class="bld-door-card__name" data-bld-door-name>빈 방</div>
            <div class="bld-door-card__meta" data-bld-door-meta></div>
          </div>
        </div>
        <button class="prompt-chip bld-prompt" id="bld-prompt-chip" type="button" hidden>
          <span class="prompt-chip__key" data-bld-prompt-key>E</span>
          <span class="prompt-chip__label" data-bld-prompt-label></span>
        </button>
        <div class="bld-toast" data-bld-toast hidden></div>
      </div>

      <div class="joystick-root bld-joystick-root" data-bld-joystick hidden></div>
    `;
  }

  setBuilding(building: SharedBuilding): void {
    this.kickerEl.textContent = building.kicker;
    this.titleEl.textContent = building.nameKo;
  }

  setZone(zone: BuildingZone): void {
    this.zoneLabelEl.textContent = zone.labelKo;
    this.zoneEnEl.textContent = zone.labelEn;
    this.root.dataset.zone = zone.id;
  }

  setRegistry(snapshot: BuildingRegistrySnapshot): void {
    this.roomCountEl.textContent = `개인 방 ${snapshot.assignedCount} / ${snapshot.slots.length}`;
  }

  setDoorFocus(focus: BuildingDoorFocus | null): void {
    if (!focus) {
      this.doorCardEl.hidden = true;
      return;
    }
    this.doorCardEl.hidden = false;
    this.doorNumEl.textContent = focus.roomNumber;
    this.doorCardEl.classList.toggle('is-locked', !!focus.assignment && !focus.assignment.canEnter);
    this.doorCardEl.classList.toggle('is-empty', !focus.assignment);
    this.doorCardEl.classList.toggle('is-open', !!focus.assignment && focus.assignment.canEnter);

    if (!focus.assignment) {
      this.doorKickerEl.textContent = `ROOM ${focus.roomNumber} · 공실`;
      this.doorNameEl.textContent = '빈 방';
      this.doorMetaEl.textContent = 'MY LIBRARY에서 새 개인 방을 만들면 이 문에 자동으로 배정됩니다.';
      return;
    }
    const a = focus.assignment;
    this.doorKickerEl.textContent = `ROOM ${focus.roomNumber} · ${a.visibilityId} · ${a.visibilityBadgeKo}`;
    this.doorNameEl.textContent = a.space.name;
    if (a.canEnter) {
      this.doorMetaEl.textContent = `${a.ownerLabel} · ${a.themeNameKo}`;
    } else {
      this.doorMetaEl.textContent = `${a.ownerLabel} · 비공개 — 소유자만 입장할 수 있습니다`;
    }
  }

  setPrompt(prompt: CharacterPromptInfo | null): void {
    if (!prompt) {
      this.promptEl.hidden = true;
      return;
    }
    this.promptKeyEl.textContent = this.touch ? 'TAP' : 'E';
    this.promptLabelEl.textContent = prompt.labelKo;
    this.promptEl.hidden = false;
  }

  setTouch(touch: boolean): void {
    this.touch = touch;
    this.promptKeyEl.textContent = touch ? 'TAP' : 'E';
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 2600);
  }

  getDebugInfo(): Record<string, unknown> {
    return {
      visible: getComputedStyle(this.root).display !== 'none',
      zone: this.root.dataset.zone ?? null,
      zoneLabel: this.zoneLabelEl.textContent ?? '',
      roomCount: this.roomCountEl.textContent ?? '',
      promptHidden: this.promptEl.hidden,
      promptKey: this.promptKeyEl.textContent ?? '',
      promptLabel: this.promptLabelEl.textContent ?? '',
      doorCardHidden: this.doorCardEl.hidden,
      doorNum: this.doorNumEl.textContent ?? '',
      doorKicker: this.doorKickerEl.textContent ?? '',
      doorName: this.doorNameEl.textContent ?? '',
      doorMeta: this.doorMetaEl.textContent ?? '',
      toastHidden: this.toastEl.hidden,
      toastText: this.toastEl.textContent ?? '',
      joystickVisible: this.joystick.isVisible,
      isTouch: this.isTouch
    };
  }

  dispose(): void {
    this.joystick.dispose();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
