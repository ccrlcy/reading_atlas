/**
 * Reading Atlas — My Study drawer (Milestone 3 → Discovery Loop v3).
 *
 * Shows the reading progress summary (수집한 문장 N · 열어 본 책 M / TOTAL),
 * recommended unread picks, collection filter pills, collected quotes (문장 도감)
 * with their one-line margin notes (여백 노트), total quiet contemplation minutes
 * and a one-click Markdown export (enriched with collection labels).
 */
import {
  COLLECTIONS,
  QUOTES,
  formatQuoteYear,
  getCollection,
  getQuoteIndex,
  getRecommendedQuotes,
  isCollectionId,
  type ClassicPassage,
  type CollectionFilter,
  type CollectionId
} from '../game/quotes';
import * as journal from '../game/journal';
import { DISCOVERY_ITEMS, EXPLORATION_STAMPS } from '../exploration/catalog';
import { getExplorationSummary, loadExploration, subscribeExploration } from '../exploration/explorationStore';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface JournalDrawerCallbacks {
  onOpenPassage: (index: number) => void;
  /** `글로 발전시키기 →` — opens CREATOR STUDIO editor with the quote attached. */
  onDevelopQuote: (quoteId: string) => void;
}

export interface JournalDrawerDebugState {
  open: boolean;
  filter: CollectionFilter;
  visibleQuotes: number;
  totalQuotes: number;
  readCount: number;
  progressText: string;
  recommendations: Array<{ id: string; title: string; collection: string }>;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class JournalDrawer implements ManagedDrawer {
  readonly id = 'study';
  readonly element: HTMLElement;
  private readonly drawers: DrawerManager;
  private readonly cb: JournalDrawerCallbacks;
  private openState = false;
  private exportTimer: number | null = null;
  private filter: CollectionFilter = 'all';

  private statQuotes: HTMLElement;
  private statNotes: HTMLElement;
  private statMinutes: HTMLElement;
  private statVisited: HTMLElement;
  private quoteCount: HTMLElement;
  private progressText: HTMLElement;
  private progressFill: HTMLElement;
  private progressBar: HTMLElement;
  private recsCount: HTMLElement;
  private recs: HTMLElement;
  private pills: HTMLElement;
  private list: HTMLElement;
  private exportBtn: HTMLButtonElement;

  constructor(root: HTMLElement, drawers: DrawerManager, callbacks: JournalDrawerCallbacks) {
    this.drawers = drawers;
    this.cb = callbacks;

    const wrap = document.createElement('div');
    wrap.innerHTML = this.template();
    this.element = wrap.firstElementChild as HTMLElement;
    root.appendChild(this.element);

    const q = <T extends HTMLElement>(sel: string): T => this.element.querySelector<T>(sel)!;
    this.statQuotes = q('[data-stat-quotes]');
    this.statNotes = q('[data-stat-notes]');
    this.statMinutes = q('[data-stat-minutes]');
    this.statVisited = q('[data-stat-visited]');
    this.quoteCount = q('[data-quote-count]');
    this.progressText = q('[data-progress-text]');
    this.progressFill = q('[data-progress-fill]');
    this.progressBar = q('[data-progress-bar]');
    this.recsCount = q('[data-recs-count]');
    this.recs = q('[data-recs]');
    this.pills = q('[data-pills]');
    this.list = q('[data-list]');
    this.exportBtn = q<HTMLButtonElement>('[data-export]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    this.exportBtn.addEventListener('click', () => this.handleExport());
    this.list.addEventListener('click', (e) => this.handleListClick(e));
    this.recs.addEventListener('click', (e) => this.handleRecsClick(e));
    this.pills.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-pill]');
      if (!btn) return;
      const next = btn.dataset.pill as CollectionFilter;
      this.filter = next === 'all' || isCollectionId(next) ? next : 'all';
      this.renderList();
      this.renderRecs();
      this.renderPills();
    });

    journal.subscribeJournal(() => {
      if (this.openState) this.render();
    });
    subscribeExploration(() => {
      if (this.openState) this.renderExploration();
    });
  }

  private template(): string {
    return `
      <aside class="sheet journal" id="journal-drawer" aria-hidden="true" aria-label="My Study">
        <div class="sheet__head">
          <span class="sheet__kicker">My Study<span class="sheet__dot"></span>문장 도감 · 여백 노트 · 탐험 기록</span>
          <button class="sheet__close" type="button" data-close aria-label="Close My Study">×</button>
        </div>
        <div class="journal__body" data-journal-body>
          <div class="journal__hero">
            <div class="journal__plate">PERSONAL READING RECORD</div>
            <h2 class="journal__title">My Study</h2>
            <p class="journal__ko">나의 서재 — 모은 문장, 발견물, 탐험 일지</p>
          </div>
          <div class="journal__stats">
            <div class="jstat"><span class="jstat__num" data-stat-quotes>0</span><span class="jstat__label">Quotes <em>/ ${QUOTES.length}</em></span></div>
            <div class="jstat"><span class="jstat__num" data-stat-notes>0</span><span class="jstat__label">Margin Notes</span></div>
            <div class="jstat"><span class="jstat__num" data-stat-minutes>0</span><span class="jstat__label">Quiet Min</span></div>
            <div class="jstat"><span class="jstat__num" data-stat-visited>0</span><span class="jstat__label">Sites Visited</span></div>
          </div>
          <div class="journal__progress">
            <div class="journal__progress-head">
              <span class="journal__progress-kicker">READING PROGRESS</span>
              <span class="journal__progress-text" data-progress-text>수집한 문장 0 · 열어 본 책 0 / ${QUOTES.length}</span>
            </div>
            <div class="journal__progress-bar" role="progressbar" aria-label="Books opened" aria-valuemin="0" aria-valuemax="${QUOTES.length}" aria-valuenow="0" data-progress-bar>
              <span class="journal__progress-fill" data-progress-fill></span>
            </div>
          </div>
          <section class="journal__section journal__recs-section">
            <div class="journal__section-head">
              <h3>추천 미열람 도서 <span>Recommended Next</span></h3>
              <span class="journal__count" data-recs-count>0</span>
            </div>
            <div class="journal__recs" data-recs></div>
          </section>
          <section class="journal__section">
            <div class="journal__section-head">
              <h3>문장 도감 <span>Collected Quotes</span></h3>
              <span class="journal__count" data-quote-count>0 / ${QUOTES.length}</span>
            </div>
            <div class="journal__pills" role="group" aria-label="Filter collected quotes by collection" data-pills></div>
            <div class="journal__list" data-list></div>
          </section>
          <section class="journal__section exp-study" data-exp-section>
            <div class="journal__section-head">
              <h3>탐험 기록 &amp; 발견물 <span>Exploration Journal</span></h3>
              <span class="journal__count" data-exp-count>0 / ${DISCOVERY_ITEMS.length}</span>
            </div>
            <div class="exp-study__stats" data-exp-stats></div>
            <div class="exp-study__subhead">기념 도장 <span>Stamps</span></div>
            <div class="exp-study__stamps" data-exp-stamps></div>
            <div class="exp-study__subhead">DISCOVERIES <span>발견 컬렉션</span></div>
            <div class="exp-study__grid" data-exp-discoveries></div>
            <div class="exp-study__subhead">최근 탐험 기록 <span>Recent Log</span></div>
            <ol class="exp-study__log" data-exp-log></ol>
          </section>
          <div class="journal__export">
            <div>
              <span class="journal__export-kicker">Markdown Export</span>
              <p class="journal__export-text">모은 문장과 여백 노트, 사색 기록을 컬렉션·서가 라벨과 함께 하나의 .md 파일로 내려받습니다.</p>
            </div>
            <button class="btn-solid" type="button" data-export>Export Markdown</button>
          </div>
        </div>
      </aside>
    `;
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(): void {
    this.openState = true;
    this.render();
    this.element.classList.add('is-open');
    this.element.setAttribute('aria-hidden', 'false');
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.element.classList.remove('is-open');
    this.element.setAttribute('aria-hidden', 'true');
  }

  /** Focus a shelf collection when arriving from the reader ("MY STUDY에서 보기"). */
  focusCollection(collection: CollectionFilter): void {
    this.filter = collection === 'all' || isCollectionId(collection) ? collection : 'all';
    if (this.openState) this.render();
  }

  private render(): void {
    const data = journal.loadJournal();
    const summary = journal.getSummary(data);
    this.statQuotes.textContent = String(summary.quotesCollected);
    this.statNotes.textContent = String(summary.notesWritten);
    this.statMinutes.textContent = String(summary.contemplationMinutes);
    this.statVisited.textContent = String(summary.atlasVisited);
    this.quoteCount.textContent = `${summary.quotesCollected} / ${QUOTES.length}`;

    const progressLabel = `수집한 문장 ${summary.quotesCollected} · 열어 본 책 ${summary.booksOpened} / ${summary.booksTotal}`;
    this.progressText.textContent = progressLabel;
    this.progressBar.setAttribute('aria-valuenow', String(summary.booksOpened));
    this.progressFill.style.width = `${Math.min(100, (summary.booksOpened / Math.max(1, summary.booksTotal)) * 100).toFixed(1)}%`;

    this.renderRecs();
    this.renderPills();
    this.renderList();
    this.renderExploration();
  }

  private renderExploration(): void {
    const state = loadExploration();
    const exp = getExplorationSummary(state);
    const countEl = this.element.querySelector<HTMLElement>('[data-exp-count]');
    const statsEl = this.element.querySelector<HTMLElement>('[data-exp-stats]');
    const stampsEl = this.element.querySelector<HTMLElement>('[data-exp-stamps]');
    const gridEl = this.element.querySelector<HTMLElement>('[data-exp-discoveries]');
    const logEl = this.element.querySelector<HTMLElement>('[data-exp-log]');
    if (countEl) countEl.textContent = `${exp.discoveriesFound} / ${exp.discoveriesTotal}`;
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="exp-stat"><strong>${exp.discoveriesFound}</strong><span>발견물</span></div>
        <div class="exp-stat"><strong>${exp.placesVisited}</strong><span>방문 장소</span></div>
        <div class="exp-stat"><strong>${exp.questsCompleted}/${exp.questsTotal}</strong><span>완료 미션</span></div>
        <div class="exp-stat"><strong>${exp.stampsEarned}/${exp.stampsTotal}</strong><span>기념 도장</span></div>
      `;
    }
    if (stampsEl) {
      stampsEl.innerHTML = EXPLORATION_STAMPS.map((st) => {
        const earned = !!state.stamps[st.id];
        return `<div class="exp-stamp ${earned ? 'is-earned' : ''}" title="${escapeHtml(st.subtitleKo)}">
          <span class="exp-stamp__glyph">${escapeHtml(st.glyph)}</span>
          <span class="exp-stamp__name">${escapeHtml(st.titleKo)}</span>
        </div>`;
      }).join('');
    }
    if (gridEl) {
      gridEl.innerHTML = DISCOVERY_ITEMS.map((d) => {
        const found = !!state.discoveries[d.id];
        if (found) {
          return `<article class="exp-card is-found">
            <span class="exp-card__kind">${escapeHtml(d.kind)} · 발견됨</span>
            <h4 class="exp-card__title">${escapeHtml(d.titleKo)}</h4>
            <p class="exp-card__body">${escapeHtml(d.bodyKo)}</p>
            <span class="exp-card__meta">${escapeHtml(d.source)}</span>
          </article>`;
        }
        return `<article class="exp-card is-locked">
          <span class="exp-card__kind">${escapeHtml(d.kind)} · 미발견</span>
          <h4 class="exp-card__title">아직 발견하지 못한 기록</h4>
          <p class="exp-card__hint">단서 · ${escapeHtml(d.locationHintKo)}</p>
        </article>`;
      }).join('');
    }
    if (logEl) {
      if (state.journal.length === 0) {
        logEl.innerHTML = '<li class="exp-log__empty">피바디 도서관을 거닐면 탐험 기록이 이곳에 쌓입니다.</li>';
      } else {
        logEl.innerHTML = state.journal
          .slice(0, 12)
          .map(
            (e) =>
              `<li class="exp-log__item"><span class="exp-log__label">${escapeHtml(e.label)}</span><time class="exp-log__time">${escapeHtml(fmtDate(e.occurredAt))}</time></li>`
          )
          .join('');
      }
    }
  }

  private filteredCollectionLabel(): string {
    return this.filter === 'all' ? '전체 서가' : getCollection(this.filter as CollectionId).labelKo;
  }

  private renderRecs(): void {
    const readIds = journal.getReadBookIds();
    const picks = getRecommendedQuotes(readIds, this.filter).slice(0, 3);
    const allRead = picks.length > 0 && picks.every((q) => readIds.includes(q.id));
    this.recsCount.textContent = `${this.filteredCollectionLabel()} · ${picks.length}`;
    if (picks.length === 0) {
      this.recs.innerHTML = '<p class="journal__recs-empty">추천할 책이 없습니다.</p>';
      return;
    }
    const heading = allRead
      ? '<p class="journal__recs-empty">이 서가의 책을 모두 펼쳐 보았습니다. 다시 골라 읽어 보세요.</p>'
      : '';
    this.recs.innerHTML =
      heading +
      picks
        .map((q) => {
          const index = getQuoteIndex(q.id);
          const c = getCollection(q.collection);
          return `
            <button class="jrec" type="button" data-open-book="${index}" data-book="${escapeHtml(q.id)}" aria-label="${escapeHtml(q.work)} 읽기">
              <span class="jrec__badge">${escapeHtml(c.tabKo)}</span>
              <span class="jrec__main">
                <span class="jrec__title">${escapeHtml(q.work)} <em>${escapeHtml(q.workKo)}</em></span>
                <span class="jrec__meta">${escapeHtml(q.author)} · ${escapeHtml(formatQuoteYear(q.year))} · ${escapeHtml(q.shelfLabel)}</span>
              </span>
              <span class="jrec__cta">읽기 →</span>
            </button>
          `;
        })
        .join('');
  }

  private renderPills(): void {
    const data = journal.loadJournal();
    const items: Array<{ id: CollectionFilter; label: string; count: number; total: number }> = [
      { id: 'all', label: '전체', count: QUOTES.filter((q) => !!data.quotes[q.id]).length, total: QUOTES.length },
      ...COLLECTIONS.map((c) => {
        const shelf = QUOTES.filter((q) => q.collection === c.id);
        return {
          id: c.id as CollectionFilter,
          label: c.tabKo,
          count: shelf.filter((q) => !!data.quotes[q.id]).length,
          total: shelf.length
        };
      })
    ];
    this.pills.innerHTML = items
      .map((it) => {
        const active = it.id === this.filter;
        return `
          <button class="jpull${active ? ' is-active' : ''}" type="button" data-pill="${it.id}" aria-pressed="${active}">
            <span>${escapeHtml(it.label)}</span>
            <em>${it.count}</em>
          </button>
        `;
      })
      .join('');
  }

  private renderList(): void {
    const data = journal.loadJournal();
    const collected = QUOTES.map((q, i) => ({ q, i, entry: data.quotes[q.id] }))
      .filter((row) => !!row.entry)
      .filter((row) => this.filter === 'all' || row.q.collection === this.filter);

    if (collected.length === 0) {
      const anyCollected = Object.keys(data.quotes).length > 0;
      this.list.innerHTML = `
        <div class="journal__empty">
          <p class="journal__empty-en">${anyCollected ? 'Nothing on this shelf yet.' : 'Nothing collected yet.'}</p>
          <p class="journal__empty-ko">${
            anyCollected
              ? `${escapeHtml(this.filteredCollectionLabel())}에서 아직 모은 문장이 없습니다. 다른 컬렉션을 골라 보거나 서가에서 새 책을 펼쳐 보세요.`
              : '홀을 걷다가 책상이나 서가에서 책을 펼쳐 보세요. 마음에 드는 문장은 <em>문장 수집</em>으로 담고, <em>한 줄 여백 노트</em>를 남길 수 있습니다.'
          }</p>
        </div>
      `;
      return;
    }

    this.list.innerHTML = collected
      .map(({ q, i, entry }) => {
        const num = String(i + 1).padStart(2, '0');
        const note = entry!.note.trim();
        const c = getCollection(q.collection);
        return `
          <article class="jcard" data-quote-id="${escapeHtml(q.id)}" data-index="${i}" data-collection="${q.collection}">
            <div class="jcard__meta">
              <span class="jcard__idx">${num}</span>
              <span class="jcard__collection">${escapeHtml(c.labelKo)} · ${escapeHtml(c.label)}</span>
              <span class="jcard__shelf">${escapeHtml(q.shelfLabel)}</span>
              <span class="jcard__era">${escapeHtml(q.era)}</span>
            </div>
            <h4 class="jcard__author">${escapeHtml(q.author)}<span>${escapeHtml(q.authorKo)}</span></h4>
            <div class="jcard__work">${escapeHtml(q.work)} (${escapeHtml(q.workKo)}) · ${escapeHtml(q.locator)}</div>
            <p class="jcard__en">“${escapeHtml(q.en)}”</p>
            <p class="jcard__ko">${escapeHtml(q.ko)}</p>
            ${
              note
                ? `<div class="jcard__note"><span class="jcard__note-kicker">한 줄 여백 노트</span><p>${escapeHtml(note)}</p></div>`
                : ''
            }
            <div class="jcard__foot">
              <span class="jcard__date">Saved ${fmtDate(entry!.noteAt ?? entry!.savedAt)}</span>
              <div class="jcard__actions">
                <button type="button" class="jcard__develop" data-develop="${escapeHtml(q.id)}">글로 발전시키기 →</button>
                <button type="button" data-read="${i}">다시 읽기</button>
                <button type="button" data-remove="${escapeHtml(q.id)}" aria-label="Remove ${escapeHtml(q.author)} quote">Remove</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  private handleListClick(e: MouseEvent): void {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const developBtn = target.closest<HTMLButtonElement>('[data-develop]');
    if (developBtn?.dataset.develop) {
      this.cb.onDevelopQuote(developBtn.dataset.develop);
      return;
    }
    const readBtn = target.closest<HTMLButtonElement>('[data-read]');
    if (readBtn) {
      const index = Number(readBtn.dataset.read);
      if (Number.isFinite(index)) this.cb.onOpenPassage(index);
      return;
    }
    const removeBtn = target.closest<HTMLButtonElement>('[data-remove]');
    if (removeBtn) {
      const id = removeBtn.dataset.remove;
      if (id) {
        journal.removeQuote(id);
        this.render();
      }
    }
  }

  private handleRecsClick(e: MouseEvent): void {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-open-book]');
    if (!btn) return;
    const index = Number(btn.dataset.openBook);
    if (Number.isFinite(index)) this.cb.onOpenPassage(index);
  }

  private handleExport(): void {
    journal.downloadJournalMarkdown();
    this.exportBtn.textContent = 'Exported · .md';
    this.exportBtn.classList.add('is-done');
    if (this.exportTimer !== null) window.clearTimeout(this.exportTimer);
    this.exportTimer = window.setTimeout(() => {
      this.exportBtn.textContent = 'Export Markdown';
      this.exportBtn.classList.remove('is-done');
      this.exportTimer = null;
    }, 2000);
  }

  getDebugState(): JournalDrawerDebugState {
    const readIds = journal.getReadBookIds();
    const data = journal.loadJournal();
    const collected = QUOTES.filter((q) => !!data.quotes[q.id]).filter((q) => this.filter === 'all' || q.collection === this.filter);
    const picks: ClassicPassage[] = getRecommendedQuotes(readIds, this.filter).slice(0, 3);
    return {
      open: this.openState,
      filter: this.filter,
      visibleQuotes: collected.length,
      totalQuotes: QUOTES.length,
      readCount: readIds.length,
      progressText: this.progressText.textContent ?? '',
      recommendations: picks.map((q) => ({ id: q.id, title: q.work, collection: q.collection }))
    };
  }
}
