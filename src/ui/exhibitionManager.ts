/**
 * Reading Atlas — Personal Exhibition Manager (PR #15 · `전시 관리`).
 *
 * Editorial sheet for curating a personal space's exhibitions:
 *   1. `+ 전시물 추가`
 *   2. choose a CREATOR STUDIO creation (live list, never copies the body)
 *   3. choose an exhibition type — `책장` · `벽면 액자` · `독서대`
 *   4. choose a free slot for the current furniture layout + `공개 / 비공개`
 *   5. remove an exhibition (with the note "원본 글은 CREATOR STUDIO에 그대로 유지됩니다")
 *   6. preview an exhibition in the Editorial Exhibition Reader
 *   7. `방문자 관점 보기` toggle — hides `private` items immediately (list + 3D room)
 *
 * Palette follows the Reading Atlas editorial tokens (`--canvas`, `--surface`, `--ink`,
 * `--accent`, `--brass`, 1px hairlines, zero shadows) so Day / Dusk themes work as-is.
 */
import type { LibrarySpace, SpaceType } from '../library/LibrarySpace';
import type { LibrarySpaceManager } from '../library/LibrarySpaceManager';
import {
  EXHIBITION_COLLECTIONS,
  EXHIBITION_DISPLAY_KIND_META,
  MAX_CUSTOM_COLLECTIONS_PER_SPACE,
  displayKindToBaseType,
  effectiveDisplayKind,
  effectivePrivacy,
  exhibitionCollectionMeta,
  exhibitionDisplayKindMeta,
  isExhibitionCollectionId,
  isExhibitionDisplayKind,
  isExhibitionPrivacy,
  privacyLabelKo,
  type Exhibition,
  type ExhibitionCollectionId,
  type ExhibitionDisplayItem,
  type ExhibitionDisplayKind,
  type ExhibitionPrivacy,
  type ExhibitionType,
  type ExhibitionVisibility
} from '../exhibition/types';
import * as exhibitionStore from '../exhibition/exhibitionStore';
import * as collectionStore from '../exhibition/collectionStore';
import * as creationStore from '../creator/creationStore';
import { kindMeta, type Creation } from '../creator/types';
import {
  firstFreeSlot,
  listSlotOptions,
  resolveExhibitionPosition
} from '../exhibition/slots';
import {
  deleteCustomCollectionFromCloud,
  deleteExhibitionFromCloud,
  pushCustomCollectionToCloud
} from '../sync/cloudSync';
import type { DrawerManager, ManagedDrawer } from './drawerManager';
import { ExhibitionCorePanel } from './exhibitionCorePanel';

export interface ExhibitionManagerCallbacks {
  /** Visitor-view toggle changed — the active 3D room should hide/show private items. */
  onVisitorViewChange?: (visitorView: boolean) => void;
  /** `미리보기` — open the Editorial Exhibition Reader for a live-joined item. */
  onPreview?: (item: ExhibitionDisplayItem, spaceName: string) => void;
  /** Empty-studio CTA — open CREATOR STUDIO to write a first piece. */
  onOpenStudio?: () => void;
}

export interface ExhibitionManagerDebugState {
  open: boolean;
  spaceId: string | null;
  spaceName: string;
  visitorView: boolean;
  addOpen: boolean;
  count: number;
  totalCount: number;
  pendingDeleteId: string | null;
  items: Array<{
    id: string;
    creationId: string;
    exhibitionType: string;
    typeLabel: string;
    slotKey: string;
    slotLabel: string;
    visibility: string;
    title: string;
    creationMissing: boolean;
  }>;
}

interface AddDraft {
  creationId: string | null;
  exhibitionType: ExhibitionType;
  displayKind: ExhibitionDisplayKind;
  collectionTag: string;
  slotKey: string;
  visibility: ExhibitionVisibility;
  privacy: ExhibitionPrivacy;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`;
}

function excerptOf(text: string, max = 96): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export class ExhibitionManagerDrawer implements ManagedDrawer {
  readonly id = 'exhibitions';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly manager: LibrarySpaceManager;
  private readonly cb: ExhibitionManagerCallbacks;

  private openState = false;
  private spaceId: string | null = null;
  private spaceName = '';
  private spaceType: SpaceType = 'standalone';
  private visitorView = false;
  private addOpen = false;
  private pendingDeleteId: string | null = null;
  private colPanelOpen = false;
  private corePanelOpen = false;
  private editingColId: string | null = null;
  private pendingDeleteColId: string | null = null;
  private readonly corePanel = new ExhibitionCorePanel(
    () => this.spaceId,
    () => this.render()
  );
  private draft: AddDraft = {
    creationId: null,
    exhibitionType: 'frame',
    displayKind: 'frame',
    collectionTag: 'my_writings',
    slotKey: '',
    visibility: 'public',
    privacy: 'public'
  };
  private toastTimer: number | null = null;

  private readonly bodyEl: HTMLElement;
  private readonly toastEl: HTMLElement;

  constructor(root: HTMLElement, drawers: DrawerManager, manager: LibrarySpaceManager, cb: ExhibitionManagerCallbacks = {}) {
    this.drawers = drawers;
    this.manager = manager;
    this.cb = cb;

    const wrap = document.createElement('div');
    wrap.innerHTML = `
      <aside class="sheet exmanager" id="exhibition-manager" aria-hidden="true" aria-label="Exhibition Manager">
        <div class="sheet__head">
          <span class="sheet__kicker">Personal Exhibition<span class="sheet__dot"></span>전시 관리</span>
          <button class="sheet__close" type="button" data-exm-close aria-label="Close Exhibition Manager">×</button>
        </div>
        <div class="exm__body" data-exm-body></div>
        <div class="exm__toast" data-exm-toast role="status" aria-live="polite" hidden></div>
      </aside>
    `;
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);
    this.bodyEl = this.element.querySelector<HTMLElement>('[data-exm-body]')!;
    this.toastEl = this.element.querySelector<HTMLElement>('[data-exm-toast]')!;

    this.element.querySelector('[data-exm-close]')?.addEventListener('click', () => this.drawers.close());
    this.bodyEl.addEventListener('click', (e) => this.handleClick(e));
    this.bodyEl.addEventListener('change', (e) => this.handleChange(e));
    collectionStore.subscribeCustomCollections(() => {
      if (this.openState) this.render();
    });

    exhibitionStore.subscribeExhibitions(() => {
      if (this.openState) this.render();
    });
    creationStore.subscribeCreations(() => {
      if (this.openState) this.render();
    });
    manager.subscribe(() => {
      if (this.openState) this.render();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Drawer lifecycle                                                    */
  /* ------------------------------------------------------------------ */

  isOpen(): boolean {
    return this.openState;
  }

  /** Prepares the sheet for one personal space (call before `drawers.open('exhibitions')`). */
  openForSpace(space: LibrarySpace): void {
    this.spaceId = space.id;
    this.spaceName = space.name;
    this.spaceType = space.type;
    this.visitorView = false;
    this.addOpen = false;
    this.pendingDeleteId = null;
    this.draft = {
      creationId: null,
      exhibitionType: 'frame',
      displayKind: 'frame',
      collectionTag: 'my_writings',
      slotKey: '',
      visibility: 'public',
      privacy: 'public'
    };
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    this.render();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.addOpen = false;
    this.pendingDeleteId = null;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
    /* Visitor-preview is a check-tool, not a saved setting: leave it when the sheet closes. */
    if (this.visitorView) {
      this.visitorView = false;
      this.cb.onVisitorViewChange?.(false);
    }
  }

  isVisitorView(): boolean {
    return this.visitorView;
  }

  setVisitorView(on: boolean): void {
    if (this.visitorView === on) return;
    this.visitorView = on;
    this.cb.onVisitorViewChange?.(on);
    if (this.openState) this.render();
  }

  showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 3600);
  }

  /* ------------------------------------------------------------------ */
  /* Data helpers                                                        */
  /* ------------------------------------------------------------------ */

  private placements() {
    if (!this.spaceId) return [];
    return this.manager.getLayout(this.spaceId)?.placements ?? [];
  }

  private occupiedSlots(exceptId: string | null = null): Set<string> {
    const set = new Set<string>();
    if (!this.spaceId) return set;
    for (const ex of exhibitionStore.listExhibitionsForSpace(this.spaceId)) {
      if (ex.id === exceptId) continue;
      set.add(ex.slotKey);
    }
    return set;
  }

  private slotLabel(key: string, type: ExhibitionType): string {
    const option = listSlotOptions(type, this.spaceType, this.placements()).find((o) => o.key === key);
    if (option) return option.labelKo;
    const m = /^shelf-(\d+)$/.exec(key);
    if (m) return `책장 진열 ${m[1]}`;
    const wall = /^wall-(north|south|east|west)$/.exec(key);
    if (wall) {
      const names: Record<string, string> = { north: '북쪽 벽', east: '동쪽 벽', west: '서쪽 벽', south: '남쪽 벽' };
      return `${names[wall[1]]} 액자`;
    }
    return key;
  }

  private defaultSlotFor(type: ExhibitionType, occupied: Set<string>): string {
    const free = firstFreeSlot(type, this.spaceType, this.placements(), occupied);
    return free?.key ?? '';
  }

  private ensureDraftSlot(): void {
    const occupied = this.occupiedSlots();
    const options = listSlotOptions(this.draft.exhibitionType, this.spaceType, this.placements());
    const current = options.find((o) => o.key === this.draft.slotKey);
    if (current && current.available && !occupied.has(current.key)) return;
    this.draft.slotKey = this.defaultSlotFor(this.draft.exhibitionType, occupied);
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  private render(): void {
    if (!this.spaceId) {
      this.bodyEl.innerHTML = '';
      return;
    }
    const scrollEl = this.bodyEl;
    const prevScroll = scrollEl.scrollTop;
    const space = this.manager.getSpace(this.spaceId);
    if (space) {
      this.spaceName = space.name;
      this.spaceType = space.type;
    }
    const all = exhibitionStore.listExhibitionsForSpace(this.spaceId);
    const privateCount = all.filter((e) => e.visibility === 'private').length;
    const visible = this.visitorView ? all.filter((e) => e.visibility === 'public') : all;
    const creations = creationStore.loadCreations();
    if (this.addOpen) this.ensureDraftSlot();

    const cardsHtml = visible.length
      ? visible.map((ex) => this.renderCard(ex)).join('')
      : `<div class="exm__empty" data-exm-empty>
           <p class="exm__empty-en">The walls are still bare.</p>
           <p class="exm__empty-ko">${
             all.length > 0 && this.visitorView
               ? '방문자에게 공개된 전시물이 없습니다. 비공개 전시물은 방문자에게 보이지 않습니다.'
               : '아직 전시된 글이 없습니다. CREATOR STUDIO에 쓴 글을 책장·벽면·독서대에 전시해 보세요.'
           }</p>
         </div>`;

    this.bodyEl.innerHTML = `
      <div class="exm__hero">
        <div class="exm__plate">CURATED PERSONAL SPACE</div>
        <div class="exm__hero-row">
          <h2 class="exm__title">전시 관리</h2>
          <span class="exm__space" data-exm-space-name>${escapeHtml(this.spaceName)}</span>
        </div>
        <p class="exm__sub">CREATOR STUDIO의 글을 책장·벽면 액자·독서대에 전시합니다. 원본 글은 CREATOR STUDIO에 그대로 유지됩니다.</p>
      </div>

      <div class="exm__toolbar">
        <button class="exm__add" type="button" data-exm-add aria-expanded="${this.addOpen ? 'true' : 'false'}">+ 전시물 추가</button>
        <button class="exm__visitor${this.corePanelOpen ? ' is-active' : ''}" type="button" data-exm-core-toggle aria-pressed="${this.corePanelOpen ? 'true' : 'false'}">내 전시 프로젝트</button>
        <button class="exm__visitor${this.colPanelOpen ? ' is-active' : ''}" type="button" data-exm-col-toggle aria-pressed="${this.colPanelOpen ? 'true' : 'false'}">컬렉션 관리</button>
        <button class="exm__visitor${this.visitorView ? ' is-active' : ''}" type="button" data-exm-visitor aria-pressed="${this.visitorView ? 'true' : 'false'}">
          <span class="exm__visitor-dot" aria-hidden="true"></span>방문자 관점 보기
        </button>
      </div>
      ${
        this.visitorView
          ? `<div class="exm__notice" data-exm-visitor-notice>방문자 관점 — 비공개 전시물 ${privateCount}개가 숨겨졌습니다. 방문자에게는 공개 전시물 ${visible.length}개만 보입니다.</div>`
          : ''
      }
      ${this.corePanelOpen ? this.corePanel.render() : ''}
      ${this.colPanelOpen ? this.renderCollectionsPanel(all) : ''}
      ${this.addOpen ? this.renderAddForm(creations) : ''}

      <div class="exm__list" data-exm-list>${cardsHtml}</div>
      <p class="exm__footnote">전시를 제거해도 <strong>원본 글은 CREATOR STUDIO에 그대로 유지됩니다.</strong></p>
    `;
    scrollEl.scrollTop = prevScroll;
  }

  private renderCard(ex: ReturnType<typeof exhibitionStore.listExhibitionsForSpace>[number]): string {
    const creation = creationStore.getCreation(ex.creationId);
    const dKind = effectiveDisplayKind(ex);
    const typeMeta = exhibitionDisplayKindMeta(dKind);
    const customCols = this.spaceId ? collectionStore.listCustomCollectionsForSpace(this.spaceId) : [];
    const colMeta = exhibitionCollectionMeta(ex.collectionTag, customCols, ex.collectionTitle);
    const privacy = effectivePrivacy(ex);
    const occupied = this.occupiedSlots(ex.id);
    const options = listSlotOptions(ex.exhibitionType, this.spaceType, this.placements());
    const slotOptions = options
      .map((o) => {
        const taken = occupied.has(o.key) && o.key !== ex.slotKey;
        const disabled = !o.available || taken;
        return `<option value="${o.key}" ${o.key === ex.slotKey ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${escapeHtml(
          o.labelKo
        )}${taken ? ' · 사용 중' : !o.available ? ' · 사용 불가' : ''}</option>`;
      })
      .join('');
    const kind = creation ? kindMeta(creation.kind) : null;
    const title = creation ? creation.title : '원본 글을 찾을 수 없습니다';
    const bodyText = creation ? excerptOf(creation.body) : 'CREATOR STUDIO에서 삭제되었거나 아직 동기화되지 않은 글입니다.';
    const isPrivate = privacy === 'private';
    const off = ex.offset ?? { x: 0, y: 0, z: 0, rotY: 0 };
    const colOptions = [
      ...EXHIBITION_COLLECTIONS.map(
        (c) => `<option value="${c.id}" ${c.id === (ex.collectionTag ?? 'my_writings') ? 'selected' : ''}>${escapeHtml(c.labelKo)}</option>`
      ),
      ...customCols.map(
        (c) => `<option value="${escapeHtml(c.id)}" ${c.id === ex.collectionTag ? 'selected' : ''}>${escapeHtml(c.title)} (나의 컬렉션)</option>`
      )
    ].join('');

    return `
      <article class="exm-card${isPrivate ? ' is-private' : ''}" data-exm-card="${escapeHtml(ex.id)}" data-exhibition-id="${escapeHtml(
        ex.id
      )}" data-visibility="${ex.visibility}" data-privacy="${privacy}" data-type="${ex.exhibitionType}" data-display-kind="${dKind}">
        <div class="exm-card__top">
          <span class="exm-card__type" data-exm-typebadge="${dKind}">${escapeHtml(typeMeta.labelKo)}</span>
          <span class="exm-card__slot" data-exm-slotlabel>${escapeHtml(colMeta.labelKo)}</span>
          <span class="exm-card__visbadge" data-exm-visbadge>${escapeHtml(privacyLabelKo(privacy))}</span>
        </div>
        <div class="exm-card__main">
          ${kind ? `<span class="exm-card__kind">${escapeHtml(kind.labelKo)}</span>` : ''}
          <h4 class="exm-card__title" data-exm-card-title>${escapeHtml(title)}</h4>
          <p class="exm-card__excerpt">${escapeHtml(bodyText)}</p>
          <div class="exm-card__meta">${
            creation ? `v${creation.currentVersion} · ${escapeHtml(fmtDate(creation.updatedAt))}` : '원본 없음'
          } · <span data-exm-sort>${ex.sortOrder}</span>번째 · ${escapeHtml(this.slotLabel(ex.slotKey, ex.exhibitionType))}</div>
        </div>
        <div class="exm-card__controls">
          <label class="exm-card__field">
            <span>자리</span>
            <select data-exm-card-slot="${escapeHtml(ex.id)}" aria-label="전시 자리 변경">${slotOptions}</select>
          </label>
          <label class="exm-card__field">
            <span>주제</span>
            <select data-exm-card-collection="${escapeHtml(ex.id)}" aria-label="전시 주제 변경">${colOptions}</select>
          </label>
        </div>
        <div class="exm-card__controls">
          <div class="exm-card__visseg" role="group" aria-label="공개 범위">
            <button type="button" class="${privacy === 'public' ? 'is-active' : ''}" data-exm-card-vis="${escapeHtml(ex.id)}" data-vis="public" aria-pressed="${privacy === 'public'}">전체 공개</button>
            <button type="button" class="${privacy === 'visitors' ? 'is-active' : ''}" data-exm-card-vis="${escapeHtml(ex.id)}" data-vis="visitors" aria-pressed="${privacy === 'visitors'}">방문자</button>
            <button type="button" class="${privacy === 'private' ? 'is-active' : ''}" data-exm-card-vis="${escapeHtml(ex.id)}" data-vis="private" aria-pressed="${privacy === 'private'}">비공개</button>
          </div>
        </div>
        <div class="exm-card__nudge" role="group" aria-label="전시물 위치 및 회전 조정">
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="-0.15" data-dz="0" data-dr="0" title="왼쪽 이동">←</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="0.15" data-dz="0" data-dr="0" title="오른쪽 이동">→</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="0" data-dz="-0.15" data-dr="0" title="앞으로 이동">↑</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="0" data-dz="0.15" data-dr="0" title="뒤로 이동">↓</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="0" data-dz="0" data-dr="-0.2618" title="반시계 15° 회전">↺</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge="${escapeHtml(ex.id)}" data-dx="0" data-dz="0" data-dr="0.2618" title="시계 15° 회전">↻</button>
          <button type="button" class="exm-nudge-btn" data-exm-nudge-reset="${escapeHtml(ex.id)}" title="위치 초기화">초기화</button>
          <span class="exm-nudge-readout">x:${off.x.toFixed(1)} z:${off.z.toFixed(1)} ${Math.round((off.rotY * 180) / Math.PI)}°</span>
        </div>
        <div class="exm-card__actions">
          <button class="lib-btn" type="button" data-exm-preview="${escapeHtml(ex.id)}" ${creation ? '' : 'disabled'}>미리보기</button>
          <button class="lib-btn lib-btn--danger" type="button" data-exm-delete="${escapeHtml(ex.id)}">전시 제거</button>
        </div>
        ${
          this.pendingDeleteId === ex.id
            ? `<div class="exm-card__confirm" data-exm-confirm="${escapeHtml(ex.id)}">
                 <p>전시 자리만 제거됩니다. <strong>원본 글은 CREATOR STUDIO에 그대로 유지됩니다.</strong></p>
                 <div class="exm-card__confirm-actions">
                   <button class="lib-btn lib-btn--danger" type="button" data-exm-delete-confirm="${escapeHtml(ex.id)}">제거하기</button>
                   <button class="lib-btn" type="button" data-exm-delete-cancel>취소</button>
                 </div>
               </div>`
            : ''
        }
      </article>
    `;
  }

  private renderCollectionsPanel(all: Exhibition[]): string {
    const customCols = collectionStore.listCustomCollectionsForSpace(this.spaceId ?? '');
    const countByCol = new Map<string, number>();
    for (const ex of all) {
      const tag = ex.collectionTag ?? 'my_writings';
      countByCol.set(tag, (countByCol.get(tag) ?? 0) + 1);
    }
    const defaultRows = EXHIBITION_COLLECTIONS.map(
      (c) => `
        <li class="exm-col-row exm-col-row--builtin">
          <div class="exm-col-row__info">
            <span class="exm-col-row__name">${escapeHtml(c.labelKo)}</span>
            <span class="exm-col-row__meta">${escapeHtml(c.labelEn)} · 기본</span>
          </div>
          <span class="exm-col-row__count">${countByCol.get(c.id) ?? 0}점</span>
        </li>
      `
    ).join('');

    const customRows =
      customCols.length === 0
        ? `<p class="exm__hint">아직 만든 컬렉션이 없습니다. 최대 ${MAX_CUSTOM_COLLECTIONS_PER_SPACE}개까지 추가할 수 있습니다.</p>`
        : `<ul class="exm-cols__list">${customCols
            .map((c) => {
              const cnt = countByCol.get(c.id) ?? 0;
              if (this.editingColId === c.id) {
                return `
                  <li class="exm-col-row is-editing" data-exm-col-row="${escapeHtml(c.id)}">
                    <div class="exm-col-form">
                      <input type="text" class="exm-col-input" data-exm-col-edit-title="${escapeHtml(c.id)}" value="${escapeHtml(c.title)}" maxlength="24" placeholder="컬렉션 이름 (1~24자)" />
                      <input type="text" class="exm-col-input" data-exm-col-edit-desc="${escapeHtml(c.id)}" value="${escapeHtml(c.description)}" maxlength="80" placeholder="간단한 설명 (최대 80자)" />
                      <div class="exm-col-form__actions">
                        <button type="button" class="lib-btn lib-btn--primary" data-exm-col-save="${escapeHtml(c.id)}">저장</button>
                        <button type="button" class="lib-btn" data-exm-col-cancel>취소</button>
                      </div>
                    </div>
                  </li>
                `;
              }
              return `
                <li class="exm-col-row" data-exm-col-row="${escapeHtml(c.id)}">
                  <div class="exm-col-row__info">
                    <span class="exm-col-row__name">${escapeHtml(c.title)}</span>
                    ${c.description ? `<span class="exm-col-row__desc">${escapeHtml(c.description)}</span>` : ''}
                  </div>
                  <div class="exm-col-row__right">
                    <span class="exm-col-row__count">${cnt}점</span>
                    <button type="button" class="exm__linkbtn" data-exm-col-edit="${escapeHtml(c.id)}">수정</button>
                    <button type="button" class="exm__linkbtn is-danger" data-exm-col-del="${escapeHtml(c.id)}">삭제</button>
                  </div>
                  ${
                    this.pendingDeleteColId === c.id
                      ? `<div class="exm-col-confirm" data-exm-col-confirm="${escapeHtml(c.id)}">
                           <p>컬렉션만 삭제됩니다. <strong>연결된 전시물(${cnt}점)은 ‘직접 쓴 글’로 이동하고, 원본 글은 유지됩니다.</strong></p>
                           <div class="exm-col-confirm__actions">
                             <button type="button" class="lib-btn lib-btn--danger" data-exm-col-del-confirm="${escapeHtml(c.id)}">삭제하기</button>
                             <button type="button" class="lib-btn" data-exm-col-del-cancel>취소</button>
                           </div>
                         </div>`
                      : ''
                  }
                </li>
              `;
            })
            .join('')}</ul>`;

    const atLimit = customCols.length >= MAX_CUSTOM_COLLECTIONS_PER_SPACE;
    return `
      <section class="exm-cols" data-exm-cols>
        <div class="exm__form-head">
          <strong>전시 컬렉션 관리 (${customCols.length}/${MAX_CUSTOM_COLLECTIONS_PER_SPACE})</strong>
          <button class="exm__linkbtn" type="button" data-exm-col-toggle>닫기</button>
        </div>
        <div class="exm__step"><span>01</span> 나의 컬렉션</div>
        ${customRows}
        <div class="exm__step"><span>02</span> 새 컬렉션 만들기</div>
        <div class="exm-col-form">
          <input type="text" class="exm-col-input" data-exm-col-new-title maxlength="24" placeholder="새 컬렉션 이름 (예: 철학과 사상)" ${atLimit ? 'disabled' : ''} />
          <input type="text" class="exm-col-input" data-exm-col-new-desc maxlength="80" placeholder="간단한 설명 (선택, 최대 80자)" ${atLimit ? 'disabled' : ''} />
          <div class="exm-col-form__actions">
            <button type="button" class="lib-btn lib-btn--primary" data-exm-col-create ${atLimit ? 'disabled' : ''}>컬렉션 추가</button>
          </div>
          ${atLimit ? `<p class="exm__hint is-warn">사용자 컬렉션은 공간당 최대 ${MAX_CUSTOM_COLLECTIONS_PER_SPACE}개까지 만들 수 있습니다.</p>` : ''}
        </div>
        <div class="exm__step"><span>03</span> 기본 컬렉션 (삭제 불가)</div>
        <ul class="exm-cols__list">${defaultRows}</ul>
      </section>
    `;
  }

  private renderAddForm(creations: Creation[]): string {
    const occupied = this.occupiedSlots();
    const slots = listSlotOptions(this.draft.exhibitionType, this.spaceType, this.placements());
    const selectedKind = exhibitionDisplayKindMeta(this.draft.displayKind);
    const creationsHtml =
      creations.length === 0
        ? `<div class="exm__no-creations">
             <p>아직 CREATOR STUDIO에 글이 없습니다. 먼저 글을 쓴 뒤 전시해 보세요.</p>
             <button class="lib-btn lib-btn--primary" type="button" data-exm-open-studio>CREATOR STUDIO 열기</button>
           </div>`
        : creations
            .map((c) => {
              const km = kindMeta(c.kind);
              const picked = this.draft.creationId === c.id;
              return `
                <button class="exm-pick-creation${picked ? ' is-active' : ''}" type="button" data-exm-pick-creation="${escapeHtml(
                  c.id
                )}" aria-pressed="${picked}">
                  <span class="exm-pick-creation__kind">${escapeHtml(km.labelKo)}</span>
                  <span class="exm-pick-creation__title">${escapeHtml(c.title || '제목 없는 글')}</span>
                  <span class="exm-pick-creation__meta">v${c.currentVersion} · ${escapeHtml(fmtDate(c.updatedAt))} · 출처 ${
                c.sources.length
              }</span>
                </button>
              `;
            })
            .join('');

    const typeButtons = EXHIBITION_DISPLAY_KIND_META.map(
      (t) => `
        <button class="exm-type${this.draft.displayKind === t.id ? ' is-active' : ''}" type="button" data-exm-pick-kind="${
        t.id
      }" aria-pressed="${this.draft.displayKind === t.id}">
          <span class="exm-type__ko">${escapeHtml(t.labelKo)}</span>
          <em class="exm-type__en">${escapeHtml(t.labelEn)}</em>
        </button>
      `
    ).join('');

    const customCols = collectionStore.listCustomCollectionsForSpace(this.spaceId ?? '');
    const collectionOptions = [
      ...EXHIBITION_COLLECTIONS.map(
        (c) => `<option value="${c.id}" ${this.draft.collectionTag === c.id ? 'selected' : ''}>${escapeHtml(c.labelKo)} · ${escapeHtml(c.labelEn)}</option>`
      ),
      ...customCols.map(
        (c) => `<option value="${escapeHtml(c.id)}" ${this.draft.collectionTag === c.id ? 'selected' : ''}>${escapeHtml(c.title)} · 나의 컬렉션</option>`
      ),
    ].join('');

    const slotOptions = slots
      .map((o) => {
        const taken = occupied.has(o.key);
        const disabled = !o.available || taken;
        return `<option value="${o.key}" ${o.key === this.draft.slotKey ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${escapeHtml(
          o.labelKo
        )}${taken ? ' · 사용 중' : !o.available ? ` · ${escapeHtml(o.unavailableReason ?? '사용 불가')}` : ''}</option>`;
      })
      .join('');

    const anyAvailable = slots.some((o) => o.available && !occupied.has(o.key));
    const canSubmit = !!this.draft.creationId && anyAvailable && !!this.draft.slotKey && !occupied.has(this.draft.slotKey);

    return `
      <section class="exm__form" data-exm-form>
        <div class="exm__form-head">
          <strong>새 전시물 추가</strong>
          <button class="exm__linkbtn" type="button" data-exm-add-cancel>닫기</button>
        </div>
        <div class="exm__step"><span>01</span> CREATOR STUDIO 글 선택</div>
        <div class="exm__creations" data-exm-creations>${creationsHtml}</div>
        <div class="exm__step"><span>02</span> 전시 방식 (5종)</div>
        <div class="exm-types" role="group" aria-label="전시 방식">${typeButtons}</div>
        <p class="exm__hint" data-exm-type-hint>${escapeHtml(selectedKind.hint)}</p>
        <div class="exm__step"><span>03</span> 주제 컬렉션 &amp; 자리</div>
        <label class="exm__slotline">
          <span class="exm__slotlabel">전시 주제</span>
          <select data-exm-collection aria-label="전시 주제">${collectionOptions}</select>
        </label>
        <label class="exm__slotline">
          <span class="exm__slotlabel">자리 선택</span>
          <select data-exm-slot aria-label="전시 자리" ${slots.some((o) => o.available) ? '' : 'disabled'}>${slotOptions}</select>
        </label>
        ${anyAvailable ? '' : '<p class="exm__hint is-warn">지금 서재 배치에서는 빈 자리가 없습니다. 다른 방식을 고르거나 가구를 옮겨 보세요.</p>'}
        <div class="exm__step"><span>04</span> 공개 범위</div>
        <div class="exm__visseg" role="group" aria-label="공개 범위">
          <button type="button" class="${this.draft.privacy === 'public' ? 'is-active' : ''}" data-exm-pick-vis="public" aria-pressed="${
    this.draft.privacy === 'public'
  }">전체 공개 <em>PUBLIC</em></button>
          <button type="button" class="${this.draft.privacy === 'visitors' ? 'is-active' : ''}" data-exm-pick-vis="visitors" aria-pressed="${
    this.draft.privacy === 'visitors'
  }">방문자 공개 <em>VISITORS</em></button>
          <button type="button" class="${this.draft.privacy === 'private' ? 'is-active' : ''}" data-exm-pick-vis="private" aria-pressed="${
    this.draft.privacy === 'private'
  }">비공개 <em>PRIVATE</em></button>
        </div>
        <div class="exm__form-actions">
          <button class="lib-btn" type="button" data-exm-add-cancel>취소</button>
          <button class="lib-btn lib-btn--primary" type="button" data-exm-submit ${canSubmit ? '' : 'disabled'}>이 서재에 전시하기</button>
        </div>
      </section>
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */

  private handleClick(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const hit = (sel: string): HTMLElement | null => target.closest<HTMLElement>(sel);

    if (hit('[data-exm-add]')) {
      this.addOpen = !this.addOpen;
      this.pendingDeleteId = null;
      if (this.addOpen) {
        const creations = creationStore.loadCreations();
        if (!this.draft.creationId && creations.length > 0) this.draft.creationId = creations[0].id;
        this.draft.slotKey = '';
        this.ensureDraftSlot();
      }
      this.render();
      return;
    }
    if (hit('[data-exm-add-cancel]')) {
      this.addOpen = false;
      this.render();
      return;
    }
    if (hit('[data-exm-open-studio]')) {
      this.cb.onOpenStudio?.();
      return;
    }
    if (hit('[data-exm-visitor]')) {
      this.setVisitorView(!this.visitorView);
      return;
    }
    if (hit('[data-exm-core-toggle]')) {
      this.corePanelOpen = !this.corePanelOpen;
      if (this.corePanelOpen) {
        this.colPanelOpen = false;
        this.addOpen = false;
        void this.corePanel.load();
      }
      this.render();
      return;
    }
    if (this.corePanelOpen && target.closest('[data-exc-root]')) {
      void this.corePanel.handleClick(target, this.element);
      return;
    }
    if (hit('[data-exm-col-toggle]')) {
      this.colPanelOpen = !this.colPanelOpen;
      this.editingColId = null;
      this.pendingDeleteColId = null;
      this.render();
      return;
    }
    if (hit('[data-exm-col-create]')) {
      const sid = this.spaceId ?? '';
      if (!sid) return;
      const titleEl = this.element.querySelector<HTMLInputElement>('[data-exm-col-new-title]');
      const descEl = this.element.querySelector<HTMLInputElement>('[data-exm-col-new-desc]');
      const title = titleEl?.value ?? '';
      const description = descEl?.value ?? '';
      const res = collectionStore.createCustomCollection({ spaceId: sid, title, description });
      if (!res.ok) {
        return;
      }
      void pushCustomCollectionToCloud(res.collection, false).then((ok) => {
        if (ok) collectionStore.markCustomCollectionSynced(res.collection.id);
      });
      this.render();
      return;
    }
    const editColBtn = hit('[data-exm-col-edit]');
    if (editColBtn) {
      this.editingColId = editColBtn.dataset.exmColEdit ?? null;
      this.pendingDeleteColId = null;
      this.render();
      return;
    }
    if (hit('[data-exm-col-cancel]')) {
      this.editingColId = null;
      this.render();
      return;
    }
    const saveColBtn = hit('[data-exm-col-save]');
    if (saveColBtn) {
      const colId = saveColBtn.dataset.exmColSave;
      const sid = this.spaceId ?? '';
      if (colId && sid) {
        const titleEl = this.element.querySelector<HTMLInputElement>(`[data-exm-col-edit-title="${colId}"]`);
        const descEl = this.element.querySelector<HTMLInputElement>(`[data-exm-col-edit-desc="${colId}"]`);
        const res = collectionStore.updateCustomCollection(colId, {
          title: titleEl?.value ?? '',
          description: descEl?.value ?? '',
        });
        if (!res.ok) {
          return;
        }
        this.editingColId = null;
        void pushCustomCollectionToCloud(res.collection, true).then((ok) => {
          if (ok) collectionStore.markCustomCollectionSynced(res.collection.id);
        });
        this.render();
      }
      return;
    }
    const delColBtn = hit('[data-exm-col-del]');
    if (delColBtn) {
      const colId = delColBtn.dataset.exmColDel ?? null;
      this.pendingDeleteColId = this.pendingDeleteColId === colId ? null : colId;
      this.editingColId = null;
      this.render();
      return;
    }
    if (hit('[data-exm-col-del-cancel]')) {
      this.pendingDeleteColId = null;
      this.render();
      return;
    }
    const delColConfirm = hit('[data-exm-col-del-confirm]');
    if (delColConfirm) {
      const colId = delColConfirm.dataset.exmColDelConfirm;
      if (colId) {
        collectionStore.deleteCustomCollection(colId);
        this.pendingDeleteColId = null;
        void deleteCustomCollectionFromCloud(colId);
        this.render();
      }
      return;
    }
    const pickCreation = hit('[data-exm-pick-creation]');
    if (pickCreation) {
      this.draft.creationId = pickCreation.dataset.exmPickCreation ?? null;
      this.render();
      return;
    }
    const pickKind = hit('[data-exm-pick-kind]');
    if (pickKind) {
      const next = pickKind.dataset.exmPickKind;
      if (isExhibitionDisplayKind(next)) {
        this.draft.displayKind = next;
        this.draft.exhibitionType = displayKindToBaseType(next);
        this.draft.slotKey = '';
        this.ensureDraftSlot();
        this.render();
      }
      return;
    }
    const pickVis = hit('[data-exm-pick-vis]');
    if (pickVis) {
      const next = pickVis.dataset.exmPickVis;
      if (isExhibitionPrivacy(next)) {
        this.draft.privacy = next;
        this.draft.visibility = next === 'private' ? 'private' : 'public';
        this.render();
      }
      return;
    }
    if (hit('[data-exm-submit]')) {
      this.submitAdd();
      return;
    }
    const cardVis = hit('[data-exm-card-vis]');
    if (cardVis) {
      const id = cardVis.dataset.exmCardVis ?? '';
      const vis = cardVis.dataset.vis;
      if (id && isExhibitionPrivacy(vis)) {
        exhibitionStore.updateExhibition(id, {
          privacy: vis,
          visibility: vis === 'private' ? 'private' : 'public'
        });
      }
      return;
    }
    const nudgeBtn = hit('[data-exm-nudge]');
    if (nudgeBtn) {
      const id = nudgeBtn.dataset.exmNudge ?? '';
      const dx = Number(nudgeBtn.dataset.dx ?? '0');
      const dz = Number(nudgeBtn.dataset.dz ?? '0');
      const dr = Number(nudgeBtn.dataset.dr ?? '0');
      if (id) exhibitionStore.nudgeExhibition(id, dx, dz, dr);
      return;
    }
    const resetBtn = hit('[data-exm-nudge-reset]');
    if (resetBtn) {
      const id = resetBtn.dataset.exmNudgeReset ?? '';
      if (id) exhibitionStore.resetExhibitionTransform(id);
      return;
    }
    const preview = hit('[data-exm-preview]');
    if (preview) {
      const id = preview.dataset.exmPreview ?? '';
      const item = exhibitionStore.resolveExhibitionItem(id);
      if (item) this.cb.onPreview?.(item, this.spaceName);
      return;
    }
    const del = hit('[data-exm-delete]');
    if (del) {
      this.pendingDeleteId = del.dataset.exmDelete ?? null;
      this.render();
      return;
    }
    if (hit('[data-exm-delete-cancel]')) {
      this.pendingDeleteId = null;
      this.render();
      return;
    }
    const confirm = hit('[data-exm-delete-confirm]');
    if (confirm) {
      const id = confirm.dataset.exmDeleteConfirm ?? '';
      if (id && exhibitionStore.getExhibition(id)) {
        /* Clear the confirm row before the store emits its re-render. */
        this.pendingDeleteId = null;
        if (exhibitionStore.deleteExhibition(id)) {
          void deleteExhibitionFromCloud(id);
          this.showToast('전시를 제거했습니다. 원본 글은 CREATOR STUDIO에 그대로 유지됩니다.');
        }
      }
      return;
    }
  }

  private handleChange(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (this.corePanelOpen && target.closest('[data-exc-root]')) {
      if (target.matches('select[data-exc-item-creation]')) {
        const val = (target as HTMLSelectElement).value;
        const label = (target as HTMLSelectElement).selectedOptions?.[0]?.dataset.label ?? '';
        const idEl = this.element.querySelector<HTMLInputElement>('[data-exc-item-source-id]');
        const labelEl = this.element.querySelector<HTMLInputElement>('[data-exc-item-source-label]');
        if (idEl) idEl.value = val;
        if (labelEl && label) labelEl.value = label;
        return;
      }
      void this.corePanel.handleChange(target);
      return;
    }

    if (target.matches('select[data-exm-collection]')) {
      const next = (target as HTMLSelectElement).value;
      if (isExhibitionCollectionId(next)) {
        this.draft.collectionTag = next;
      }
      return;
    }
    if (target.matches('select[data-exm-card-collection]')) {
      const id = target.dataset.exmCardCollection ?? '';
      const next = (target as HTMLSelectElement).value;
      if (id && isExhibitionCollectionId(next)) {
        exhibitionStore.updateExhibition(id, { collectionTag: next as ExhibitionCollectionId });
      }
      return;
    }
    if (target.matches('select[data-exm-slot]')) {
      this.draft.slotKey = (target as HTMLSelectElement).value;
      this.render();
      return;
    }
    if (target.matches('select[data-exm-card-slot]')) {
      const id = target.dataset.exmCardSlot ?? '';
      const slotKey = (target as HTMLSelectElement).value;
      const ex = exhibitionStore.getExhibition(id);
      if (!ex || !slotKey) return;
      if (slotKey === ex.slotKey) return;
      const occupied = this.occupiedSlots(id);
      if (occupied.has(slotKey)) {
        this.showToast('이미 다른 전시물이 있는 자리입니다.');
        this.render();
        return;
      }
      exhibitionStore.updateExhibition(id, {
        slotKey,
        position: resolveExhibitionPosition(slotKey, this.spaceType, this.placements())
      });
    }
  }

  private submitAdd(): void {
    if (!this.spaceId) return;
    const occupied = this.occupiedSlots();
    const creations = creationStore.loadCreations();
    const creation = creations.find((c) => c.id === this.draft.creationId) ?? null;
    if (!creation) {
      this.showToast('CREATOR STUDIO에서 전시할 글을 선택해 주세요.');
      return;
    }
    const options = listSlotOptions(this.draft.exhibitionType, this.spaceType, this.placements());
    const slot = options.find((o) => o.key === this.draft.slotKey);
    if (!slot || !slot.available) {
      this.showToast('전시할 자리를 선택해 주세요.');
      return;
    }
    if (occupied.has(slot.key)) {
      this.showToast('이미 다른 전시물이 있는 자리입니다.');
      return;
    }
    const list = exhibitionStore.listExhibitionsForSpace(this.spaceId);
    /* Close the form before the store emits its synchronous re-render. */
    this.addOpen = false;
    const created = exhibitionStore.createExhibition({
      spaceId: this.spaceId,
      creationId: creation.id,
      exhibitionType: this.draft.exhibitionType,
      displayKind: this.draft.displayKind,
      collectionTag: this.draft.collectionTag as ExhibitionCollectionId,
      slotKey: slot.key,
      position: resolveExhibitionPosition(slot.key, this.spaceType, this.placements()),
      sortOrder: list.reduce((max, e) => Math.max(max, e.sortOrder + 1), 0),
      visibility: this.draft.visibility,
      privacy: this.draft.privacy
    });
    this.showToast(`${exhibitionDisplayKindMeta(effectiveDisplayKind(created)).labelKo}에 ‘${creation.title}’을 전시했습니다.`);
  }

  getDebugState(): ExhibitionManagerDebugState {
    const all = this.spaceId ? exhibitionStore.listExhibitionsForSpace(this.spaceId) : [];
    const visible = this.visitorView ? all.filter((e) => effectivePrivacy(e) !== 'private') : all;
    return {
      open: this.openState,
      spaceId: this.spaceId,
      spaceName: this.spaceName,
      visitorView: this.visitorView,
      addOpen: this.addOpen,
      count: visible.length,
      totalCount: all.length,
      pendingDeleteId: this.pendingDeleteId,
      items: visible.map((ex) => {
        const creation = creationStore.getCreation(ex.creationId);
        return {
          id: ex.id,
          creationId: ex.creationId,
          exhibitionType: ex.exhibitionType,
          typeLabel: exhibitionDisplayKindMeta(effectiveDisplayKind(ex)).labelKo,
          slotKey: ex.slotKey,
          slotLabel: this.slotLabel(ex.slotKey, ex.exhibitionType),
          visibility: effectivePrivacy(ex),
          title: creation?.title ?? '',
          creationMissing: !creation
        };
      })
    };
  }
}

export { privacyLabelKo };
