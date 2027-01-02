/**
 * Reading Atlas — Personal Exhibition types (PR #15).
 *
 * An **exhibition** is only a placement of a CREATOR STUDIO `creation` inside a
 * personal library space (bookshelf · framed wall writing · reading lectern).
 * The writing itself is never copied into the exhibition — the store and the 3D
 * scene always join live against `creationStore`, so:
 *   - the same creation can be exhibited in many spaces / slots,
 *   - deleting an exhibition never deletes the source creation,
 *   - editing the creation immediately updates every linked exhibition.
 *
 * Plain data only (no DOM / network) so the store, cloud sync, 3D scene and
 * editorial UI share one shape.
 */
import type { Creation } from '../creator/types';

export const EXHIBITIONS_KEY = 'reading_atlas_exhibitions_v1';

export const EXHIBITION_TYPES = ['bookshelf', 'frame', 'lectern'] as const;
export type ExhibitionType = (typeof EXHIBITION_TYPES)[number];
export type ExhibitionVisibility = 'public' | 'private';

/** PR #19 additive display kinds (mapped onto the 3 base slot types for D1 compatibility). */
export const EXHIBITION_DISPLAY_KINDS = [
  'bookshelf',
  'frame',
  'writing_frame',
  'lectern',
  'display_table'
] as const;
export type ExhibitionDisplayKind = (typeof EXHIBITION_DISPLAY_KINDS)[number];

/** PR #19 3-level publication & privacy scope. */
export const EXHIBITION_PRIVACY_SCOPES = ['private', 'visitors', 'public'] as const;
export type ExhibitionPrivacy = (typeof EXHIBITION_PRIVACY_SCOPES)[number];

/** PR #19 curated thematic exhibition collections. */
export const EXHIBITION_COLLECTIONS = [
  { id: 'beloved_quotes', labelKo: '내가 사랑한 문장', labelEn: 'Beloved Quotes' },
  { id: 'reread_books', labelKo: '다시 읽고 싶은 책', labelEn: 'To Re-Read' },
  { id: 'reading_log', labelKo: '나의 독서 기록', labelEn: 'Reading Log' },
  { id: 'fragments', labelKo: '생각의 조각', labelEn: 'Fragments' },
  { id: 'recommended', labelKo: '추천하고 싶은 책', labelEn: 'Recommended' },
  { id: 'my_writings', labelKo: '직접 쓴 글', labelEn: 'My Writings' }
] as const;
export type ExhibitionCollectionId = (typeof EXHIBITION_COLLECTIONS)[number]['id'];

export interface ExhibitionTransformOffset {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface ExhibitionPosition {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export interface Exhibition {
  id: string;
  spaceId: string;
  creationId: string;
  exhibitionType: ExhibitionType;
  slotKey: string;
  position: ExhibitionPosition;
  sortOrder: number;
  visibility: ExhibitionVisibility;
  createdAt: string;
  updatedAt: string;
  /** Local-only sync marker: time this exhibition was confirmed stored in D1. */
  cloudSyncedAt: string | null;
  /** PR #19 additive visual kind (defaults to exhibitionType). */
  displayKind?: ExhibitionDisplayKind;
  /** PR #19/21 additive thematic collection id (built-in or custom `col_*`). */
  collectionTag?: string;
  /** PR #19 additive 3-tier privacy scope (defaults from visibility). */
  privacy?: ExhibitionPrivacy;
  /** PR #19 additive user move/rotate offset relative to resolved slot. */
  offset?: ExhibitionTransformOffset;
  /** PR #21 optional resolved collection label for visitor/shared views. */
  collectionTitle?: string;
  collectionDescription?: string;
}

export const CUSTOM_COLLECTIONS_KEY = 'reading_atlas_exhibition_collections_v1';
export const MAX_CUSTOM_COLLECTIONS_PER_SPACE = 12;

export interface CustomExhibitionCollection {
  id: string;
  spaceId: string;
  slug: string;
  title: string;
  description: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  cloudSyncedAt: string | null;
}

/**
 * Live-resolved display pair handed to the 3D scene and the editorial reader.
 * `creation` is looked up from `creationStore` (local spaces) or from the joined
 * D1 response attached to a shared-room link (visitor spaces).
 */
export interface ExhibitionDisplayItem {
  exhibition: Exhibition;
  creation: Creation | null;
  authorLabel: string;
  source: 'local' | 'cloud';
}

export const EXHIBITION_AUTHOR_LABEL = 'Reading Atlas 독자';

export interface ExhibitionTypeMeta {
  id: ExhibitionType;
  labelKo: string;
  labelEn: string;
  hint: string;
}

export interface ExhibitionDisplayKindMeta {
  id: ExhibitionDisplayKind;
  baseType: ExhibitionType;
  labelKo: string;
  labelEn: string;
  hint: string;
}

export const EXHIBITION_DISPLAY_KIND_META: ExhibitionDisplayKindMeta[] = [
  {
    id: 'bookshelf',
    baseType: 'bookshelf',
    labelKo: '책장',
    labelEn: 'Bookshelf Display',
    hint: '책장 선반에 천 양장본으로 세워집니다'
  },
  {
    id: 'frame',
    baseType: 'frame',
    labelKo: '문장 액자',
    labelEn: 'Quote Frame',
    hint: '월넛·황동 액자에 문장을 담아 벽면에 겁니다'
  },
  {
    id: 'writing_frame',
    baseType: 'frame',
    labelKo: '글 전시판',
    labelEn: 'Writing Frame',
    hint: '긴 종이 질감의 에세이·짧은 글 전시판으로 겁니다'
  },
  {
    id: 'lectern',
    baseType: 'lectern',
    labelKo: '독서대',
    labelEn: 'Reading Lectern',
    hint: '월넛·황동 독서대 위에 펼친 책·서평으로 놓입니다'
  },
  {
    id: 'display_table',
    baseType: 'lectern',
    labelKo: '전시 테이블',
    labelEn: 'Display Table',
    hint: '추천 콘텐츠와 작은 수집물을 올려놓는 테이블입니다'
  }
];

export const EXHIBITION_TYPE_META: ExhibitionTypeMeta[] = [
  {
    id: 'bookshelf',
    labelKo: '책장',
    labelEn: 'Bookshelf',
    hint: '책장 선반에 천 양장본으로 세워집니다'
  },
  {
    id: 'frame',
    labelKo: '벽면 액자',
    labelEn: 'Framed Writing',
    hint: '월넛·황동 액자에 담아 벽면에 겁니다'
  },
  {
    id: 'lectern',
    labelKo: '독서대',
    labelEn: 'Lectern',
    hint: '월넛·황동 독서대 위에 펼친 원고로 놓입니다'
  }
];

const TYPE_SET = new Set<string>(EXHIBITION_TYPES);
const DISPLAY_KIND_SET = new Set<string>(EXHIBITION_DISPLAY_KINDS);
const VISIBILITY_SET = new Set<string>(['public', 'private']);
const PRIVACY_SET = new Set<string>(EXHIBITION_PRIVACY_SCOPES);
const COLLECTION_SET = new Set<string>(EXHIBITION_COLLECTIONS.map((c) => c.id));
const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const SLOT_RE = /^[a-zA-Z0-9_-]{1,48}$/;

export function isExhibitionType(value: unknown): value is ExhibitionType {
  return typeof value === 'string' && TYPE_SET.has(value);
}

export function isExhibitionDisplayKind(value: unknown): value is ExhibitionDisplayKind {
  return typeof value === 'string' && DISPLAY_KIND_SET.has(value);
}

export function isExhibitionVisibility(value: unknown): value is ExhibitionVisibility {
  return typeof value === 'string' && VISIBILITY_SET.has(value);
}

export function isExhibitionPrivacy(value: unknown): value is ExhibitionPrivacy {
  return typeof value === 'string' && PRIVACY_SET.has(value);
}

export function isCustomCollectionId(value: unknown): value is string {
  return typeof value === 'string' && /^col_[a-zA-Z0-9_-]{4,48}$/.test(value);
}

export function isExhibitionCollectionId(value: unknown): value is string {
  return typeof value === 'string' && (COLLECTION_SET.has(value) || isCustomCollectionId(value));
}

export function displayKindToBaseType(kind: ExhibitionDisplayKind): ExhibitionType {
  return EXHIBITION_DISPLAY_KIND_META.find((m) => m.id === kind)?.baseType ?? 'frame';
}

export function exhibitionDisplayKindMeta(kind: ExhibitionDisplayKind): ExhibitionDisplayKindMeta {
  return EXHIBITION_DISPLAY_KIND_META.find((m) => m.id === kind) ?? EXHIBITION_DISPLAY_KIND_META[1];
}

export function exhibitionCollectionMeta(
  id: string | undefined,
  customList: CustomExhibitionCollection[] = [],
  fallbackTitle?: string
): { id: string; labelKo: string; labelEn: string; isCustom: boolean } {
  const builtIn = EXHIBITION_COLLECTIONS.find((c) => c.id === id);
  if (builtIn) return { ...builtIn, isCustom: false };
  const custom = id ? customList.find((c) => c.id === id) : undefined;
  if (custom) return { id: custom.id, labelKo: custom.title, labelEn: 'Custom', isCustom: true };
  if (id && fallbackTitle) return { id, labelKo: fallbackTitle, labelEn: 'Custom', isCustom: true };
  return { ...EXHIBITION_COLLECTIONS[5], isCustom: false };
}

export function sanitizeCollectionTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
}

export function sanitizeCollectionDescription(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function randomCustomCollectionId(): string {
  let hex = '';
  try {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  } catch {
    for (let i = 0; i < 12; i++) hex += Math.floor(Math.random() * 16).toString(16);
  }
  return `col_${hex}`;
}

export function normalizeCustomCollection(raw: unknown): CustomExhibitionCollection | null {
  const r = asRecord(raw);
  if (!r) return null;
  const id = typeof r.id === 'string' && isCustomCollectionId(r.id) ? r.id : '';
  const spaceId = typeof r.spaceId === 'string' && ID_RE.test(r.spaceId) ? r.spaceId : '';
  const title = sanitizeCollectionTitle(r.title);
  if (!id || !spaceId || !title) return null;
  const slug = typeof r.slug === 'string' && /^[a-z0-9_-]{1,48}$/.test(r.slug) ? r.slug : id;
  const now = new Date().toISOString();
  const createdAt = isoString(r.createdAt, now);
  const updatedAt = isoString(r.updatedAt, createdAt);
  const sortOrder =
    typeof r.sortOrder === 'number' && Number.isFinite(r.sortOrder)
      ? Math.max(0, Math.min(1000, Math.floor(r.sortOrder)))
      : 0;
  return {
    id,
    spaceId,
    slug,
    title,
    description: sanitizeCollectionDescription(r.description),
    sortOrder,
    createdAt,
    updatedAt,
    cloudSyncedAt: typeof r.cloudSyncedAt === 'string' ? isoString(r.cloudSyncedAt, updatedAt) : null
  };
}

export function normalizeCustomCollections(raw: unknown): CustomExhibitionCollection[] {
  const root = asRecord(raw);
  const list = root && Array.isArray(root.collections) ? root.collections : Array.isArray(raw) ? raw : [];
  const out: CustomExhibitionCollection[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const col = normalizeCustomCollection(item);
    if (!col || seen.has(col.id)) continue;
    seen.add(col.id);
    out.push(col);
  }
  return out;
}

export function exhibitionTypeMeta(type: ExhibitionType): ExhibitionTypeMeta {
  return EXHIBITION_TYPE_META.find((m) => m.id === type) ?? EXHIBITION_TYPE_META[0];
}

export function visibilityLabelKo(visibility: ExhibitionVisibility): string {
  return visibility === 'public' ? '공개' : '비공개';
}

export function privacyLabelKo(privacy: ExhibitionPrivacy): string {
  if (privacy === 'private') return '비공개';
  if (privacy === 'visitors') return '방문자 공개';
  return '전체 공개';
}

export function effectivePrivacy(ex: Pick<Exhibition, 'visibility' | 'privacy'>): ExhibitionPrivacy {
  if (ex.privacy && isExhibitionPrivacy(ex.privacy)) return ex.privacy;
  return ex.visibility === 'private' ? 'private' : 'public';
}

export function effectiveDisplayKind(ex: Pick<Exhibition, 'exhibitionType' | 'displayKind'>): ExhibitionDisplayKind {
  if (ex.displayKind && isExhibitionDisplayKind(ex.displayKind)) return ex.displayKind;
  return ex.exhibitionType;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function finite(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function isoString(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return fallback;
}

export function normalizeExhibitionPosition(raw: unknown): ExhibitionPosition {
  const r = asRecord(raw) ?? {};
  return {
    x: Number(finite(r.x, 0, -20, 20).toFixed(3)),
    y: Number(finite(r.y, 0, -2, 12).toFixed(3)),
    z: Number(finite(r.z, 0, -20, 20).toFixed(3)),
    rotY: Number(finite(r.rotY, 0, -100, 100).toFixed(4))
  };
}

/** Normalises one stored / pulled exhibition; returns null when unrecoverable. */
export function normalizeExhibition(raw: unknown): Exhibition | null {
  const r = asRecord(raw);
  if (!r) return null;
  const id = typeof r.id === 'string' && ID_RE.test(r.id) ? r.id : '';
  const spaceId = typeof r.spaceId === 'string' && ID_RE.test(r.spaceId) ? r.spaceId : '';
  const creationId = typeof r.creationId === 'string' && ID_RE.test(r.creationId) ? r.creationId : '';
  if (!id || !spaceId || !creationId) return null;
  if (!isExhibitionType(r.exhibitionType)) return null;
  const slotKey = typeof r.slotKey === 'string' && SLOT_RE.test(r.slotKey) ? r.slotKey : '';
  if (!slotKey) return null;
  const now = new Date().toISOString();
  const createdAt = isoString(r.createdAt, now);
  const updatedAt = isoString(r.updatedAt, createdAt);
  const sortOrder =
    typeof r.sortOrder === 'number' && Number.isFinite(r.sortOrder) ? Math.max(0, Math.min(1000, Math.floor(r.sortOrder))) : 0;
  const visibility: ExhibitionVisibility = isExhibitionVisibility(r.visibility) ? r.visibility : 'public';
  const privacy: ExhibitionPrivacy = isExhibitionPrivacy(r.privacy)
    ? r.privacy
    : visibility === 'private'
      ? 'private'
      : 'public';
  const displayKind: ExhibitionDisplayKind = isExhibitionDisplayKind(r.displayKind)
    ? r.displayKind
    : r.exhibitionType;
  const collectionTag: string = isExhibitionCollectionId(r.collectionTag)
    ? r.collectionTag
    : 'my_writings';
  const rawOff = asRecord(r.offset);
  const offset: ExhibitionTransformOffset | undefined = rawOff
    ? {
        x: Number(finite(rawOff.x, 0, -4, 4).toFixed(3)),
        y: Number(finite(rawOff.y, 0, -1, 2).toFixed(3)),
        z: Number(finite(rawOff.z, 0, -4, 4).toFixed(3)),
        rotY: Number(finite(rawOff.rotY, 0, -Math.PI * 2, Math.PI * 2).toFixed(4))
      }
    : undefined;
  return {
    id,
    spaceId,
    creationId,
    exhibitionType: r.exhibitionType,
    slotKey,
    position: normalizeExhibitionPosition(r.position),
    sortOrder,
    visibility,
    createdAt,
    updatedAt,
    cloudSyncedAt: typeof r.cloudSyncedAt === 'string' ? isoString(r.cloudSyncedAt, updatedAt) : null,
    displayKind,
    collectionTag,
    privacy,
    offset
  };
}

export function normalizeExhibitions(raw: unknown): Exhibition[] {
  const root = asRecord(raw);
  const list = root && Array.isArray(root.exhibitions) ? root.exhibitions : Array.isArray(raw) ? raw : [];
  const out: Exhibition[] = [];
  const seen = new Set<string>();
  for (const item of list) {
    const ex = normalizeExhibition(item);
    if (!ex || seen.has(ex.id)) continue;
    seen.add(ex.id);
    out.push(ex);
  }
  return out;
}

/** Random exhibition id matching the worker's id rule (`[a-zA-Z0-9_-]{1,64}`). */
export function randomExhibitionId(): string {
  let hex = '';
  try {
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
  } catch {
    for (let i = 0; i < 16; i++) hex += Math.floor(Math.random() * 16).toString(16);
  }
  return `ex_${hex}`;
}
