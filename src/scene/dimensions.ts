/**
 * Verified architectural dimensions of the George Peabody Library (Baltimore, 1878, Edmund G. Lind).
 * All scene units are metres. The atrium is centred on the origin; +Z is the entrance end.
 *
 *  - Atrium floor → laylight: 61 ft (18.6 m)
 *  - Skylight span: 25 × 75 ft (7.6 × 22.9 m)
 *  - 5 cast-iron balcony tiers above the ground floor (= 6 stack levels)
 */
export const DIM = {
  /** Inner atrium half-width (widened to 12.8 m span → 6.4 m half, ~1:1.45 W:H) */
  halfW: 6.4,
  /** Inner atrium half-length (75 ft span → 11.45 m half) */
  halfL: 11.45,
  /** Floor to laylight */
  height: 18.6,
  /** Ground tier clear height to the first balcony slab underside */
  groundH: 4.2,
  /** Number of balcony tiers above ground */
  balconyTiers: 5,
  /** Height of each upper tier (floor to floor) */
  tierH: (18.6 - 4.2) / 5, // 2.88
  /** Balcony walkway width (atrium edge → shelf face) */
  galleryW: 1.9,
  /** Bookshelf carcass depth */
  shelfDepth: 0.48,
  /** Column centres along the long (X = ±halfW) sides */
  longColsZ: [-11.45, -7.633, -3.817, 0, 3.817, 7.633, 11.45],
  /** Extra column centres along the short (Z = ±halfL) ends (3 equal ~4.27 m bays) */
  endColsX: [-2.133, 2.133],
  /** Column shaft radius */
  colR: 0.215,
  /** Ceiling / skylight opening */
  skyHalfW: 4.2,
  skyHalfL: 9.6,
  /** Skylight glass plane height (recessed above the ceiling) */
  skyGlassY: 19.25
} as const;

export const OUTER_X = DIM.halfW + DIM.galleryW + DIM.shelfDepth; // 8.78
export const OUTER_Z = DIM.halfL + DIM.galleryW + DIM.shelfDepth; // 13.83

/** Shelf face planes (front of the bookshelves) */
export const SHELF_X = DIM.halfW + DIM.galleryW; // 8.30
export const SHELF_Z = DIM.halfL + DIM.galleryW; // 13.35

/** Floor level for tier index 0..5 (0 = ground) */
export function tierFloor(tier: number): number {
  return tier === 0 ? 0 : DIM.groundH + (tier - 1) * DIM.tierH;
}

/** Clear height inside a tier (floor → underside of next balcony slab / ceiling) */
export function tierClear(tier: number): number {
  return tier === 0 ? DIM.groundH - 0.3 : tier === 5 ? DIM.height - tierFloor(5) : DIM.tierH - 0.3;
}
