import type { LibrarySpace, SpaceVisibility } from './LibrarySpace';

export interface VisibilityMeta {
  id: SpaceVisibility;
  label: string;
  labelKo: string;
  badgeKo: string;
  descriptionKo: string;
}

export const VISIBILITY_META: Record<SpaceVisibility, VisibilityMeta> = {
  PRIVATE: {
    id: 'PRIVATE',
    label: 'Private',
    labelKo: '비공개',
    badgeKo: '비공개',
    descriptionKo: '소유자 본인만 입장하고 편집할 수 있습니다. (프로토타입 로컬 저장)'
  },
  VISITORS: {
    id: 'VISITORS',
    label: 'Visitors',
    labelKo: '방문자 허용',
    badgeKo: '방문자',
    descriptionKo: '방문 허용된 이용자만 열람할 수 있습니다. (서버 인증 연동 예정)'
  },
  PUBLIC: {
    id: 'PUBLIC',
    label: 'Public',
    labelKo: '전체 공개',
    badgeKo: '공개',
    descriptionKo: '누구나 이 공간을 방문해 둘러볼 수 있습니다. (서버 인증 연동 예정)'
  }
};

export function getVisibilityMeta(visibility: SpaceVisibility): VisibilityMeta {
  return VISIBILITY_META[visibility] ?? VISIBILITY_META.PRIVATE;
}

/**
 * Client-side prototype permission checks.
 * TODO: Enforce ownership, visitor allowlists, and public visibility on Cloudflare Workers + D1 API.
 */
export function canViewSpace(space: LibrarySpace, viewerId: string): boolean {
  if (space.ownerId === viewerId) return true;
  if (space.visibility === 'PUBLIC') return true;
  if (space.visibility === 'VISITORS') {
    // TODO: Check server-side visitor allowlist once authentication is implemented
    return true;
  }
  return false;
}

export function canEditSpace(space: LibrarySpace, viewerId: string): boolean {
  // TODO: Verify authenticated session token against space.ownerId on the server
  return space.ownerId === viewerId;
}
