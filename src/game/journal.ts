/**
 * Reading Atlas — personal journal store (Milestone 3 → Discovery Loop v3).
 *
 * Collected quotes (문장 도감), one-line margin notes (여백 노트), quiet
 * contemplation seconds, the atlas visited/saved marks and the books opened
 * (readBookIds) are persisted in a single `localStorage` document:
 * `reading_atlas_journal_v1`.
 *
 * Discovery Loop v3 extends the v1 document **additively only**: `readBookIds`
 * is optional on disk and defaults to `[]` when missing, so every pre-PR9 save
 * loads with zero errors and zero data loss.
 */
import { QUOTES, getCollection, getQuoteById, formatQuoteYear, QUOTE_COUNT } from './quotes';

export const JOURNAL_KEY = 'reading_atlas_journal_v1';

export interface QuoteEntry {
  savedAt: string;
  note: string;
  noteAt: string | null;
}

export interface JournalData {
  version: 1;
  quotes: Record<string, QuoteEntry>;
  contemplationSeconds: number;
  atlas: {
    visited: string[];
    saved: string[];
  };
  /**
   * Ids of books opened in the Classic Reader (열어 본 책), in first-open order.
   * Added in Discovery Loop v3; old saves without this field normalize to [].
   */
  readBookIds?: string[];
  updatedAt: string;
}

export type JournalListener = (data: JournalData) => void;

function emptyJournal(): JournalData {
  return {
    version: 1,
    quotes: {},
    contemplationSeconds: 0,
    atlas: { visited: [], saved: [] },
    readBookIds: [],
    updatedAt: new Date().toISOString()
  };
}

function normalizeReadBookIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    if (seen.has(value)) continue;
    // Ignore stale ids that no longer exist in the catalog; never throw.
    if (!getQuoteById(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/**
 * Normalizes any stored `reading_atlas_journal_v1` document into the current
 * shape. Every new field is optional and back-filled, never required.
 */
export function normalizeJournal(raw: unknown): JournalData {
  const base = emptyJournal();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<JournalData>;
  const quotes: Record<string, QuoteEntry> = {};
  if (r.quotes && typeof r.quotes === 'object') {
    for (const [id, entry] of Object.entries(r.quotes)) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Partial<QuoteEntry>;
      quotes[id] = {
        savedAt: typeof e.savedAt === 'string' ? e.savedAt : new Date().toISOString(),
        note: typeof e.note === 'string' ? e.note : '',
        noteAt: typeof e.noteAt === 'string' ? e.noteAt : null
      };
    }
  }
  const visited = Array.isArray(r.atlas?.visited) ? r.atlas!.visited.filter((v): v is string => typeof v === 'string') : [];
  const saved = Array.isArray(r.atlas?.saved) ? r.atlas!.saved.filter((v): v is string => typeof v === 'string') : [];
  return {
    version: 1,
    quotes,
    contemplationSeconds:
      typeof r.contemplationSeconds === 'number' && Number.isFinite(r.contemplationSeconds)
        ? Math.max(0, r.contemplationSeconds)
        : 0,
    atlas: { visited, saved },
    readBookIds: normalizeReadBookIds(r.readBookIds),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : base.updatedAt
  };
}

/* In-memory mirror keeps the app working when localStorage is blocked. */
let memory: JournalData | null = null;
const listeners = new Set<JournalListener>();

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

export function loadJournal(): JournalData {
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(JOURNAL_KEY);
      if (raw) {
        memory = normalizeJournal(JSON.parse(raw));
        return memory;
      }
    } catch {
      /* corrupted or blocked — fall back to memory */
    }
  }
  if (!memory) memory = emptyJournal();
  if (!memory.readBookIds) memory.readBookIds = [];
  return memory;
}

function persist(data: JournalData): void {
  data.updatedAt = new Date().toISOString();
  memory = data;
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(JOURNAL_KEY, JSON.stringify(data));
    } catch {
      /* quota or privacy mode — keep the in-memory copy */
    }
  }
  listeners.forEach((fn) => fn(data));
}

export function subscribeJournal(fn: JournalListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Replaces the local journal with a previously exported/backed-up document
 * (e.g. restored from the anonymous D1 cloud backup). Normalises additively.
 */
export function importJournal(raw: unknown): JournalData {
  const next = normalizeJournal(raw);
  persist(next);
  return next;
}

/* ---------------- quotes & margin notes ---------------- */

export function hasQuote(id: string): boolean {
  return !!loadJournal().quotes[id];
}

export function getQuoteEntry(id: string): QuoteEntry | null {
  return loadJournal().quotes[id] ?? null;
}

export function collectQuote(id: string): void {
  const data = loadJournal();
  if (data.quotes[id]) return;
  data.quotes[id] = { savedAt: new Date().toISOString(), note: '', noteAt: null };
  persist(data);
}

export function removeQuote(id: string): void {
  const data = loadJournal();
  if (!data.quotes[id]) return;
  delete data.quotes[id];
  persist(data);
}

/** Returns true when the quote is collected after the toggle. */
export function toggleQuote(id: string): boolean {
  if (hasQuote(id)) {
    removeQuote(id);
    return false;
  }
  collectQuote(id);
  return true;
}

/** Save a margin note; a non-empty note also collects the quote. */
export function setQuoteNote(id: string, note: string): void {
  const data = loadJournal();
  const now = new Date().toISOString();
  const existing = data.quotes[id];
  const trimmed = note.replace(/\s+$/g, '').slice(0, 320);
  if (!existing) {
    if (!trimmed) return;
    data.quotes[id] = { savedAt: now, note: trimmed, noteAt: now };
  } else {
    existing.note = trimmed;
    existing.noteAt = trimmed ? now : null;
  }
  persist(data);
}

/* ---------------- books opened (열어 본 책) ---------------- */

export function getReadBookIds(): string[] {
  return [...(loadJournal().readBookIds ?? [])];
}

export function hasReadBook(id: string): boolean {
  return (loadJournal().readBookIds ?? []).includes(id);
}

/**
 * Record that a book was opened in the Classic Reader. Additive: appends the
 * id once, leaves everything else in the journal untouched. Returns true when
 * the id was newly added.
 */
export function markBookRead(id: string): boolean {
  if (!getQuoteById(id)) return false;
  const data = loadJournal();
  if (!data.readBookIds) data.readBookIds = [];
  if (data.readBookIds.includes(id)) return false;
  data.readBookIds.push(id);
  persist(data);
  return true;
}

/* ---------------- contemplation ---------------- */

export function addContemplation(seconds: number): void {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const data = loadJournal();
  data.contemplationSeconds = Math.round(data.contemplationSeconds + seconds);
  persist(data);
}

export function getContemplationSeconds(): number {
  return loadJournal().contemplationSeconds;
}

export function getContemplationMinutes(): number {
  return Math.floor(loadJournal().contemplationSeconds / 60);
}

/* ---------------- atlas marks ---------------- */

export function getAtlasState(): { visited: string[]; saved: string[] } {
  return { visited: [...loadJournal().atlas.visited], saved: [...loadJournal().atlas.saved] };
}

function toggleInList(list: string[], id: string): boolean {
  const i = list.indexOf(id);
  if (i >= 0) {
    list.splice(i, 1);
    return false;
  }
  list.push(id);
  return true;
}

export function toggleAtlasVisited(id: string): boolean {
  const data = loadJournal();
  const on = toggleInList(data.atlas.visited, id);
  persist(data);
  return on;
}

export function toggleAtlasSaved(id: string): boolean {
  const data = loadJournal();
  const on = toggleInList(data.atlas.saved, id);
  persist(data);
  return on;
}

/* ---------------- summary & Markdown export ---------------- */

export interface JournalSummary {
  quotesCollected: number;
  notesWritten: number;
  contemplationSeconds: number;
  contemplationMinutes: number;
  atlasVisited: number;
  atlasSaved: number;
  /** Books opened at least once in the Classic Reader (열어 본 책). */
  booksOpened: number;
  /** Total books on the curated shelf (28). */
  booksTotal: number;
}

export function getSummary(data: JournalData = loadJournal()): JournalSummary {
  const entries = Object.values(data.quotes);
  const readIds = data.readBookIds ?? [];
  return {
    quotesCollected: entries.length,
    notesWritten: entries.filter((e) => e.note.trim().length > 0).length,
    contemplationSeconds: data.contemplationSeconds,
    contemplationMinutes: Math.floor(data.contemplationSeconds / 60),
    atlasVisited: data.atlas.visited.length,
    atlasSaved: data.atlas.saved.length,
    booksOpened: readIds.length,
    booksTotal: QUOTE_COUNT
  };
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Collection label pair used in Markdown export, e.g. "스토아의 서가 / Stoic Discipline". */
function collectionLabel(id: string): string {
  if (id === 'stoic' || id === 'east-asia' || id === 'literature' || id === 'philosophy') {
    const c = getCollection(id);
    return `${c.labelKo} (${c.label})`;
  }
  return id;
}

/**
 * One-click Markdown export of the whole study (collected quotes + margin
 * notes). Enriched with shelf / collection labels and the books opened list.
 */
export function buildJournalMarkdown(data: JournalData = loadJournal()): string {
  const summary = getSummary(data);
  const stamp = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  const dateStr = `${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())}`;
  const lines: string[] = [];
  lines.push('# Reading Atlas — My Study');
  lines.push('');
  lines.push(`_Exported ${dateStr} · George Peabody Library (1878)_`);
  lines.push('');
  lines.push(`- Quotes collected: **${summary.quotesCollected} / ${QUOTES.length}**`);
  lines.push(`- Books opened: **${summary.booksOpened} / ${summary.booksTotal}**`);
  lines.push(`- Margin notes written: **${summary.notesWritten}**`);
  lines.push(`- Quiet contemplation: **${summary.contemplationMinutes} min** (${summary.contemplationSeconds} s)`);
  lines.push('');
  lines.push('## 컬렉션별 수집 현황 · Collections');
  lines.push('');
  for (const cid of ['stoic', 'east-asia', 'literature', 'philosophy'] as const) {
    const c = getCollection(cid);
    const shelf = QUOTES.filter((q) => q.collection === cid);
    const collectedCount = shelf.filter((q) => !!data.quotes[q.id]).length;
    const readCount = shelf.filter((q) => (data.readBookIds ?? []).includes(q.id)).length;
    lines.push(`- **${c.labelKo}** · ${c.label} (${c.shelfLabel}) — 문장 ${collectedCount}/${shelf.length} · 열어 본 책 ${readCount}/${shelf.length}`);
  }
  lines.push('');
  lines.push('## 문장 도감 · Collected Quotes');
  lines.push('');

  const collected = QUOTES.filter((q) => !!data.quotes[q.id]);
  if (collected.length === 0) {
    lines.push('_아직 모은 문장이 없습니다._');
    lines.push('');
  }
  collected.forEach((q, i) => {
    const entry = data.quotes[q.id];
    const c = getCollection(q.collection);
    lines.push(`### ${i + 1}. ${q.author} — ${q.work} (${q.locator})`);
    lines.push('');
    lines.push(`**[서가]** ${c.labelKo} · ${c.label} · ${q.shelfLabel} · ${formatQuoteYear(q.year)}`);
    lines.push('');
    lines.push(`> ${q.en}`);
    lines.push('');
    lines.push(`**KO** — ${q.ko}`);
    lines.push('');
    lines.push(`**출처** — ${q.source}`);
    if (entry?.savedAt) lines.push(`**모은 날** — ${formatDate(entry.savedAt)}`);
    lines.push('');
    if (entry?.note) {
      lines.push(`**한 줄 여백 노트** — ${entry.note}`);
      lines.push('');
    }
  });

  lines.push('## 열어 본 책 · Books Opened');
  lines.push('');
  const opened = (data.readBookIds ?? [])
    .map((id) => getQuoteById(id))
    .filter((q): q is NonNullable<typeof q> => !!q);
  if (opened.length === 0) {
    lines.push('_아직 펼쳐 본 책이 없습니다._');
    lines.push('');
  } else {
    opened.forEach((q) => {
      lines.push(`- [${collectionLabel(q.collection)} · ${q.shelfLabel}] ${q.work} (${q.workKo}) — ${q.author} · ${formatQuoteYear(q.year)}`);
    });
    lines.push('');
  }

  lines.push('---');
  lines.push('');
  lines.push('_Reading Atlas · a quiet 3D atlas of the world’s reading rooms._');
  lines.push('');
  return lines.join('\n');
}

/** Trigger a browser download of the Markdown study file; returns the filename. */
export function downloadJournalMarkdown(data: JournalData = loadJournal()): string {
  const md = buildJournalMarkdown(data);
  const stamp = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  const filename = `reading-atlas-study-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}.md`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
  return filename;
}

export { getQuoteById };
