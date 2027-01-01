/**
 * Reading Atlas — CREATOR STUDIO drawer (PR #13 · M8 Phase 1).
 *
 * The writing desk where collected quotes and thoughts become structured, versioned
 * writings. Two internal views inside one editorial sheet:
 *
 *   List   — kind filter chips (전체 + 6 kinds), `+ 새 글 쓰기` emerald CTA,
 *            cloud status pill (`로컬 저장` / `클라우드 동기화됨`), creation cards
 *            (kind badge, title, excerpt, version v1/v2…, source badge, 편집/삭제).
 *   Editor — kind selector chips, title input, structured source reference cards
 *            (remove / add from collected quotes), distraction-free body editor with
 *            character count, `저장` (creates or bumps version), `버전 기록` panel,
 *            `← 목록으로`.
 *
 * Opened from the top-nav STUDIO button (list view) or from a MY STUDY quote card
 * (`글로 발전시키기 →`, editor pre-filled with kind `margin_note` + quote source).
 */
import {
  CREATION_KINDS,
  CREATION_TITLE_MAX,
  kindMeta,
  sourceFromQuote,
  type Creation,
  type CreationKind,
  type CreationSource
} from '../creator/types';
import * as store from '../creator/creationStore';
import {
  deleteCreationFromCloud,
  getCloudStatus,
  subscribeCloudStatus,
  type CloudHealth
} from '../sync/cloudSync';
import { getQuoteById, type ClassicPassage } from '../game/quotes';
import * as journal from '../game/journal';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface CreatorStudioCallbacks {
  /** Called after any local mutation so the app can schedule a cloud push. */
  onMutate?: () => void;
}

type StudioFilter = 'all' | CreationKind;

interface StudioDraft {
  kind: CreationKind;
  title: string;
  body: string;
  sources: CreationSource[];
}

export interface CreatorStudioDebugState {
  open: boolean;
  view: 'list' | 'editor';
  filter: StudioFilter;
  editingId: string | null;
  creationCount: number;
  visibleCount: number;
  pillText: string;
  showVersions: boolean;
  currentVersion: number;
  versionNumbers: number[];
  draft: { kind: CreationKind; title: string; body: string; sourceCount: number } | null;
}

const STARTER_PROMPT = '이 문장을 읽고 떠오른 생각을 자유롭게 적어 보세요.\n\n';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function excerptOf(text: string, max = 150): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

function isStudioFilter(value: string): value is StudioFilter {
  return value === 'all' || CREATION_KINDS.some((k) => k.id === value);
}

export class CreatorStudioDrawer implements ManagedDrawer {
  readonly id = 'studio';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly cb: CreatorStudioCallbacks;
  private openState = false;
  private view: 'list' | 'editor' = 'list';
  private filter: StudioFilter = 'all';
  private editingId: string | null = null;
  private draft: StudioDraft | null = null;
  private showVersions = false;
  private showSourcePicker = false;
  private pendingQuote: ClassicPassage | null = null;
  private toastTimer: number | null = null;
  private saveFlashTimer: number | null = null;

  private listView!: HTMLElement;
  private editorView!: HTMLElement;
  private pillEl!: HTMLElement;
  private filtersEl!: HTMLElement;
  private listEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private kindsEl!: HTMLElement;
  private titleInput!: HTMLInputElement;
  private hintEl!: HTMLElement;
  private sourcesEl!: HTMLElement;
  private pickerEl!: HTMLElement;
  private bodyInput!: HTMLTextAreaElement;
  private countEl!: HTMLElement;
  private versionsEl!: HTMLElement;
  private versionsToggle!: HTMLButtonElement;
  private stateEl!: HTMLElement;
  private saveBtn!: HTMLButtonElement;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: CreatorStudioCallbacks = {}) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.listView = q('[data-studio-list-view]');
    this.editorView = q('[data-studio-editor-view]');
    this.pillEl = q('[data-studio-pill]');
    this.filtersEl = q('[data-studio-filters]');
    this.listEl = q('[data-studio-list]');
    this.toastEl = q('[data-studio-toast]');
    this.kindsEl = q('[data-editor-kinds]');
    this.titleInput = q<HTMLInputElement>('[data-editor-title]');
    this.hintEl = q('[data-editor-hint]');
    this.sourcesEl = q('[data-editor-sources]');
    this.pickerEl = q('[data-source-picker]');
    this.bodyInput = q<HTMLTextAreaElement>('[data-editor-body]');
    this.countEl = q('[data-editor-count]');
    this.versionsEl = q('[data-editor-versions]');
    this.versionsToggle = q<HTMLButtonElement>('[data-studio-versions-toggle]');
    this.stateEl = q('[data-editor-state]');
    this.saveBtn = q<HTMLButtonElement>('[data-studio-save]');

    this.element.addEventListener('click', (e) => this.handleClick(e));
    this.element.addEventListener('input', (e) => this.handleInput(e));

    subscribeCloudStatus((health) => this.applyCloudStatus(health));
    store.subscribeCreations(() => {
      if (this.openState) {
        if (this.view === 'list') this.renderList();
        else this.updateEditorState();
      }
    });
    this.applyCloudStatus(getCloudStatus());
  }

  private template(): string {
    const kindChips = CREATION_KINDS.map(
      (k) =>
        `<button class="skind" type="button" data-editor-kind="${k.id}" aria-pressed="false">` +
        `<span class="skind__ko">${escapeHtml(k.labelKo)}</span><em class="skind__en">${escapeHtml(k.labelEn)}</em></button>`
    ).join('');

    return `
      <aside class="sheet studio" id="creator-studio" aria-hidden="true" aria-label="Creator Studio">
        <div class="sheet__head">
          <span class="sheet__kicker">Creator Studio<span class="sheet__dot"></span>문장에서 글로</span>
          <button class="sheet__close" type="button" data-studio-close aria-label="Close Creator Studio">×</button>
        </div>
        <div class="studio__body">
          <div class="studio__view" data-studio-list-view>
            <div class="studio__hero">
              <div class="studio__plate">PERSONAL WRITING DESK</div>
              <div class="studio__hero-row">
                <h2 class="studio__title">Creator Studio</h2>
                <span class="studio__pill" data-studio-pill data-cloud-state="unknown" role="status" aria-live="polite">로컬 저장</span>
              </div>
              <p class="studio__ko">나의 글 작업실 — 수집한 문장과 생각을 글로</p>
            </div>
            <div class="studio__toolbar">
              <div class="studio__kinds" role="group" aria-label="Filter creations by kind" data-studio-filters></div>
              <button class="studio__new" type="button" data-studio-new>+ 새 글 쓰기</button>
            </div>
            <div class="studio__list" data-studio-list></div>
          </div>

          <div class="studio__view seditor" data-studio-editor-view hidden>
            <div class="seditor__bar">
              <button class="seditor__back" type="button" data-studio-back>← 목록으로</button>
              <div class="seditor__bar-actions">
                <button class="seditor__verbtn" type="button" data-studio-versions-toggle aria-expanded="false">버전 기록</button>
                <button class="seditor__save" type="button" data-studio-save>저장</button>
              </div>
            </div>
            <div class="seditor__state" data-editor-state>새 글 · 아직 저장되지 않음</div>
            <div class="seditor__kinds" role="group" aria-label="Creation kind" data-editor-kinds>${kindChips}</div>
            <input class="seditor__title" type="text" data-editor-title maxlength="${CREATION_TITLE_MAX}" placeholder="제목을 입력하세요" aria-label="제목" autocomplete="off" />
            <div class="seditor__hint" data-editor-hint></div>
            <div class="seditor__sources" data-editor-sources></div>
            <div class="seditor__source-tools">
              <button class="seditor__addsource" type="button" data-source-add>+ 출처 추가</button>
              <div class="seditor__picker" data-source-picker hidden></div>
            </div>
            <textarea class="seditor__body" data-editor-body placeholder="여기에 생각을 적어 보세요…" aria-label="본문" spellcheck="false"></textarea>
            <div class="seditor__foot">
              <span class="seditor__count" data-editor-count>0자</span>
            </div>
            <div class="sversions" data-editor-versions hidden></div>
          </div>
        </div>
        <div class="studio__toast" data-studio-toast role="status" aria-live="polite" hidden></div>
      </aside>
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Drawer lifecycle                                                    */
  /* ------------------------------------------------------------------ */

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
    this.applyCloudStatus(getCloudStatus());
    if (this.pendingQuote) {
      const quote = this.pendingQuote;
      this.pendingQuote = null;
      this.startDraftFromQuote(quote);
    } else {
      this.view = 'list';
      this.editingId = null;
      this.draft = null;
      this.showVersions = false;
      this.showSourcePicker = false;
    }
    this.render();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
    this.showSourcePicker = false;
  }

  /** Called before `drawers.open('studio')` — pre-fills the editor from a MY STUDY quote. */
  openFromQuote(quote: ClassicPassage): void {
    this.pendingQuote = quote;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  private render(): void {
    const inEditor = this.view === 'editor';
    this.listView.hidden = inEditor;
    this.editorView.hidden = !inEditor;
    if (inEditor) this.renderEditor();
    else this.renderList();
  }

  private applyCloudStatus(health: CloudHealth): void {
    const cloud = health.ok && health.db === 'd1';
    this.pillEl.textContent = cloud ? '클라우드 동기화됨' : '로컬 저장';
    this.pillEl.dataset.cloudState = cloud ? 'cloud' : 'local';
    this.pillEl.classList.toggle('is-cloud', cloud);
    this.pillEl.title = cloud
      ? '모든 글이 Cloudflare D1에 자동 동기화됩니다.'
      : '이 기기의 localStorage에 저장됩니다. (클라우드 미연결 / 오프라인)';
    if (this.openState && this.view === 'editor') this.updateEditorState();
  }

  private renderList(): void {
    const creations = store.loadCreations();
    this.renderFilters(creations);
    const visible = creations.filter((c) => this.filter === 'all' || c.kind === this.filter);
    if (visible.length === 0) {
      const any = creations.length > 0;
      this.listEl.innerHTML = `
        <div class="studio__empty">
          <p class="studio__empty-en">${any ? 'Nothing on this desk yet.' : 'The desk is clear.'}</p>
          <p class="studio__empty-ko">${
            any
              ? '이 종류의 글이 아직 없습니다. 다른 종류를 골라 보거나 <em>+ 새 글 쓰기</em>로 새로 시작해 보세요.'
              : 'MY STUDY에서 마음에 드는 문장을 찾아 <em>글로 발전시키기 →</em>를 누르거나, <em>+ 새 글 쓰기</em>로 첫 글을 시작해 보세요.'
          }</p>
        </div>
      `;
      return;
    }
    this.listEl.innerHTML = visible.map((c) => this.creationCardHtml(c)).join('');
  }

  private renderFilters(creations: Creation[]): void {
    const items: Array<{ id: StudioFilter; label: string; count: number }> = [
      { id: 'all', label: '전체', count: creations.length },
      ...CREATION_KINDS.map((k) => ({
        id: k.id as StudioFilter,
        label: k.labelKo,
        count: creations.filter((c) => c.kind === k.id).length
      }))
    ];
    this.filtersEl.innerHTML = items
      .map((it) => {
        const active = it.id === this.filter;
        return `
          <button class="schip${active ? ' is-active' : ''}" type="button" data-kind-filter="${it.id}" aria-pressed="${active}">
            <span>${escapeHtml(it.label)}</span><em>${it.count}</em>
          </button>
        `;
      })
      .join('');
  }

  private creationCardHtml(c: Creation): string {
    const meta = kindMeta(c.kind);
    const sourceCount = c.sources.length;
    return `
      <article class="scard" data-creation-id="${escapeHtml(c.id)}" data-kind="${c.kind}">
        <div class="scard__top">
          <span class="scard__kind">${escapeHtml(meta.labelKo)} <em>${escapeHtml(meta.labelEn)}</em></span>
          <span class="scard__meta">
            <span class="scard__version" data-card-version>v${c.currentVersion}</span>
            ${sourceCount > 0 ? `<span class="scard__source-badge" data-card-sources>출처 ${sourceCount}</span>` : ''}
            <span class="scard__date">${escapeHtml(fmtDate(c.updatedAt))}</span>
          </span>
        </div>
        <h4 class="scard__title">${escapeHtml(c.title)}</h4>
        <p class="scard__excerpt">${escapeHtml(excerptOf(c.body) || '아직 본문이 없습니다.')}</p>
        <div class="scard__foot">
          <span class="scard__status">${c.status === 'saved' ? '저장됨' : '임시 글'}</span>
          <div class="scard__actions">
            <button type="button" data-studio-edit="${escapeHtml(c.id)}">편집</button>
            <button type="button" data-studio-delete="${escapeHtml(c.id)}">삭제</button>
          </div>
        </div>
      </article>
    `;
  }

  private renderEditor(): void {
    const draft = this.draft;
    if (!draft) return;

    const meta = kindMeta(draft.kind);
    this.kindsEl.querySelectorAll<HTMLButtonElement>('[data-editor-kind]').forEach((btn) => {
      const active = btn.dataset.editorKind === draft.kind;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    this.titleInput.value = draft.title;
    this.bodyInput.value = draft.body;
    this.hintEl.textContent = meta.hint;
    this.countEl.textContent = `${draft.body.length}자`;
    this.renderSources();
    this.renderVersions();
    this.updateEditorState();
  }

  private renderSources(): void {
    const draft = this.draft;
    if (!draft) return;
    if (draft.sources.length === 0) {
      this.sourcesEl.innerHTML = '';
    } else {
      this.sourcesEl.innerHTML = draft.sources
        .map((s) => {
          const book = s.bookTitle || s.authorName || '출처';
          const author = s.bookTitle && s.authorName ? s.authorName : '';
          return `
            <div class="ssource" data-source-id="${escapeHtml(s.id)}" data-source-quote="${escapeHtml(s.quoteId ?? '')}">
              <div class="ssource__top">
                <span class="ssource__kicker">SOURCE · 문장 출처</span>
                <button class="ssource__remove" type="button" data-source-remove="${escapeHtml(s.id)}" aria-label="출처 제거">×</button>
              </div>
              <div class="ssource__book">${escapeHtml(book)}</div>
              ${author ? `<div class="ssource__author">${escapeHtml(author)}</div>` : ''}
              ${s.excerpt ? `<blockquote class="ssource__excerpt">“${escapeHtml(s.excerpt)}”</blockquote>` : ''}
            </div>
          `;
        })
        .join('');
    }
    this.renderSourcePicker();
  }

  private collectedQuotes(): ClassicPassage[] {
    const data = journal.loadJournal();
    const out: ClassicPassage[] = [];
    for (const id of Object.keys(data.quotes)) {
      const q = getQuoteById(id);
      if (q) out.push(q);
    }
    return out;
  }

  private renderSourcePicker(): void {
    const draft = this.draft;
    if (!draft) return;
    this.pickerEl.hidden = !this.showSourcePicker;
    if (!this.showSourcePicker) {
      this.pickerEl.innerHTML = '';
      return;
    }
    const attached = new Set(draft.sources.map((s) => s.quoteId ?? s.bookId ?? '').filter(Boolean));
    const quotes = this.collectedQuotes();
    if (quotes.length === 0) {
      this.pickerEl.innerHTML = '<p class="seditor__picker-empty">MY STUDY에 수집한 문장이 없습니다. 먼저 책에서 문장을 수집해 보세요.</p>';
      return;
    }
    this.pickerEl.innerHTML = quotes
      .map((q) => {
        const on = attached.has(q.id);
        return `
          <button class="spick" type="button" data-source-pick="${escapeHtml(q.id)}" ${on ? 'disabled' : ''}>
            <span class="spick__book">${escapeHtml(q.workKo)} · ${escapeHtml(q.authorKo)}</span>
            <span class="spick__text">${escapeHtml(excerptOf(q.ko, 60))}</span>
            <span class="spick__state">${on ? '추가됨' : '추가 +'}</span>
          </button>
        `;
      })
      .join('');
  }

  private renderVersions(): void {
    this.versionsEl.hidden = !this.showVersions;
    this.versionsToggle.classList.toggle('is-active', this.showVersions);
    this.versionsToggle.setAttribute('aria-expanded', String(this.showVersions));
    if (!this.showVersions) {
      this.versionsEl.innerHTML = '';
      return;
    }
    const creation = this.editingId ? store.getCreation(this.editingId) : null;
    if (!creation) {
      this.versionsEl.innerHTML = `
        <div class="sversions__head"><span class="sversions__kicker">VERSION HISTORY · 버전 기록</span><span class="sversions__count">0</span></div>
        <p class="sversions__empty">아직 버전 기록이 없습니다. <em>저장</em>을 누르면 첫 버전(v1)이 남습니다.</p>
      `;
      return;
    }
    const versions = [...creation.versions].sort((a, b) => b.versionNumber - a.versionNumber);
    const items = versions
      .map((v) => {
        const isCurrent = v.versionNumber === creation.currentVersion;
        return `
          <li class="sversion" data-version-number="${v.versionNumber}">
            <div class="sversion__meta">
              <span class="sversion__num">v${v.versionNumber}</span>
              <span class="sversion__date">${escapeHtml(fmtDate(v.createdAt))}</span>
              ${isCurrent ? '<span class="sversion__current">현재</span>' : ''}
            </div>
            <div class="sversion__title">${escapeHtml(v.title)}</div>
            <p class="sversion__body">${escapeHtml(excerptOf(v.body, 220) || '(빈 본문)')}</p>
          </li>
        `;
      })
      .join('');
    this.versionsEl.innerHTML = `
      <div class="sversions__head"><span class="sversions__kicker">VERSION HISTORY · 버전 기록</span><span class="sversions__count">${versions.length}</span></div>
      <ol class="sversions__list">${items}</ol>
    `;
  }

  private updateEditorState(): void {
    const draft = this.draft;
    if (!draft) return;
    const cloud = getCloudStatus();
    const cloudLabel = cloud.ok && cloud.db === 'd1' ? ' · 클라우드 동기화됨' : ' · 로컬 저장';
    const creation = this.editingId ? store.getCreation(this.editingId) : null;
    if (!creation) {
      this.stateEl.textContent = `새 글 · 아직 저장되지 않음${cloudLabel}`;
      this.saveBtn.textContent = '저장';
      this.saveBtn.disabled = false;
      return;
    }
    const dirty =
      creation.title !== draft.title.trim() ||
      creation.body !== draft.body.replace(/\r\n?/g, '\n').trim() ||
      creation.kind !== draft.kind ||
      creation.sources.length !== draft.sources.length ||
      creation.sources.some((s, i) => draft.sources[i]?.id !== s.id);
    this.stateEl.textContent = dirty
      ? `수정됨 · 저장하면 v${creation.currentVersion + 1}로 남습니다`
      : `저장됨 · v${creation.currentVersion}${cloudLabel}`;
  }

  /* ------------------------------------------------------------------ */
  /* Editor actions                                                      */
  /* ------------------------------------------------------------------ */

  private syncDraftFrom(creation: Creation): void {
    this.draft = {
      kind: creation.kind,
      title: creation.title,
      body: creation.body,
      sources: creation.sources.map((s) => ({ ...s }))
    };
  }

  private startDraftFromQuote(quote: ClassicPassage): void {
    this.editingId = null;
    this.filter = 'all';
    this.showVersions = false;
    this.showSourcePicker = false;
    const title = `${quote.workKo} · ${quote.authorKo}`.slice(0, CREATION_TITLE_MAX);
    this.draft = {
      kind: 'margin_note',
      title,
      body: STARTER_PROMPT,
      sources: [sourceFromQuote(quote)]
    };
    this.view = 'editor';
  }

  private startNewDraft(): void {
    this.editingId = null;
    this.showVersions = false;
    this.showSourcePicker = false;
    this.draft = { kind: 'quote', title: '', body: '', sources: [] };
    this.view = 'editor';
    this.render();
    this.titleInput.focus();
  }

  private startEditDraft(id: string): void {
    const creation = store.getCreation(id);
    if (!creation) return;
    this.editingId = creation.id;
    this.showVersions = false;
    this.showSourcePicker = false;
    this.syncDraftFrom(creation);
    this.view = 'editor';
    this.render();
  }

  private backToList(): void {
    this.view = 'list';
    this.editingId = null;
    this.draft = null;
    this.showVersions = false;
    this.showSourcePicker = false;
    this.render();
  }

  private handleSave(): void {
    const draft = this.draft;
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) {
      this.hintEl.textContent = '제목을 먼저 입력해 주세요.';
      this.hintEl.classList.add('is-error');
      this.titleInput.focus();
      return;
    }
    this.hintEl.classList.remove('is-error');
    let saved: Creation | null = null;
    if (this.editingId) {
      saved = store.updateCreation(this.editingId, {
        kind: draft.kind,
        title,
        body: draft.body,
        status: 'saved',
        sources: draft.sources
      });
    } else {
      saved = store.createCreation({
        kind: draft.kind,
        title,
        body: draft.body,
        status: 'saved',
        sources: draft.sources
      });
      this.editingId = saved.id;
    }
    if (!saved) return;
    this.syncDraftFrom(saved);
    this.renderEditor();
    this.flashSave();
    this.showToast(`저장됨 · v${saved.currentVersion}`);
    this.cb.onMutate?.();
  }

  private flashSave(): void {
    this.saveBtn.classList.add('is-saved');
    this.saveBtn.textContent = '저장됨 ✓';
    if (this.saveFlashTimer !== null) window.clearTimeout(this.saveFlashTimer);
    this.saveFlashTimer = window.setTimeout(() => {
      this.saveBtn.classList.remove('is-saved');
      this.saveBtn.textContent = '저장';
      this.saveFlashTimer = null;
    }, 1400);
  }

  private handleDelete(id: string): void {
    const target = store.getCreation(id);
    if (!target) return;
    store.deleteCreation(id);
    if (this.editingId === id) {
      this.editingId = null;
      this.draft = null;
      this.view = 'list';
    }
    if (target.cloudVersion > 0 || target.cloudSyncedAt) {
      /* silent when offline / unconfigured — the local copy is already gone */
      void deleteCreationFromCloud(id);
    }
    this.render();
    this.showToast(`삭제됨 · ${kindMeta(target.kind).labelKo}`);
    this.cb.onMutate?.();
  }

  private showToast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.hidden = false;
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true;
      this.toastTimer = null;
    }, 2200);
  }

  /* ------------------------------------------------------------------ */
  /* Events                                                              */
  /* ------------------------------------------------------------------ */

  private handleInput(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target || !this.draft) return;
    if (target === this.titleInput) {
      this.draft.title = this.titleInput.value;
      this.hintEl.classList.remove('is-error');
      this.hintEl.textContent = kindMeta(this.draft.kind).hint;
    } else if (target === this.bodyInput) {
      this.draft.body = this.bodyInput.value;
      this.countEl.textContent = `${this.draft.body.length}자`;
    } else {
      return;
    }
    this.updateEditorState();
  }

  private handleClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const closest = <T extends HTMLElement>(sel: string): T | null => target.closest<T>(sel);

    if (closest('[data-studio-close]')) {
      this.drawers.close();
      return;
    }

    const filterBtn = closest<HTMLButtonElement>('[data-kind-filter]');
    if (filterBtn) {
      const next = filterBtn.dataset.kindFilter ?? 'all';
      this.filter = isStudioFilter(next) ? next : 'all';
      this.renderList();
      return;
    }

    if (closest('[data-studio-new]')) {
      this.startNewDraft();
      return;
    }

    const editBtn = closest<HTMLButtonElement>('[data-studio-edit]');
    if (editBtn?.dataset.studioEdit) {
      this.startEditDraft(editBtn.dataset.studioEdit);
      return;
    }

    const deleteBtn = closest<HTMLButtonElement>('[data-studio-delete]');
    if (deleteBtn?.dataset.studioDelete) {
      this.handleDelete(deleteBtn.dataset.studioDelete);
      return;
    }

    if (closest('[data-studio-back]')) {
      this.backToList();
      return;
    }

    if (closest('[data-studio-save]')) {
      this.handleSave();
      return;
    }

    if (closest('[data-studio-versions-toggle]')) {
      this.showVersions = !this.showVersions;
      this.renderVersions();
      return;
    }

    const kindBtn = closest<HTMLButtonElement>('[data-editor-kind]');
    if (kindBtn?.dataset.editorKind && this.draft) {
      const next = kindBtn.dataset.editorKind;
      const meta = CREATION_KINDS.find((k) => k.id === next);
      if (meta) {
        this.draft.kind = meta.id;
        this.renderEditor();
      }
      return;
    }

    const removeBtn = closest<HTMLButtonElement>('[data-source-remove]');
    if (removeBtn?.dataset.sourceRemove && this.draft) {
      const sid = removeBtn.dataset.sourceRemove;
      this.draft.sources = this.draft.sources.filter((s) => s.id !== sid);
      this.renderEditor();
      return;
    }

    if (closest('[data-source-add]')) {
      this.showSourcePicker = !this.showSourcePicker;
      this.renderSourcePicker();
      return;
    }

    const pickBtn = closest<HTMLButtonElement>('[data-source-pick]');
    if (pickBtn?.dataset.sourcePick && this.draft) {
      const quote = getQuoteById(pickBtn.dataset.sourcePick);
      if (quote) {
        const already = this.draft.sources.some((s) => s.quoteId === quote.id || s.bookId === quote.id);
        if (!already) {
          this.draft.sources = [...this.draft.sources, sourceFromQuote(quote)];
        }
      }
      this.showSourcePicker = false;
      this.renderEditor();
    }
  }

  getDebugState(): CreatorStudioDebugState {
    const creations = store.loadCreations();
    const visible = creations.filter((c) => this.filter === 'all' || c.kind === this.filter);
    const creation = this.editingId ? store.getCreation(this.editingId) : null;
    return {
      open: this.openState,
      view: this.view,
      filter: this.filter,
      editingId: this.editingId,
      creationCount: creations.length,
      visibleCount: visible.length,
      pillText: this.pillEl.textContent ?? '',
      showVersions: this.showVersions,
      currentVersion: creation?.currentVersion ?? 0,
      versionNumbers: creation ? [...creation.versions].sort((a, b) => b.versionNumber - a.versionNumber).map((v) => v.versionNumber) : [],
      draft: this.draft
        ? { kind: this.draft.kind, title: this.draft.title, body: this.draft.body, sourceCount: this.draft.sources.length }
        : null
    };
  }
}
