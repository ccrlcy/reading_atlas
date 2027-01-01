import {
  SPACE_THEMES,
  type CreateSpaceInput,
  type LibrarySpace,
  type SpaceThemeId,
  type SpaceType,
  type SpaceVisibility
} from '../library/LibrarySpace';
import type { LibrarySpaceManager } from '../library/LibrarySpaceManager';
import { getVisibilityMeta } from '../library/SpacePermissions';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface LibraryManagerCallbacks {
  onEnterSpace: (space: LibrarySpace, editMode: boolean) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return iso.slice(0, 10);
  }
}

export class LibraryManagerDrawer implements ManagedDrawer {
  readonly id = 'library';
  private readonly el: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly manager: LibrarySpaceManager;
  private readonly cb: LibraryManagerCallbacks;
  private openState = false;
  private formMode: 'closed' | 'create' = 'closed';

  private listWrap!: HTMLElement;
  private formWrap!: HTMLElement;
  private formTitleEl!: HTMLElement;
  private nameInput!: HTMLInputElement;
  private descInput!: HTMLTextAreaElement;
  private typeSelect!: HTMLSelectElement;
  private themeSelect!: HTMLSelectElement;
  private visSelect!: HTMLSelectElement;
  private errorEl!: HTMLElement;

  constructor(root: HTMLElement, drawers: DrawerManager, manager: LibrarySpaceManager, cb: LibraryManagerCallbacks) {
    this.drawers = drawers;
    this.manager = manager;
    this.cb = cb;

    this.el = document.createElement('aside');
    this.el.className = 'dossier library-drawer';
    this.el.id = 'library-drawer';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.setAttribute('aria-label', 'My Library personal spaces');
    this.el.innerHTML = this.template();
    root.appendChild(this.el);

    this.listWrap = this.el.querySelector<HTMLElement>('[data-lib-lists]')!;
    this.formWrap = this.el.querySelector<HTMLElement>('[data-lib-form]')!;
    this.formTitleEl = this.el.querySelector<HTMLElement>('[data-lib-form-title]')!;
    this.nameInput = this.el.querySelector<HTMLInputElement>('[data-lib-name]')!;
    this.descInput = this.el.querySelector<HTMLTextAreaElement>('[data-lib-desc]')!;
    this.typeSelect = this.el.querySelector<HTMLSelectElement>('[data-lib-type]')!;
    this.themeSelect = this.el.querySelector<HTMLSelectElement>('[data-lib-theme]')!;
    this.visSelect = this.el.querySelector<HTMLSelectElement>('[data-lib-vis]')!;
    this.errorEl = this.el.querySelector<HTMLElement>('[data-lib-error]')!;

    this.el.querySelector('.dossier__close')!.addEventListener('click', () => this.drawers.close());
    this.el.querySelector('[data-new-standalone]')!.addEventListener('click', () => this.openCreateForm('standalone'));
    this.el.querySelector('[data-new-room]')!.addEventListener('click', () => this.openCreateForm('room'));
    this.el.querySelector('[data-lib-cancel]')!.addEventListener('click', () => this.closeCreateForm());
    this.el.querySelector('[data-lib-submit]')!.addEventListener('click', () => this.submitCreateForm());

    this.manager.subscribe(() => {
      if (this.openState) this.renderLists();
    });
  }

  private template(): string {
    const themeOpts = Object.values(SPACE_THEMES)
      .map((t) => `<option value="${t.id}">${t.name} · ${t.nameKo}</option>`)
      .join('');

    return `
      <div class="dossier__head">
        <span class="dossier__kicker">MY LIBRARY · PERSONAL SPACES</span>
        <button class="dossier__close" type="button" aria-label="Close My Library">×</button>
      </div>
      <div class="dossier__body library-drawer__body">
        <div class="lib-head-intro">
          <h2 class="lib-title">나의 개인 도서관</h2>
          <p class="lib-sub">독립형 개인 도서관과 공동 건물 내 개인 방을 만들고 가구를 배치할 수 있습니다. (로컬 저장 프로토타입 · 서버 동기화 예정)</p>
          <div class="lib-create-row">
            <button class="lib-btn lib-btn--primary" type="button" data-new-standalone>+ 새 도서관 만들기</button>
            <button class="lib-btn" type="button" data-new-room>+ 새 개인 방 만들기</button>
          </div>
        </div>

        <section class="lib-form" data-lib-form hidden>
          <div class="lib-form__head">
            <strong data-lib-form-title>새 개인 도서관 만들기</strong>
          </div>
          <label class="lib-field">
            <span>공간 이름 *</span>
            <input type="text" maxlength="48" placeholder="예: 새벽의 서재" data-lib-name />
          </label>
          <div class="lib-field-grid">
            <label class="lib-field">
              <span>공간 유형 *</span>
              <select data-lib-type>
                <option value="standalone">독립형 개인 도서관</option>
                <option value="room">공동 건물 내 개인 방</option>
              </select>
            </label>
            <label class="lib-field">
              <span>기본 테마</span>
              <select data-lib-theme>${themeOpts}</select>
            </label>
          </div>
          <label class="lib-field">
            <span>공개 범위 (프로토타입)</span>
            <select data-lib-vis>
              <option value="PRIVATE">PRIVATE · 비공개 (소유자만)</option>
              <option value="VISITORS">VISITORS · 방문 허용 이용자</option>
              <option value="PUBLIC">PUBLIC · 전체 공개</option>
            </select>
          </label>
          <label class="lib-field">
            <span>공간 소개</span>
            <textarea rows="2" maxlength="200" placeholder="조용히 고전을 읽고 문장을 수집하는 공간입니다." data-lib-desc></textarea>
          </label>
          <div class="lib-error" data-lib-error hidden></div>
          <div class="lib-form__actions">
            <button class="lib-btn" type="button" data-lib-cancel>취소</button>
            <button class="lib-btn lib-btn--primary" type="button" data-lib-submit>생성하기</button>
          </div>
        </section>

        <div class="lib-lists" data-lib-lists></div>
      </div>
    `;
  }

  private openCreateForm(type: SpaceType): void {
    this.formMode = 'create';
    this.formTitleEl.textContent = type === 'room' ? '새 개인 방 만들기 (공동 건물 내)' : '새 독립형 개인 도서관 만들기';
    this.typeSelect.value = type;
    this.nameInput.value = '';
    this.descInput.value = '';
    this.themeSelect.value = type === 'room' ? 'cozy-reading-room' : 'classic-library';
    this.visSelect.value = 'PRIVATE';
    this.errorEl.hidden = true;
    this.formWrap.hidden = false;
    const appEl = document.getElementById('app');
    if (appEl) appEl.scrollLeft = 0;
    window.setTimeout(() => {
      if (this.openState && !this.formWrap.hidden) {
        this.nameInput.focus({ preventScroll: true });
        if (appEl) appEl.scrollLeft = 0;
      }
    }, 280);
  }

  private closeCreateForm(): void {
    this.formMode = 'closed';
    this.formWrap.hidden = true;
    this.errorEl.hidden = true;
  }

  private submitCreateForm(): void {
    const name = this.nameInput.value.trim();
    if (!name) {
      this.errorEl.textContent = '공간 이름을 입력해 주세요.';
      this.errorEl.hidden = false;
      this.nameInput.focus();
      return;
    }

    const input: CreateSpaceInput = {
      type: (this.typeSelect.value === 'room' ? 'room' : 'standalone') as SpaceType,
      name,
      description: this.descInput.value.trim(),
      themeId: this.themeSelect.value as SpaceThemeId,
      visibility: this.visSelect.value as SpaceVisibility
    };

    const { space } = this.manager.createSpace(input);
    this.closeCreateForm();
    this.renderLists();
    // Stay in list or let user inspect; also highlight newly created space
    void space;
  }

  private renderSpaceCard(space: LibrarySpace): string {
    const vis = getVisibilityMeta(space.visibility);
    const theme = SPACE_THEMES[space.themeId];
    const typeLabel = space.type === 'room' ? '공동 건물 개인 방' : '독립형 도서관';
    return `
      <article class="lib-card" data-space-id="${escapeHtml(space.id)}">
        <div class="lib-card__top">
          <div class="lib-card__badges">
            <span class="lib-badge">${typeLabel}</span>
            <span class="lib-badge lib-badge--vis">${vis.id} · ${vis.badgeKo}</span>
          </div>
          <span class="lib-date">${formatDate(space.updatedAt)}</span>
        </div>
        <h4 class="lib-card__name">${escapeHtml(space.name)}</h4>
        ${space.description ? `<p class="lib-card__desc">${escapeHtml(space.description)}</p>` : ''}
        <div class="lib-card__meta">테마: ${escapeHtml(theme.name)}</div>
        <div class="lib-card__actions">
          <button class="lib-btn lib-btn--primary" type="button" data-enter-space="${escapeHtml(space.id)}">입장</button>
          <button class="lib-btn" type="button" data-edit-space="${escapeHtml(space.id)}">편집</button>
          <button class="lib-btn lib-btn--danger" type="button" data-delete-space="${escapeHtml(space.id)}">삭제</button>
        </div>
      </article>
    `;
  }

  private renderLists(): void {
    const standalone = this.manager.listSpaces('standalone');
    const rooms = this.manager.listSpaces('room');

    this.listWrap.innerHTML = `
      <section class="lib-section">
        <h3 class="lib-section__title">내 독립형 도서관 <span>${standalone.length}</span></h3>
        ${
          standalone.length === 0
            ? '<p class="lib-empty">아직 만든 독립형 개인 도서관이 없습니다.</p>'
            : standalone.map((s) => this.renderSpaceCard(s)).join('')
        }
      </section>
      <section class="lib-section">
        <h3 class="lib-section__title">내 개인 방 (공동 건물) <span>${rooms.length}</span></h3>
        ${
          rooms.length === 0
            ? '<p class="lib-empty">아직 만든 공동 건물 내 개인 방이 없습니다.</p>'
            : rooms.map((s) => this.renderSpaceCard(s)).join('')
        }
      </section>
    `;

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-enter-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const space = this.manager.getSpace(btn.dataset.enterSpace!);
        if (!space) return;
        this.drawers.close();
        this.cb.onEnterSpace(space, false);
      });
    });

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-edit-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const space = this.manager.getSpace(btn.dataset.editSpace!);
        if (!space) return;
        this.drawers.close();
        this.cb.onEnterSpace(space, true);
      });
    });

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-delete-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteSpace!;
        this.manager.deleteSpace(id);
        this.renderLists();
      });
    });
  }

  open(): void {
    this.openState = true;
    this.renderLists();
    this.el.classList.add('is-open');
    this.el.setAttribute('aria-hidden', 'false');
  }

  close(): void {
    this.openState = false;
    if (this.formMode !== 'closed') this.closeCreateForm();
    this.el.classList.remove('is-open');
    this.el.setAttribute('aria-hidden', 'true');
  }

  isOpen(): boolean {
    return this.openState;
  }
}
