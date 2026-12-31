/**
 * Reading Atlas — My Study drawer (Milestone 3).
 *
 * Shows collected quotes (문장 도감), their one-line margin notes (여백 노트),
 * total quiet contemplation minutes and a one-click Markdown export.
 */
import { QUOTES } from '../game/quotes';
import * as journal from '../game/journal';
import type { DrawerManager, ManagedDrawer } from './drawerManager';

export interface JournalDrawerCallbacks {
  onOpenPassage: (index: number) => void;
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

  private statQuotes: HTMLElement;
  private statNotes: HTMLElement;
  private statMinutes: HTMLElement;
  private statVisited: HTMLElement;
  private quoteCount: HTMLElement;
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
    this.list = q('[data-list]');
    this.exportBtn = q<HTMLButtonElement>('[data-export]');

    q<HTMLButtonElement>('[data-close]').addEventListener('click', () => this.drawers.close());
    this.exportBtn.addEventListener('click', () => this.handleExport());
    this.list.addEventListener('click', (e) => this.handleListClick(e));

    journal.subscribeJournal(() => {
      if (this.openState) this.render();
    });
  }

  private template(): string {
    return `
      <aside class="sheet journal" id="journal-drawer" aria-hidden="true" aria-label="My Study">
        <div class="sheet__head">
          <span class="sheet__kicker">My Study<span class="sheet__dot"></span>문장 도감 · 여백 노트</span>
          <button class="sheet__close" type="button" data-close aria-label="Close My Study">×</button>
        </div>
        <div class="journal__body">
          <div class="journal__hero">
            <div class="journal__plate">PERSONAL READING RECORD</div>
            <h2 class="journal__title">My Study</h2>
            <p class="journal__ko">나의 서재 — 모은 문장과 여백 노트</p>
          </div>
          <div class="journal__stats">
            <div class="jstat"><span class="jstat__num" data-stat-quotes>0</span><span class="jstat__label">Quotes <em>/ ${QUOTES.length}</em></span></div>
            <div class="jstat"><span class="jstat__num" data-stat-notes>0</span><span class="jstat__label">Margin Notes</span></div>
            <div class="jstat"><span class="jstat__num" data-stat-minutes>0</span><span class="jstat__label">Quiet Min</span></div>
            <div class="jstat"><span class="jstat__num" data-stat-visited>0</span><span class="jstat__label">Sites Visited</span></div>
          </div>
          <section class="journal__section">
            <div class="journal__section-head">
              <h3>문장 도감 <span>Collected Quotes</span></h3>
              <span class="journal__count" data-quote-count>0 / ${QUOTES.length}</span>
            </div>
            <div class="journal__list" data-list></div>
          </section>
          <div class="journal__export">
            <div>
              <span class="journal__export-kicker">Markdown Export</span>
              <p class="journal__export-text">모은 문장과 여백 노트, 사색 기록을 하나의 .md 파일로 내려받습니다.</p>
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

  private render(): void {
    const data = journal.loadJournal();
    const summary = journal.getSummary(data);
    this.statQuotes.textContent = String(summary.quotesCollected);
    this.statNotes.textContent = String(summary.notesWritten);
    this.statMinutes.textContent = String(summary.contemplationMinutes);
    this.statVisited.textContent = String(summary.atlasVisited);
    this.quoteCount.textContent = `${summary.quotesCollected} / ${QUOTES.length}`;

    const collected = QUOTES.map((q, i) => ({ q, i, entry: data.quotes[q.id] })).filter((row) => !!row.entry);
    if (collected.length === 0) {
      this.list.innerHTML = `
        <div class="journal__empty">
          <p class="journal__empty-en">Nothing collected yet.</p>
          <p class="journal__empty-ko">홀을 걷다가 책상이나 서가에서 책을 펼쳐 보세요. 마음에 드는 문장은 <em>Save Quote</em>로 담고, <em>한 줄 여백 노트</em>를 남길 수 있습니다.</p>
        </div>
      `;
      return;
    }

    this.list.innerHTML = collected
      .map(({ q, i, entry }) => {
        const num = String(i + 1).padStart(2, '0');
        const note = entry!.note.trim();
        return `
          <article class="jcard" data-quote-id="${q.id}" data-index="${i}">
            <div class="jcard__meta">
              <span class="jcard__idx">${num}</span>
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
                <button type="button" data-read="${i}">Read</button>
                <button type="button" data-remove="${q.id}" aria-label="Remove ${escapeHtml(q.author)} quote">Remove</button>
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
}
