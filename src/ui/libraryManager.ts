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
import {
  checkCloudHealth,
  deleteSpaceFromCloud,
  getCloudStatus,
  shareSpace,
  subscribeCloudStatus,
  type CloudHealth
} from '../sync/cloudSync';
import type { DrawerManager, ManagedDrawer } from './drawerManager';
import { deleteExhibitionsForSpace } from '../exhibition/exhibitionStore';

export interface LibraryManagerCallbacks {
  onEnterSpace: (space: LibrarySpace, editMode: boolean) => void;
  /** PR #15 — open the Personal Exhibition manager for a space card. */
  onManageExhibitions?: (space: LibrarySpace) => void;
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

/** Display order of the 3 room themes in MY LIBRARY (matches the preview grid). */
const THEME_ORDER: SpaceThemeId[] = ['classic-library', 'cozy-reading-room', 'modern-study'];

/**
 * Real in-app 3D room captures (see scripts/build_theme_previews.py), compressed to
 * lightweight 520px WebP thumbnails under public/data/theme-previews/.
 */
const THEME_PREVIEWS: Record<SpaceThemeId, { file: string; moodKo: string }> = {
  'classic-library': { file: 'data/theme-previews/classic-library.webp', moodKo: '월넛 원목 · 에메랄드 러그' },
  'cozy-reading-room': { file: 'data/theme-previews/cozy-reading-room.webp', moodKo: '허니 오크 · 테라코타 러그' },
  'modern-study': { file: 'data/theme-previews/modern-study.webp', moodKo: '트래버틴 스톤 · 차콜 우드' }
};

/** 1-tap quick-start copy per theme (button label + starter space names). */
const QUICK_START: Record<SpaceThemeId, { action: string; standaloneName: string; roomName: string }> = {
  'classic-library': { action: '클래식 서재 바로 만들기', standaloneName: '나의 클래식 서재', roomName: '클래식 개인 방' },
  'cozy-reading-room': { action: '코지 리딩 룸 바로 만들기', standaloneName: '나의 코지 리딩 룸', roomName: '코지 리딩 룸 개인 방' },
  'modern-study': { action: '모던 스터디 바로 만들기', standaloneName: '나의 모던 스터디', roomName: '모던 스터디 개인 방' }
};

function themePreviewSrc(themeId: SpaceThemeId): string {
  const meta = THEME_PREVIEWS[themeId] ?? THEME_PREVIEWS['classic-library'];
  return `${import.meta.env.BASE_URL}${meta.file}`;
}

function resolveTheme(themeId: string): SpaceThemeId {
  return (THEME_ORDER as string[]).includes(themeId) ? (themeId as SpaceThemeId) : 'classic-library';
}

export class LibraryManagerDrawer implements ManagedDrawer {
  readonly id = 'library';
  private readonly el: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly manager: LibrarySpaceManager;
  private readonly cb: LibraryManagerCallbacks;
  private openState = false;
  private formMode: 'closed' | 'create' = 'closed';
  /** Theme selected in the full create form (chosen through the visual thumbnail cards). */
  private formTheme: SpaceThemeId = 'classic-library';
  /** Theme selected in the first-run welcome grid (used by the 1-tap quick-start buttons). */
  private quickTheme: SpaceThemeId = 'classic-library';
  private quickBusy = false;

  private introSubEl!: HTMLElement;
  private createRowEl!: HTMLElement;
  private listWrap!: HTMLElement;
  private formWrap!: HTMLElement;
  private formTitleEl!: HTMLElement;
  private nameInput!: HTMLInputElement;
  private descInput!: HTMLTextAreaElement;
  private typeSelect!: HTMLSelectElement;
  private formThemeGrid!: HTMLElement;
  private visSelect!: HTMLSelectElement;
  private errorEl!: HTMLElement;
  private cloudPillEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private toastTimer: number | null = null;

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

    this.introSubEl = this.el.querySelector<HTMLElement>('[data-lib-sub]')!;
    this.createRowEl = this.el.querySelector<HTMLElement>('[data-lib-create-row]')!;
    this.listWrap = this.el.querySelector<HTMLElement>('[data-lib-lists]')!;
    this.formWrap = this.el.querySelector<HTMLElement>('[data-lib-form]')!;
    this.formTitleEl = this.el.querySelector<HTMLElement>('[data-lib-form-title]')!;
    this.nameInput = this.el.querySelector<HTMLInputElement>('[data-lib-name]')!;
    this.descInput = this.el.querySelector<HTMLTextAreaElement>('[data-lib-desc]')!;
    this.typeSelect = this.el.querySelector<HTMLSelectElement>('[data-lib-type]')!;
    this.formThemeGrid = this.el.querySelector<HTMLElement>('[data-lib-form-theme]')!;
    this.visSelect = this.el.querySelector<HTMLSelectElement>('[data-lib-vis]')!;
    this.errorEl = this.el.querySelector<HTMLElement>('[data-lib-error]')!;
    this.cloudPillEl = this.el.querySelector<HTMLElement>('[data-lib-cloud-pill]')!;
    this.toastEl = this.el.querySelector<HTMLElement>('[data-lib-toast]')!;

    this.applyCloudStatus(getCloudStatus());
    subscribeCloudStatus((health) => this.applyCloudStatus(health));

    this.el.querySelector('.dossier__close')!.addEventListener('click', () => this.drawers.close());
    this.el.querySelector('[data-new-standalone]')!.addEventListener('click', () => this.openCreateForm('standalone'));
    this.el.querySelector('[data-new-room]')!.addEventListener('click', () => this.openCreateForm('room'));
    this.el.querySelector('[data-lib-cancel]')!.addEventListener('click', () => this.closeCreateForm());
    this.el.querySelector('[data-lib-submit]')!.addEventListener('click', () => this.submitCreateForm());

    // Create-form theme cards (visual thumbnail selector)
    this.formThemeGrid.addEventListener('click', (ev) => {
      const card = (ev.target as HTMLElement).closest<HTMLElement>('[data-form-theme]');
      if (!card) return;
      this.setFormTheme(resolveTheme(card.dataset.formTheme ?? ''));
    });

    this.manager.subscribe(() => {
      if (this.openState) this.renderLists();
    });
  }

  private template(): string {
    return `
      <div class="dossier__head">
        <span class="dossier__kicker">MY LIBRARY · PERSONAL SPACES</span>
        <span class="lib-cloud-pill" data-lib-cloud-pill data-cloud-state="unknown" role="status" aria-live="polite">로컬 저장</span>
        <button class="dossier__close" type="button" aria-label="Close My Library">×</button>
      </div>
      <div class="dossier__body library-drawer__body">
        <div class="lib-head-intro">
          <h2 class="lib-title">나의 개인 도서관</h2>
          <p class="lib-sub" data-lib-sub>독립형 개인 도서관과 공동 건물 내 개인 방을 만들고 가구를 배치할 수 있습니다.</p>
          <div class="lib-create-row" data-lib-create-row>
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
          <label class="lib-field">
            <span>공간 유형 *</span>
            <select data-lib-type>
              <option value="standalone">독립형 개인 도서관</option>
              <option value="room">공동 건물 내 개인 방</option>
            </select>
          </label>
          <div class="lib-field">
            <span>기본 테마</span>
            <div class="lib-theme-grid" data-lib-form-theme role="radiogroup" aria-label="기본 테마 선택"></div>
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
        <div class="lib-toast" data-lib-toast role="status" aria-live="polite" hidden></div>
      </div>
    `;
  }

  private applyCloudStatus(health: CloudHealth): void {
    const cloud = health.ok && health.db === 'd1';
    this.cloudPillEl.textContent = cloud ? '클라우드 동기화됨' : '로컬 저장';
    this.cloudPillEl.dataset.cloudState = cloud ? 'cloud' : 'local';
    this.cloudPillEl.classList.toggle('is-cloud', cloud);
    this.cloudPillEl.title = cloud
      ? '익명 기기 토큰으로 클라우드(D1)에 자동 백업됩니다'
      : '이 기기의 localStorage에 저장됩니다';
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3400);
  }

  private async copyToClipboard(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* permission denied / insecure context — try the legacy path */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }

  private async handleShare(btn: HTMLButtonElement): Promise<void> {
    const id = btn.dataset.shareSpace!;
    const space = this.manager.getSpace(id);
    if (!space || btn.disabled) return;
    const prevLabel = btn.textContent ?? '공유';
    btn.disabled = true;
    btn.textContent = '공유 중…';
    try {
      const layout = this.manager.getLayout(id);
      const res = await shareSpace(space, layout);
      if (res.ok && res.shareUrl) {
        const copied = await this.copyToClipboard(res.shareUrl);
        this.showToast(copied ? `공유 링크가 복사되었습니다 · ${res.shareUrl}` : `공유 링크: ${res.shareUrl}`);
        btn.textContent = '공유됨';
        btn.classList.add('is-shared');
        window.setTimeout(() => {
          if (!btn.isConnected) return;
          btn.textContent = prevLabel;
          btn.classList.remove('is-shared');
          btn.disabled = false;
        }, 1800);
        return;
      }
      btn.disabled = false;
      btn.textContent = prevLabel;
      if (res.reason === 'db_unconfigured') {
        this.showToast('클라우드 DB 연결 후 공유 링크가 활성화됩니다');
      } else if (res.reason === 'offline' || res.reason === 'network_error') {
        this.showToast('오프라인 상태입니다 — 로컬 저장으로 계속 이용됩니다');
      } else {
        this.showToast('공유 링크를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } catch {
      btn.disabled = false;
      btn.textContent = prevLabel;
      this.showToast('공유 링크를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.');
    }
  }

  /** Visual theme thumbnail cards — used by both the welcome grid and the create form. */
  private themeCardsHtml(mode: 'quick' | 'form', selected: SpaceThemeId): string {
    const attr = mode === 'form' ? 'data-form-theme' : 'data-quick-theme';
    return THEME_ORDER.map((id) => {
      const theme = SPACE_THEMES[id];
      const preview = THEME_PREVIEWS[id];
      const isSelected = id === selected;
      return `
        <button class="lib-theme-card${isSelected ? ' is-selected' : ''}" type="button" role="radio" aria-checked="${isSelected ? 'true' : 'false'}" data-theme-id="${id}" ${attr}="${id}">
          <span class="lib-theme-card__media"><img src="${themePreviewSrc(id)}" alt="${escapeHtml(theme.name)} 3D 테마 미리보기" width="520" height="266" decoding="async" /></span>
          <span class="lib-theme-card__name">${escapeHtml(theme.name.toUpperCase())}</span>
          <span class="lib-theme-card__mood">${escapeHtml(preview.moodKo)}</span>
        </button>
      `;
    }).join('');
  }

  private setFormTheme(themeId: SpaceThemeId): void {
    this.formTheme = themeId;
    this.formThemeGrid.querySelectorAll<HTMLElement>('.lib-theme-card').forEach((card) => {
      const on = card.dataset.themeId === themeId;
      card.classList.toggle('is-selected', on);
      card.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  private renderFormThemeGrid(): void {
    this.formThemeGrid.innerHTML = this.themeCardsHtml('form', this.formTheme);
  }

  private openCreateForm(type: SpaceType, themeId?: SpaceThemeId): void {
    this.formMode = 'create';
    this.formTitleEl.textContent = type === 'room' ? '새 개인 방 만들기 (공동 건물 내)' : '새 독립형 개인 도서관 만들기';
    this.typeSelect.value = type;
    this.nameInput.value = '';
    this.descInput.value = '';
    this.formTheme = themeId ?? (type === 'room' ? 'cozy-reading-room' : 'classic-library');
    this.renderFormThemeGrid();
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
      themeId: this.formTheme,
      visibility: this.visSelect.value as SpaceVisibility
    };

    const { space } = this.manager.createSpace(input);
    this.closeCreateForm();
    this.renderLists();
    // Stay in list or let user inspect; also highlight newly created space
    void space;
  }

  /**
   * 1-tap quick start: creates a starter space (default starter furniture layout from
   * LibrarySpaceFactory, saved to reading_atlas_spaces_v1) with the selected theme and
   * enters it immediately — no form hurdle.
   */
  private quickCreate(type: SpaceType): void {
    if (this.quickBusy) return;
    this.quickBusy = true;
    window.setTimeout(() => {
      this.quickBusy = false;
    }, 800);

    const themeId = this.quickTheme;
    const theme = SPACE_THEMES[themeId];
    const copy = QUICK_START[themeId];
    const input: CreateSpaceInput = {
      type,
      name: type === 'room' ? copy.roomName : copy.standaloneName,
      description: theme.descriptionKo,
      themeId,
      visibility: 'PRIVATE'
    };
    const { space } = this.manager.createSpace(input);
    this.closeCreateForm();
    this.drawers.close();
    this.cb.onEnterSpace(space, false);
  }

  private renderWelcome(): string {
    return `
      <section class="lib-welcome" data-lib-welcome>
        <p class="lib-welcome__lead">내 서재를 만들면 3D로 꾸미고, 책장에서 고전 28권을 바로 꺼내 읽을 수 있어요.</p>
        <div class="lib-welcome__step">
          <span class="lib-welcome__label">01 · 서재 분위기 고르기</span>
          <div class="lib-theme-grid" data-quick-theme-grid role="radiogroup" aria-label="서재 테마 선택">
            ${this.themeCardsHtml('quick', this.quickTheme)}
          </div>
        </div>
        <div class="lib-welcome__step">
          <span class="lib-welcome__label">02 · 바로 시작하기</span>
          <div class="lib-quick-actions">
            <button class="lib-btn lib-btn--primary lib-quick-btn lib-quick-btn--main" type="button" data-quick-standalone>
              <span data-quick-standalone-label>${escapeHtml(QUICK_START[this.quickTheme].action)}</span>
            </button>
            <button class="lib-btn lib-quick-btn" type="button" data-quick-room>공동 건물 개인 방 바로 만들기</button>
            <button class="lib-btn lib-quick-btn lib-quick-btn--form" type="button" data-quick-form>직접 설정해서 만들기</button>
          </div>
        </div>
        <p class="lib-welcome__note">만든 서재는 이 기기에 자동 저장되고, 언제든 테마와 가구를 바꿀 수 있어요. 책장에서 고전 28권을 바로 꺼내 읽어 보세요.</p>
      </section>
    `;
  }

  private bindWelcome(): void {
    const grid = this.listWrap.querySelector<HTMLElement>('[data-quick-theme-grid]');
    grid?.addEventListener('click', (ev) => {
      const card = (ev.target as HTMLElement).closest<HTMLElement>('[data-quick-theme]');
      if (!card) return;
      const next = resolveTheme(card.dataset.quickTheme ?? '');
      this.quickTheme = next;
      grid.querySelectorAll<HTMLElement>('.lib-theme-card').forEach((c) => {
        const on = c.dataset.themeId === next;
        c.classList.toggle('is-selected', on);
        c.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      const label = this.listWrap.querySelector<HTMLElement>('[data-quick-standalone-label]');
      if (label) label.textContent = QUICK_START[next].action;
    });

    this.listWrap.querySelector('[data-quick-standalone]')?.addEventListener('click', () => this.quickCreate('standalone'));
    this.listWrap.querySelector('[data-quick-room]')?.addEventListener('click', () => this.quickCreate('room'));
    this.listWrap.querySelector('[data-quick-form]')?.addEventListener('click', () => this.openCreateForm('standalone', this.quickTheme));
  }

  private renderSpaceCard(space: LibrarySpace): string {
    const vis = getVisibilityMeta(space.visibility);
    const themeId = resolveTheme(space.themeId);
    const theme = SPACE_THEMES[themeId];
    const typeLabel = space.type === 'room' ? '공동 건물 개인 방' : '독립형 도서관';
    return `
      <article class="lib-card" data-space-id="${escapeHtml(space.id)}">
        <div class="lib-card__media">
          <img src="${themePreviewSrc(themeId)}" alt="${escapeHtml(theme.name)} 테마 미리보기" width="520" height="266" loading="lazy" decoding="async" />
        </div>
        <div class="lib-card__body">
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
            <button class="lib-btn lib-btn--exhibit" type="button" data-exhibitions-space="${escapeHtml(space.id)}">전시 관리</button>
            <button class="lib-btn lib-btn--share" type="button" data-share-space="${escapeHtml(space.id)}">공유</button>
            <button class="lib-btn lib-btn--danger" type="button" data-delete-space="${escapeHtml(space.id)}">삭제</button>
          </div>
        </div>
      </article>
    `;
  }

  private renderLists(): void {
    const standalone = this.manager.listSpaces('standalone');
    const rooms = this.manager.listSpaces('room');
    const isEmpty = standalone.length === 0 && rooms.length === 0;

    // First run: welcome card replaces the bare empty lists + duplicate header buttons.
    this.introSubEl.hidden = isEmpty;
    this.createRowEl.hidden = isEmpty;

    if (isEmpty) {
      this.listWrap.innerHTML = this.renderWelcome();
      this.bindWelcome();
      return;
    }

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

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-exhibitions-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const space = this.manager.getSpace(btn.dataset.exhibitionsSpace!);
        if (!space) return;
        this.cb.onManageExhibitions?.(space);
      });
    });

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-share-space]').forEach((btn) => {
      btn.addEventListener('click', () => void this.handleShare(btn));
    });

    this.listWrap.querySelectorAll<HTMLButtonElement>('[data-delete-space]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteSpace!;
        if (this.manager.deleteSpace(id)) {
          deleteExhibitionsForSpace(id);
          void deleteSpaceFromCloud(id);
        }
        this.renderLists();
      });
    });
  }

  open(): void {
    this.openState = true;
    this.renderLists();
    this.el.classList.add('is-open');
    this.el.setAttribute('aria-hidden', 'false');
    /* Refresh the cloud status pill each time the drawer opens (silent when offline/unconfigured). */
    void checkCloudHealth(true);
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
