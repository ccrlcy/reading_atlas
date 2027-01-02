import type { CharacterPromptInfo } from '../character/CharacterController';
import type { CharacterState } from '../character/CharacterState';
import { getFurnitureSpec } from '../library/FurnitureCatalog';
import type { EditorStateSnapshot, FurnitureEditor } from '../library/FurnitureEditor';
import {
  SPACE_THEMES,
  type LibrarySpace,
  type SpaceThemeId,
  type SpaceVisibility
} from '../library/LibrarySpace';
import type { LibrarySpaceManager } from '../library/LibrarySpaceManager';
import { getVisibilityMeta } from '../library/SpacePermissions';
import { FurniturePanel } from './furniturePanel';
import { InteractionPromptUI } from './interactionPrompt';
import { VirtualJoystick } from './joystick';

export interface LibraryEditorCallbacks {
  onExitToPeabody: () => void;
  /** Label for the top-right back button (defaults to '피바디 도서관'). */
  backLabel?: string;
  onEditModeChange: (editing: boolean) => void;
  onSpaceMetaUpdated: (space: LibrarySpace) => void;
  onInteractPrompt?: () => void;
  onJoystickChange?: (x: number, y: number) => void;
  onOpenStudy?: () => void;
  onOpenReader?: () => void;
  /** PR #15 — open the Personal Exhibition manager for this space. */
  onManageExhibitions?: (space: LibrarySpace) => void;
}

const VISIBILITY_CYCLE: SpaceVisibility[] = ['PRIVATE', 'VISITORS', 'PUBLIC'];
const THEME_CYCLE: SpaceThemeId[] = ['classic-library', 'modern-study', 'cozy-reading-room'];

export class LibraryEditorUI {
  readonly root: HTMLElement;
  private readonly manager: LibrarySpaceManager;
  private readonly editor: FurnitureEditor;
  private readonly cb: LibraryEditorCallbacks;
  private space: LibrarySpace;
  private editMode: boolean;
  private readonly isTouch: boolean;

  private readonly leftPanel: FurniturePanel;
  private readonly rightPanel: HTMLElement;
  private readonly bottomBar: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly topTitleEl: HTMLElement;
  private readonly topMetaEl: HTMLElement;
  private readonly visBtn: HTMLButtonElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly editToggleBtn: HTMLButtonElement;
  private readonly mobileCatalogBtn: HTMLButtonElement;
  private readonly mobileInspectorBtn: HTMLButtonElement;
  private readonly stateBadgeEl: HTMLElement;
  private readonly studyActionsEl: HTMLElement;
  private readonly promptUi: InteractionPromptUI;
  private readonly joystick: VirtualJoystick;

  private leftCollapsedMobile = true;
  private rightCollapsedMobile = true;
  private unsubEditor: (() => void) | null = null;
  private toastTimer: number | null = null;

  constructor(
    parent: HTMLElement,
    manager: LibrarySpaceManager,
    editor: FurnitureEditor,
    initialEditMode: boolean,
    isTouch: boolean,
    cb: LibraryEditorCallbacks
  ) {
    this.manager = manager;
    this.editor = editor;
    this.space = editor.getSpace();
    this.editMode = initialEditMode;
    this.isTouch = isTouch;
    this.cb = cb;

    this.root = document.createElement('div');
    this.root.className = 'pl-hud';
    this.root.id = 'personal-library-hud';
    this.root.innerHTML = this.template();
    parent.appendChild(this.root);

    this.topTitleEl = this.root.querySelector<HTMLElement>('[data-pl-title]')!;
    this.topMetaEl = this.root.querySelector<HTMLElement>('[data-pl-meta]')!;
    this.visBtn = this.root.querySelector<HTMLButtonElement>('[data-pl-vis]')!;
    this.themeBtn = this.root.querySelector<HTMLButtonElement>('[data-pl-theme]')!;
    this.editToggleBtn = this.root.querySelector<HTMLButtonElement>('[data-pl-edit-toggle]')!;
    this.mobileCatalogBtn = this.root.querySelector<HTMLButtonElement>('[data-pl-mobile-cat]')!;
    this.mobileInspectorBtn = this.root.querySelector<HTMLButtonElement>('[data-pl-mobile-insp]')!;
    this.stateBadgeEl = this.root.querySelector<HTMLElement>('[data-pl-char-state]')!;
    this.studyActionsEl = this.root.querySelector<HTMLElement>('[data-pl-study-actions]')!;
    this.toastEl = this.root.querySelector<HTMLElement>('[data-pl-toast]')!;

    this.promptUi = new InteractionPromptUI(this.root, () => this.cb.onInteractPrompt?.());
    const joystickRoot = this.root.querySelector<HTMLElement>('[data-pl-joystick]')!;
    this.joystick = new VirtualJoystick(joystickRoot, {
      onChange: (x, y) => this.cb.onJoystickChange?.(x, y)
    });

    this.root.querySelector('[data-pl-open-study]')?.addEventListener('click', () => this.cb.onOpenStudy?.());
    this.root.querySelector('[data-pl-open-reader]')?.addEventListener('click', () => this.cb.onOpenReader?.());
    this.root
      .querySelector('[data-pl-exhibitions]')
      ?.addEventListener('click', () => this.cb.onManageExhibitions?.(this.space));

    const bodyArea = this.root.querySelector<HTMLElement>('[data-pl-body]')!;
    this.leftPanel = new FurniturePanel((type) => {
      this.editor.addFurniture(type);
      const spec = getFurnitureSpec(type);
      this.showToast(`${spec.nameKo} 배치됨 — 드래그하거나 우측에서 조정하세요.`);
    });
    bodyArea.appendChild(this.leftPanel.el);

    this.rightPanel = document.createElement('aside');
    this.rightPanel.className = 'pl-panel pl-panel--right';
    this.rightPanel.setAttribute('aria-label', 'Selected furniture properties');
    bodyArea.appendChild(this.rightPanel);

    this.bottomBar = this.root.querySelector<HTMLElement>('[data-pl-bottom]')!;

    this.root.querySelector('[data-pl-exit]')!.addEventListener('click', () => {
      this.cb.onExitToPeabody();
    });

    this.editToggleBtn.addEventListener('click', () => {
      this.setEditMode(!this.editMode);
    });

    this.visBtn.addEventListener('click', () => {
      const idx = VISIBILITY_CYCLE.indexOf(this.space.visibility);
      const next = VISIBILITY_CYCLE[(idx + 1) % VISIBILITY_CYCLE.length];
      const updated = this.manager.updateSpaceMeta(this.space.id, { visibility: next });
      if (updated) {
        this.space = updated;
        this.syncHeader();
        this.cb.onSpaceMetaUpdated(updated);
        const meta = getVisibilityMeta(next);
        this.showToast(`공개 범위: ${meta.id} (${meta.labelKo}) — 프로토타입 로컬 저장`);
      }
    });

    this.themeBtn.addEventListener('click', () => {
      const idx = THEME_CYCLE.indexOf(this.space.themeId);
      const next = THEME_CYCLE[(idx + 1) % THEME_CYCLE.length];
      const updated = this.manager.updateSpaceMeta(this.space.id, { themeId: next });
      if (updated) {
        this.space = updated;
        this.syncHeader();
        this.cb.onSpaceMetaUpdated(updated);
        this.showToast(`테마 변경: ${SPACE_THEMES[next].name}`);
      }
    });

    this.mobileCatalogBtn.addEventListener('click', () => {
      this.leftCollapsedMobile = !this.leftCollapsedMobile;
      if (!this.leftCollapsedMobile) this.rightCollapsedMobile = true;
      this.syncMobilePanels();
    });

    this.mobileInspectorBtn.addEventListener('click', () => {
      this.rightCollapsedMobile = !this.rightCollapsedMobile;
      if (!this.rightCollapsedMobile) this.leftCollapsedMobile = true;
      this.syncMobilePanels();
    });

    this.root.querySelector('[data-pl-save]')!.addEventListener('click', () => {
      if (this.editor.save()) {
        this.showToast('공간과 가구 배치가 저장되었습니다.');
      }
    });

    this.root.querySelector('[data-pl-cancel]')!.addEventListener('click', () => {
      this.editor.cancel();
      this.showToast('저장되지 않은 변경 사항을 취소했습니다.');
    });

    this.root.querySelector('[data-pl-done]')!.addEventListener('click', () => {
      this.editor.save();
      this.setEditMode(false);
      this.showToast('배치 편집을 완료하고 저장했습니다.');
    });

    this.unsubEditor = this.editor.subscribe((snap) => this.renderInspector(snap));
    this.syncHeader();
    this.setEditMode(this.editMode);
    this.renderInspector(this.editor.getSnapshot());
  }

  private template(): string {
    return `
      <header class="pl-top">
        <div class="pl-top__id">
          <div class="pl-top__kicker" data-pl-meta>PERSONAL LIBRARY</div>
          <h2 class="pl-top__title" data-pl-title>나의 도서관</h2>
        </div>
        <div class="pl-top__actions">
          <span class="lib-badge" data-pl-char-state>IDLE</span>
          <button class="nav-btn" type="button" data-pl-theme>Classic Library</button>
          <button class="nav-btn" type="button" data-pl-vis>PRIVATE</button>
          <button class="nav-btn" type="button" data-pl-exhibitions title="전시 관리 — 책장·벽면·독서대에 내 글 전시">전시 관리</button>
          <button class="nav-btn nav-btn--walk" type="button" data-pl-edit-toggle>편집</button>
          <button class="nav-btn" type="button" data-pl-exit>${this.cb.backLabel ?? '피바디 도서관'}</button>
        </div>
      </header>

      <div class="pl-mobile-toggles">
        <button class="nav-btn" type="button" data-pl-mobile-cat>가구 목록</button>
        <button class="nav-btn" type="button" data-pl-mobile-insp>선택 가구</button>
      </div>

      <div class="pl-body" data-pl-body></div>

      <div class="pl-study-actions" data-pl-study-actions hidden>
        <button class="nav-btn" type="button" data-pl-open-reader>고전 읽기</button>
        <button class="nav-btn" type="button" data-pl-open-study>MY STUDY 열기</button>
      </div>

      <div class="joystick-root pl-joystick-root" data-pl-joystick hidden></div>

      <div class="pl-toast" data-pl-toast hidden></div>

      <footer class="pl-bottom" data-pl-bottom>
        <button class="lib-btn" type="button" data-pl-cancel>취소</button>
        <button class="lib-btn lib-btn--primary" type="button" data-pl-save>저장</button>
        <button class="lib-btn lib-btn--accent" type="button" data-pl-done>편집 완료</button>
      </footer>
    `;
  }

  private syncHeader(): void {
    const typeText = this.space.type === 'room' ? '공동 건물 개인 방' : '독립형 개인 도서관';
    const vis = getVisibilityMeta(this.space.visibility);
    const theme = SPACE_THEMES[this.space.themeId];
    this.topTitleEl.textContent = this.space.name;
    this.topMetaEl.textContent = `${typeText} · ${theme.name}`;
    this.visBtn.textContent = `${vis.id} · ${vis.badgeKo}`;
    this.themeBtn.textContent = theme.name;
  }

  setCharacterState(state: CharacterState): void {
    this.stateBadgeEl.textContent = state;
    const showStudy = !this.editMode && (state === 'READING' || state === 'WRITING' || state === 'INTERACTING');
    this.studyActionsEl.hidden = !showStudy;
  }

  setPrompt(prompt: CharacterPromptInfo | null): void {
    this.promptUi.setPrompt(this.editMode ? null : prompt, this.isTouch);
  }

  setEditMode(editing: boolean): void {
    this.editMode = editing;
    this.root.classList.toggle('is-editing', editing);
    this.editToggleBtn.textContent = editing ? '편집 중' : '가구 편집';
    this.editToggleBtn.classList.toggle('is-active', editing);
    this.leftPanel.el.hidden = !editing;
    this.rightPanel.hidden = !editing;
    this.bottomBar.hidden = !editing;
    this.stateBadgeEl.hidden = editing;
    this.joystick.setVisible(!editing && this.isTouch);
    if (editing) {
      this.promptUi.setPrompt(null, this.isTouch);
      this.studyActionsEl.hidden = true;
    }
    this.syncMobilePanels();
    this.cb.onEditModeChange(editing);
  }

  private syncMobilePanels(): void {
    this.leftPanel.el.classList.toggle('is-mobile-open', this.editMode && !this.leftCollapsedMobile);
    this.rightPanel.classList.toggle('is-mobile-open', this.editMode && !this.rightCollapsedMobile);
  }

  private renderInspector(snap: EditorStateSnapshot): void {
    const sel = snap.selectedPlacement;
    if (!sel) {
      this.rightPanel.innerHTML = `
        <div class="pl-panel__head">
          <span>INSPECTOR</span>
          <label class="pl-snap-toggle">
            <input type="checkbox" ${snap.gridSnap ? 'checked' : ''} data-pl-snap />
            <span>그리드 스냅</span>
          </label>
        </div>
        <div class="pl-insp-empty">
          3D 공간에서 가구를 클릭·터치해 선택하거나 왼쪽 목록에서 가구를 추가하세요.
        </div>
      `;
      this.rightPanel.querySelector<HTMLInputElement>('[data-pl-snap]')?.addEventListener('change', (e) => {
        this.editor.setGridSnap((e.target as HTMLInputElement).checked);
      });
      return;
    }

    const spec = getFurnitureSpec(sel.furnitureType);
    const deg = Math.round((sel.rotationY * 180) / Math.PI);

    this.rightPanel.innerHTML = `
      <div class="pl-panel__head">
        <span>${spec.nameKo} · ${spec.name}</span>
        <label class="pl-snap-toggle">
          <input type="checkbox" ${snap.gridSnap ? 'checked' : ''} data-pl-snap />
          <span>스냅</span>
        </label>
      </div>
      <div class="pl-insp-body">
        <div class="pl-insp-row">
          <span>위치 X (${sel.positionX.toFixed(2)}m)</span>
          <div class="pl-nudge">
            <button type="button" data-nudge="-0.25,0">−0.25</button>
            <button type="button" data-nudge="0.25,0">+0.25</button>
          </div>
        </div>
        <div class="pl-insp-row">
          <span>위치 Z (${sel.positionZ.toFixed(2)}m)</span>
          <div class="pl-nudge">
            <button type="button" data-nudge="0,-0.25">−0.25</button>
            <button type="button" data-nudge="0,0.25">+0.25</button>
          </div>
        </div>
        <div class="pl-insp-row">
          <span>회전 (${deg}°)</span>
          <div class="pl-nudge">
            <button type="button" data-rot="-45">−45°</button>
            <button type="button" data-rot="45">+45°</button>
          </div>
        </div>
        <label class="pl-insp-slider">
          <span>크기 (${sel.scaleX.toFixed(2)}×)</span>
          <input type="range" min="${spec.minScale}" max="${spec.maxScale}" step="0.05" value="${sel.scaleX}" data-pl-scale />
        </label>
        <button class="lib-btn lib-btn--danger pl-delete-btn" type="button" data-pl-delete>가구 삭제</button>
      </div>
    `;

    this.rightPanel.querySelector<HTMLInputElement>('[data-pl-snap]')?.addEventListener('change', (e) => {
      this.editor.setGridSnap((e.target as HTMLInputElement).checked);
    });

    this.rightPanel.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [dx, dz] = btn.dataset.nudge!.split(',').map(Number);
        const ok = this.editor.moveSelected(sel.positionX + dx, sel.positionZ + dz);
        if (!ok) this.showToast('벽이나 다른 가구와 겹쳐 이동할 수 없습니다.');
      });
    });

    this.rightPanel.querySelectorAll<HTMLButtonElement>('[data-rot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = (Number(btn.dataset.rot) * Math.PI) / 180;
        const ok = this.editor.rotateSelected(delta);
        if (!ok) this.showToast('회전 시 주변 가구 또는 벽과 겹칩니다.');
      });
    });

    this.rightPanel.querySelector<HTMLInputElement>('[data-pl-scale]')?.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      const ok = this.editor.setSelectedScale(val);
      if (!ok) this.showToast('크기를 키우면 주변 가구와 겹칩니다.');
    });

    this.rightPanel.querySelector('[data-pl-delete]')?.addEventListener('click', () => {
      this.editor.deleteSelected();
      this.showToast(`${spec.nameKo} 삭제됨`);
    });
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
    }, 2400);
  }

  dispose(): void {
    this.unsubEditor?.();
    this.joystick.dispose();
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
