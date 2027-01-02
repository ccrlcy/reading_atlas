/**
 * Reading Atlas — Exhibition Creation Phase 1 (Exhibition Core) types.
 *
 * Separate from `src/exhibition/types.ts` (which models individual placed 3D exhibit items
 * inside a personal library room) so existing Personal Exhibition code remains 100% intact.
 */

export type ExhibitionVenueType = 'PERSONAL_LIBRARY' | 'INDEPENDENT_VENUE';
export type CorePrivacyScope = 'PRIVATE' | 'VISITORS' | 'PUBLIC';
export type CorePublicationState = 'DRAFT' | 'PUBLISHED';
export type CoreSourceType = 'BOOK' | 'QUOTE' | 'WRITING' | 'JOURNAL' | 'OBJECT';

export interface ExhibitionVenue {
  id: string;
  name: string;
  description: string;
  exhibitionCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExhibitionProject {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  coverImage: string;
  theme: string;
  venueType: ExhibitionVenueType;
  spaceId: string | null;
  venueId: string | null;
  privacyScope: CorePrivacyScope;
  publicationState: CorePublicationState;
  collectionCount: number;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectCollection {
  id: string;
  exhibitionId: string;
  name: string;
  description: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectItem {
  id: string;
  exhibitionId: string;
  collectionId: string | null;
  sourceType: CoreSourceType;
  sourceId: string;
  sourceLabel: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExhibitionProjectDetail {
  exhibition: ExhibitionProject;
  collections: ProjectCollection[];
  items: ProjectItem[];
  isOwner: boolean;
}

export const CORE_SOURCE_TYPE_META: Record<CoreSourceType, { labelKo: string; labelEn: string }> = {
  BOOK: { labelKo: '책', labelEn: 'BOOK' },
  QUOTE: { labelKo: '문장', labelEn: 'QUOTE' },
  WRITING: { labelKo: '나의 글', labelEn: 'WRITING' },
  JOURNAL: { labelKo: '독서 기록', labelEn: 'JOURNAL' },
  OBJECT: { labelKo: '오브젝트', labelEn: 'OBJECT' }
};

export const CORE_VENUE_TYPE_META: Record<ExhibitionVenueType, { labelKo: string; labelEn: string }> = {
  PERSONAL_LIBRARY: { labelKo: '개인 도서관 전시실', labelEn: 'PERSONAL LIBRARY' },
  INDEPENDENT_VENUE: { labelKo: '독립 전시관', labelEn: 'INDEPENDENT VENUE' }
};

export const CORE_PRIVACY_META: Record<CorePrivacyScope, { labelKo: string; labelEn: string }> = {
  PRIVATE: { labelKo: '비공개', labelEn: 'PRIVATE' },
  VISITORS: { labelKo: '방문자 공개', labelEn: 'VISITORS' },
  PUBLIC: { labelKo: '전체 공개', labelEn: 'PUBLIC' }
};

export const CORE_STORE_KEY = 'reading_atlas_exhibition_core_v1';
