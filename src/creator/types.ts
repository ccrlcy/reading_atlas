/**
 * Reading Atlas — Creator Studio types (PR #13 · M8 Phase 1).
 *
 * Six creation kinds turn collected quotes and thoughts into structured,
 * versioned writings. Everything here is plain data — no DOM, no network — so the
 * store, the cloud sync layer and the editorial UI can share one shape.
 */
import type { ClassicPassage } from '../game/quotes';

export const CREATIONS_KEY = 'reading_atlas_creations_v1';
export const CREATION_TITLE_MAX = 200;
export const CREATION_BODY_MAX = 60000;
export const CREATION_SOURCES_MAX = 24;

export type CreationKind = 'quote' | 'margin_note' | 'impression' | 'review' | 'essay' | 'recommendation';
export type CreationStatus = 'draft' | 'saved';

export interface CreationKindMeta {
  id: CreationKind;
  /** Korean label shown in chips, badges and filter pills. */
  labelKo: string;
  /** English label shown beside the Korean label. */
  labelEn: string;
  /** Gentle one-line hint for the editor. */
  hint: string;
}

export const CREATION_KINDS: CreationKindMeta[] = [
  { id: 'quote', labelKo: '수집 문장', labelEn: 'Quote', hint: '책에서 건진 문장을 곁들인 짧은 기록' },
  { id: 'margin_note', labelKo: '여백 노트', labelEn: 'Margin Note', hint: '문장 옆에 남기는 짧은 생각' },
  { id: 'impression', labelKo: '독서 감상', labelEn: 'Impression', hint: '책을 읽고 떠오른 느낌을 자유롭게' },
  { id: 'review', labelKo: '서평', labelEn: 'Review', hint: '책에 대한 생각을 정리한 서평' },
  { id: 'essay', labelKo: '에세이', labelEn: 'Essay', hint: '읽기에서 길어 올린 한 편의 글' },
  { id: 'recommendation', labelKo: '추천 도서', labelEn: 'Recommendation', hint: '누군가에게 건네는 추천의 글' }
];

const KIND_SET = new Set<string>(CREATION_KINDS.map((k) => k.id));
const STATUS_SET = new Set<string>(['draft', 'saved']);

export function isCreationKind(value: unknown): value is CreationKind {
  return typeof value === 'string' && KIND_SET.has(value);
}

export function isCreationStatus(value: unknown): value is CreationStatus {
  return typeof value === 'string' && STATUS_SET.has(value);
}

export function kindMeta(kind: CreationKind): CreationKindMeta {
  return CREATION_KINDS.find((k) => k.id === kind) ?? CREATION_KINDS[0];
}

export interface CreationSource {
  id: string;
  bookId: string | null;
  quoteId: string | null;
  authorName: string | null;
  bookTitle: string | null;
  excerpt: string | null;
  createdAt: string;
}

export interface CreationVersion {
  id: string;
  versionNumber: number;
  title: string;
  body: string;
  createdAt: string;
}

export interface Creation {
  id: string;
  kind: CreationKind;
  title: string;
  body: string;
  status: CreationStatus;
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
  sources: CreationSource[];
  versions: CreationVersion[];
  /** Highest version number confirmed stored in D1 (0 = never pushed). */
  cloudVersion: number;
  cloudSyncedAt: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function cleanString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max);
}

function nullableString(value: unknown, max: number): string | null {
  const text = cleanString(value, max);
  return text ? text : null;
}

function isoString(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

export function normalizeSource(raw: unknown, fallbackDate: string): CreationSource | null {
  const r = asRecord(raw);
  if (!r) return null;
  const id = typeof r.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(r.id) ? r.id : '';
  if (!id) return null;
  return {
    id,
    bookId: nullableString(r.bookId, 64),
    quoteId: nullableString(r.quoteId, 64),
    authorName: nullableString(r.authorName, 120),
    bookTitle: nullableString(r.bookTitle, 120),
    excerpt: nullableString(r.excerpt, 1000),
    createdAt: isoString(r.createdAt, fallbackDate)
  };
}

export function normalizeSources(raw: unknown, fallbackDate: string): CreationSource[] {
  if (!Array.isArray(raw)) return [];
  const out: CreationSource[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, CREATION_SOURCES_MAX)) {
    const src = normalizeSource(item, fallbackDate);
    if (!src || seen.has(src.id)) continue;
    seen.add(src.id);
    out.push(src);
  }
  return out;
}

export function normalizeVersion(raw: unknown, fallbackDate: string): CreationVersion | null {
  const r = asRecord(raw);
  if (!r) return null;
  const id = typeof r.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(r.id) ? r.id : '';
  const number = typeof r.versionNumber === 'number' && Number.isFinite(r.versionNumber) ? Math.max(1, Math.floor(r.versionNumber)) : 0;
  if (!id || !number) return null;
  return {
    id,
    versionNumber: number,
    title: cleanString(r.title, CREATION_TITLE_MAX),
    body: cleanString(r.body, CREATION_BODY_MAX),
    createdAt: isoString(r.createdAt, fallbackDate)
  };
}

export function normalizeVersions(raw: unknown, fallbackDate: string): CreationVersion[] {
  if (!Array.isArray(raw)) return [];
  const out: CreationVersion[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    const v = normalizeVersion(item, fallbackDate);
    if (!v || seen.has(v.versionNumber)) continue;
    seen.add(v.versionNumber);
    out.push(v);
  }
  out.sort((a, b) => b.versionNumber - a.versionNumber);
  return out;
}

/** Normalises one stored / pulled creation; returns null when unrecoverable. */
export function normalizeCreation(raw: unknown): Creation | null {
  const r = asRecord(raw);
  if (!r) return null;
  const id = typeof r.id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(r.id) ? r.id : '';
  if (!id) return null;
  const now = new Date().toISOString();
  const kind: CreationKind = isCreationKind(r.kind) ? r.kind : 'margin_note';
  const status: CreationStatus = isCreationStatus(r.status) ? r.status : 'saved';
  const createdAt = isoString(r.createdAt, now);
  const updatedAt = isoString(r.updatedAt, createdAt);
  const versions = normalizeVersions(r.versions, updatedAt);
  const rawVersion = typeof r.currentVersion === 'number' && Number.isFinite(r.currentVersion) ? Math.floor(r.currentVersion) : 1;
  const maxVersion = versions.reduce((max, v) => Math.max(max, v.versionNumber), 0);
  const currentVersion = Math.max(1, rawVersion, maxVersion);
  const cloudVersion = typeof r.cloudVersion === 'number' && Number.isFinite(r.cloudVersion) ? Math.max(0, Math.floor(r.cloudVersion)) : 0;
  return {
    id,
    kind,
    title: cleanString(r.title, CREATION_TITLE_MAX),
    body: cleanString(r.body, CREATION_BODY_MAX),
    status,
    currentVersion,
    createdAt,
    updatedAt,
    sources: normalizeSources(r.sources, createdAt),
    versions,
    cloudVersion: Math.min(cloudVersion, currentVersion),
    cloudSyncedAt: typeof r.cloudSyncedAt === 'string' ? isoString(r.cloudSyncedAt, updatedAt) : null
  };
}

export function normalizeCreations(raw: unknown): Creation[] {
  const root = asRecord(raw);
  const list = root && Array.isArray(root.creations) ? root.creations : Array.isArray(raw) ? raw : [];
  const out: Creation[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const c = normalizeCreation(item);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}

/** Builds a structured source card from a collected classic passage. */
export function sourceFromQuote(quote: ClassicPassage, createdAt = new Date().toISOString()): CreationSource {
  const rand = randomId('src_');
  return {
    id: rand,
    bookId: quote.id,
    quoteId: quote.id,
    authorName: `${quote.authorKo} · ${quote.author}`,
    bookTitle: `${quote.workKo} (${quote.work})`,
    excerpt: quote.ko,
    createdAt
  };
}

/** Short random id matching the worker's id rules (`[a-zA-Z0-9_-]{1,64}`). */
export function randomId(prefix: string): string {
  let hex = '';
  try {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  } catch {
    hex = '';
    for (let i = 0; i < 16; i++) hex += Math.floor(Math.random() * 16).toString(16);
  }
  return `${prefix}${hex}`;
}
