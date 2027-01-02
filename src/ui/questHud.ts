/**
 * Reading Atlas — Quiet Editorial Quest HUD & Stamp Toast (PR #18).
 *
 * Designed to stay out of the way on both desktop and mobile:
 * - Compact collapsible pill showing the active mission and next step
 * - One-tap "MAP" button opening the Exploration Map drawer
 * - Small, subtle wax-ink stamp toast on quest completion / discovery / stamp / arrival
 * - Never overlaps the mobile floating joystick (bottom-left).
 */
import { EXPLORATION_QUESTS, getQuestById } from '../exploration/catalog';
import {
  getExplorationSummary,
  loadExploration,
  setMapDestination,
  subscribeExploration,
  subscribeExplorationToast,
  type ExplorationToast
} from '../exploration/explorationStore';
import type { ExplorationState } from '../exploration/types';

export interface QuestHudCallbacks {
  onOpenMap: () => void;
  onOpenStudy: () => void;
}

export class QuestHud {
  readonly element: HTMLElement;
  readonly toastEl: HTMLElement;
  private readonly cb: QuestHudCallbacks;
  private expanded = false;
  private toastTimer: number | null = null;
  private unsubState: () => void;
  private unsubToast: () => void;

  private toggleBtn: HTMLButtonElement;
  private kickerEl: HTMLElement;
  private titleEl: HTMLElement;
  private bodyEl: HTMLElement;
  private hintEl: HTMLElement;
  private listEl: HTMLElement;
  private destEl: HTMLElement;

  constructor(root: HTMLElement, callbacks: QuestHudCallbacks) {
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <aside class="quest-hud" id="quest-hud" aria-label="Exploration Quest">
        <div class="quest-hud__bar">
          <button class="quest-hud__pill" type="button" data-toggle aria-expanded="false">
            <span class="quest-hud__kicker" data-kicker>QUEST 01/06</span>
            <span class="quest-hud__title" data-title>EXPLORE THE PLAZA</span>
          </button>
          <button class="quest-hud__map-btn" type="button" data-open-map aria-label="Open exploration map">MAP</button>
        </div>
        <div class="quest-hud__panel" data-body hidden>
          <p class="quest-hud__hint" data-hint></p>
          <div class="quest-hud__dest" data-dest hidden></div>
          <ol class="quest-hud__list" data-list></ol>
          <div class="quest-hud__actions">
            <button class="quest-hud__action" type="button" data-guide>지도에 안내 표시</button>
            <button class="quest-hud__action" type="button" data-study>MY STUDY</button>
          </div>
        </div>
      </aside>
    `;
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const toastWrap = document.createElement('div');
    toastWrap.innerHTML = `
      <div class="exp-toast" id="exp-toast" role="status" aria-live="polite" hidden>
        <span class="exp-toast__glyph" data-glyph>I</span>
        <div class="exp-toast__text">
          <strong class="exp-toast__title" data-toast-title></strong>
          <span class="exp-toast__sub" data-toast-sub></span>
        </div>
      </div>
    `;
    this.toastEl = toastWrap.firstElementChild as HTMLElement;
    root.appendChild(this.toastEl);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.toggleBtn = q<HTMLButtonElement>('[data-toggle]');
    this.kickerEl = q('[data-kicker]');
    this.titleEl = q('[data-title]');
    this.bodyEl = q('[data-body]');
    this.hintEl = q('[data-hint]');
    this.listEl = q('[data-list]');
    this.destEl = q('[data-dest]');

    this.toggleBtn.addEventListener('click', () => {
      this.expanded = !this.expanded;
      this.bodyEl.hidden = !this.expanded;
      this.toggleBtn.setAttribute('aria-expanded', String(this.expanded));
    });
    q<HTMLButtonElement>('[data-open-map]').addEventListener('click', () => this.cb.onOpenMap());
    q<HTMLButtonElement>('[data-study]').addEventListener('click', () => {
      this.setExpanded(false);
      this.cb.onOpenStudy();
    });
    q<HTMLButtonElement>('[data-guide]').addEventListener('click', () => {
      const state = loadExploration();
      const active = state.activeQuestId ? getQuestById(state.activeQuestId) : null;
      if (active) {
        setMapDestination({
          id: `quest:${active.id}`,
          label: active.targetLabel,
          labelKo: active.targetLabelKo,
          x: active.targetX,
          z: active.targetZ
        });
      }
      this.setExpanded(false);
      this.cb.onOpenMap();
    });

    this.unsubState = subscribeExploration((state) => this.render(state));
    this.unsubToast = subscribeExplorationToast((toast) => this.showToast(toast));
    this.render(loadExploration());
  }

  setExpanded(open: boolean): void {
    this.expanded = open;
    this.bodyEl.hidden = !open;
    this.toggleBtn.setAttribute('aria-expanded', String(open));
  }

  private render(state: ExplorationState): void {
    const summary = getExplorationSummary(state);
    const active = state.activeQuestId ? getQuestById(state.activeQuestId) : null;

    if (active) {
      this.kickerEl.textContent = `QUEST ${String(active.order).padStart(2, '0')}/${String(summary.questsTotal).padStart(2, '0')}`;
      this.titleEl.textContent = active.titleKo;
      this.hintEl.textContent = active.hintKo;
    } else {
      this.kickerEl.textContent = `COMPLETE ${summary.questsCompleted}/${summary.questsTotal}`;
      this.titleEl.textContent = '피바디 탐험 완료';
      this.hintEl.textContent = '자유롭게 도서관을 거닐며 남은 발견물과 문장을 모아 보세요.';
    }

    if (state.destination) {
      this.destEl.hidden = false;
      this.destEl.textContent = `안내 중 · ${state.destination.labelKo}`;
    } else {
      this.destEl.hidden = true;
      this.destEl.textContent = '';
    }

    this.listEl.innerHTML = EXPLORATION_QUESTS.map((q) => {
      const done = !!state.completedQuests[q.id];
      const isActive = state.activeQuestId === q.id;
      return `<li class="quest-hud__item ${done ? 'is-done' : ''} ${isActive ? 'is-active' : ''}">
        <span class="quest-hud__check" aria-hidden="true">${done ? '✓' : String(q.order)}</span>
        <span class="quest-hud__item-text">${q.titleKo} <em>${q.title}</em></span>
      </li>`;
    }).join('');
  }

  private showToast(toast: ExplorationToast): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastEl.dataset.kind = toast.kind;
    this.toastEl.querySelector<HTMLElement>('[data-glyph]')!.textContent = toast.glyph ?? '✦';
    this.toastEl.querySelector<HTMLElement>('[data-toast-title]')!.textContent = toast.title;
    this.toastEl.querySelector<HTMLElement>('[data-toast-sub]')!.textContent = toast.subtitle;
    this.toastEl.hidden = false;
    this.toastEl.classList.add('is-visible');
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3200);
  }

  dispose(): void {
    this.unsubState();
    this.unsubToast();
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.element.remove();
    this.toastEl.remove();
  }
}
