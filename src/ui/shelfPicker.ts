/**
 * Reading Atlas — Shelf Collection · Book Picker overlay (Discovery Loop v3).
 *
 * Opened by interacting with any bookshelf ([E] / TAP) in the Peabody atrium or
 * in a personal library / room. Editorial Travertine / Emerald / Brass sheet
 * with four thematic collection tabs, a 추천 / 읽은 책 filter, a title·author
 * search, and cards that open straight into the Classic Book Reader.
 */
import {
  COLLECTIONS,
  QUOTES,
  countByCollection,
  formatQuoteYear,
  getCollection,
  getQuoteIndex,
  isCollectionId,
  queryShelf,
  type ClassicPassage,
  type CollectionFilter,
  type CollectionId,
  type ShelfStatusFilter
} from '../game/quotes';
import * as journal from '../game/journal';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface ShelfPickerCallbacks {
  /** Open the Classic Reader at the book's global catalog index. */
  onOpenBook: (index: number) => void;
}

export interface ShelfPickerSnapshot {
  open: boolean;
  collection: CollectionFilter;
  status: ShelfStatusFilter;
  query: string;
  visibleIds: string[];
  visibleCount: number;
  total: number;
  readCount: number;
  collectedCount: number;
}

export interface ShelfOpenOptions {
  collection?: CollectionFilter;
  status?: ShelfStatusFilter;
  query?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export class ShelfPicker implements ManagedDrawer {
  readonly id = 'shelf';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly cb: ShelfPickerCallbacks;
  private openState = false;

  private collection: CollectionFilter = 'all';
  private status: ShelfStatusFilter = 'recommend';
  private query = '';

  private readonly el: {
    tabs: HTMLElement;
    status: HTMLElement;
    search: HTMLInputElement;
    blurb: HTMLElement;
    count: HTMLElement;
    grid: HTMLElement;
  };

  private unsubJournal: (() => void) | null = null;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: ShelfPickerCallbacks) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.el = {
      tabs: q('[data-tabs]'),
      status: q('[data-status]'),
      search: q<HTMLInputElement>('[data-search]'),
      blurb: q('[data-blurb]'),
      count: q('[data-count]'),
      grid: q('[data-grid]')
    };

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());

    this.el.tabs.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-collection]');
      if (!btn) return;
      const next = btn.dataset.collection as CollectionFilter;
      this.collection = next === 'all' || isCollectionId(next) ? next : 'all';
      this.renderAll();
    });

    this.el.status.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-status-filter]');
      if (!btn) return;
      const next = btn.dataset.statusFilter as ShelfStatusFilter;
      this.status = next === 'read' ? 'read' : 'recommend';
      this.renderAll();
    });

    this.el.search.addEventListener('input', () => {
      this.query = this.el.search.value;
      this.renderGrid();
    });

    this.el.grid.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const cta = target.closest<HTMLButtonElement>('[data-empty-cta]');
      if (cta) {
        this.status = 'recommend';
        this.query = '';
        this.el.search.value = '';
        this.renderAll();
        return;
      }
      const card = target.closest<HTMLButtonElement>('[data-book]');
      if (!card) return;
      const id = card.dataset.book;
      if (!id) return;
      const index = getQuoteIndex(id);
      if (index >= 0) this.cb.onOpenBook(index);
    });

    this.unsubJournal = journal.subscribeJournal((data) => {
      if (this.openState && data) this.renderGrid();
    });
  }

  private template(): string {
    return `
      <aside class="sheet shelf" id="shelf-picker" aria-hidden="true" aria-label="Shelf collection and book picker">
        <div class="sheet__head">
          <span class="sheet__kicker">Shelf Collection<span class="sheet__dot"></span>고전 서가 · ${QUOTES.length} Books</span>
          <button class="sheet__close" type="button" data-close aria-label="Close shelf picker">×</button>
        </div>
        <div class="shelf__body">
          <header class="shelf__hero">
            <div class="shelf__plate">CURATED PUBLIC DOMAIN · 4 COLLECTIONS</div>
            <h2 class="shelf__title">The Classics Shelf</h2>
            <p class="shelf__ko">서가에서 고르는 오늘의 한 권 — 컬렉션을 따라가며 바로 펼쳐 읽습니다.</p>
          </header>

          <div class="shelf__tabs" role="tablist" aria-label="Collections" data-tabs></div>

          <div class="shelf__tools">
            <div class="shelf__status" role="group" aria-label="Shelf filter" data-status>
              <button type="button" data-status-filter="recommend">추천</button>
              <button type="button" data-status-filter="read">읽은 책</button>
            </div>
            <label class="shelf__search">
              <span class="shelf__search-icon" aria-hidden="true"></span>
              <input type="search" data-search placeholder="제목 · 저자 검색 (Search title or author)" autocomplete="off" spellcheck="false" aria-label="Search books by title or author" />
            </label>
          </div>

          <div class="shelf__meta-line">
            <p class="shelf__blurb" data-blurb></p>
            <span class="shelf__count" data-count></span>
          </div>

          <div class="shelf__grid" data-grid role="list"></div>
        </div>
      </aside>
    `;
  }

  /* ---------------- drawer lifecycle ---------------- */

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.el.search.value = this.query;
    this.renderAll();
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
  }

  /** Apply a preset view (e.g. the collection of the book currently open) and open. */
  openWith(opts: ShelfOpenOptions = {}): void {
    if (opts.collection !== undefined) {
      this.collection = opts.collection === 'all' || isCollectionId(opts.collection) ? opts.collection : 'all';
    }
    if (opts.status !== undefined) this.status = opts.status === 'read' ? 'read' : 'recommend';
    if (opts.query !== undefined) this.query = opts.query;
    this.el.search.value = this.query;
    if (this.openState) this.renderAll();
    else this.drawers.open('shelf');
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
  }

  /* ---------------- rendering ---------------- */

  private renderAll(): void {
    this.renderTabs();
    this.renderStatus();
    this.renderMeta();
    this.renderGrid();
  }

  private renderTabs(): void {
    const counts = countByCollection();
    const cols: Array<{ id: CollectionFilter; label: string; count: number; shelf: string }> = [
      { id: 'all', label: '전체 서가', count: QUOTES.length, shelf: 'All Shelves' },
      ...COLLECTIONS.map((c) => ({ id: c.id as CollectionFilter, label: c.tabKo, count: counts[c.id], shelf: c.shelfLabel }))
    ];
    this.el.tabs.innerHTML = cols
      .map((c) => {
        const active = c.id === this.collection;
        return `
          <button class="shelf-tab${active ? ' is-active' : ''}" type="button" role="tab" aria-selected="${active}" data-collection="${c.id}">
            <span class="shelf-tab__ko">${escapeHtml(c.label)}</span>
            <span class="shelf-tab__meta">${escapeHtml(c.shelf)} · ${c.count}</span>
          </button>
        `;
      })
      .join('');
  }

  private renderStatus(): void {
    const readIds = journal.getReadBookIds();
    const shelf = this.collection === 'all' ? QUOTES : QUOTES.filter((q) => q.collection === this.collection);
    const readCount = shelf.filter((q) => readIds.includes(q.id)).length;
    const recommendCount = shelf.length - readCount;
    const buttons = this.el.status.querySelectorAll<HTMLButtonElement>('[data-status-filter]');
    buttons.forEach((btn) => {
      const key = btn.dataset.statusFilter;
      const active = key === this.status;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
      const n = key === 'read' ? readCount : recommendCount;
      btn.dataset.count = String(n);
    });
  }

  private renderMeta(): void {
    if (this.collection === 'all') {
      this.el.blurb.textContent = '네 개의 컬렉션 — 스토아의 명상, 동양의 고전, 세계 문학의 첫 문장, 철학과 수상.';
    } else {
      const c = getCollection(this.collection as CollectionId);
      this.el.blurb.textContent = `${c.labelKo} — ${c.blurbKo}`;
    }
    const rows = this.currentRows();
    const label = this.status === 'read' ? '읽은 책' : '추천';
    this.el.count.textContent = `${label} · ${rows.length}권`;
  }

  private currentRows(): ClassicPassage[] {
    const readIds = journal.getReadBookIds();
    const collectedIds = Object.keys(journal.loadJournal().quotes);
    return queryShelf({
      collection: this.collection,
      status: this.status,
      query: this.query,
      readIds,
      collectedIds
    });
  }

  private renderGrid(): void {
    const rows = this.currentRows();
    this.renderMeta();
    this.renderStatus();

    if (rows.length === 0) {
      const isReadFilter = this.status === 'read';
      const hasQuery = this.query.trim().length > 0;
      this.el.grid.innerHTML = `
        <div class="shelf__empty">
          <p class="shelf__empty-title">${hasQuery ? '검색 결과가 없습니다.' : isReadFilter ? '아직 읽은 책이 없습니다.' : '이 서가의 책을 모두 펼쳐 보았습니다.'}</p>
          <p class="shelf__empty-ko">${
            hasQuery
              ? '다른 제목이나 저자 이름으로 검색해 보세요.'
              : isReadFilter
                ? '추천 서가에서 한 권을 골라 펼치면 여기에 기록됩니다.'
                : '전체 서가에서 다른 컬렉션의 책을 골라 보세요.'
          }</p>
          <button class="btn-solid" type="button" data-empty-cta>${hasQuery ? '검색 지우고 추천 보기' : '추천 서가 보기'}</button>
        </div>
      `;
      return;
    }

    const readSet = new Set(journal.getReadBookIds());
    const collectedSet = new Set(Object.keys(journal.loadJournal().quotes));
    this.el.grid.innerHTML = rows
      .map((q, i) => {
        const c = getCollection(q.collection);
        const read = readSet.has(q.id);
        const collected = collectedSet.has(q.id);
        const badges = [
          `<span class="scard__badge scard__badge--shelf">${escapeHtml(c.tabKo)}</span>`,
          collected ? '<span class="scard__badge scard__badge--collected">문장 수집됨</span>' : '',
          read ? '<span class="scard__badge scard__badge--read">읽음</span>' : ''
        ]
          .filter(Boolean)
          .join('');
        return `
          <button class="scard${read ? ' is-read' : ''}" type="button" role="listitem" data-book="${escapeHtml(q.id)}" aria-label="${escapeHtml(q.work)} — ${escapeHtml(q.authorKo)}, 펼쳐 읽기">
            <span class="scard__top">
              <span class="scard__badges">${badges}</span>
              <span class="scard__num">${String(i + 1).padStart(2, '0')}</span>
            </span>
            <span class="scard__title">${escapeHtml(q.work)}</span>
            <span class="scard__title-ko">${escapeHtml(q.workKo)}</span>
            <span class="scard__author">${escapeHtml(q.author)}<em>${escapeHtml(q.authorKo)}</em></span>
            <span class="scard__excerpt">“${escapeHtml(truncate(q.ko, 64))}”</span>
            <span class="scard__foot">
              <span class="scard__year">${escapeHtml(formatQuoteYear(q.year))}</span>
              <span class="scard__shelf">${escapeHtml(q.shelfLabel)}</span>
              <span class="scard__cta">펼쳐 읽기 →</span>
            </span>
          </button>
        `;
      })
      .join('');
  }

  /* ---------------- debug ---------------- */

  getDebugState(): ShelfPickerSnapshot {
    const rows = this.currentRows();
    return {
      open: this.openState,
      collection: this.collection,
      status: this.status,
      query: this.query,
      visibleIds: rows.map((q) => q.id),
      visibleCount: rows.length,
      total: QUOTES.length,
      readCount: journal.getReadBookIds().length,
      collectedCount: Object.keys(journal.loadJournal().quotes).length
    };
  }

  dispose(): void {
    this.unsubJournal?.();
    this.unsubJournal = null;
  }
}
