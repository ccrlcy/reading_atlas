import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { getFurnitureSpec } from '../library/FurnitureCatalog';
import type { FurniturePlacement, SpaceThemeId } from '../library/LibrarySpace';
import {
  makeArtworkMaterial,
  makeFabricMaterial,
  makePageMaterial,
  makeRoomRugMaterial,
  makeWoodMaterial,
  standardMat,
  type RoomStyleKind
} from '../building/BuildingMaterials';

/* ------------------------------------------------------------------ */
/* Theme palettes                                                      */
/* ------------------------------------------------------------------ */

interface ThemePalette {
  wood: string;
  woodDark: string;
  woodLight: string;
  fabric: string;
  fabricHi: string;
  fabricLo: string;
  fabricAlt: string;
  fabricAltHi: string;
  fabricAltLo: string;
  accent: string;
  brass: string;
  brassDark: string;
  emerald: string;
  leaf: string;
  leafLight: string;
  pot: string;
  soil: string;
  paper: string;
  ink: string;
  books: string[];
  rugKind: RoomStyleKind;
  glassGlow: string;
  lampGlow: string;
}

const THEME_PALETTES: Record<SpaceThemeId, ThemePalette> = {
  'classic-library': {
    wood: '#6B4A30',
    woodDark: '#3F2A1B',
    woodLight: '#C79A6C',
    fabric: '#20493A',
    fabricHi: '#9CC7AE',
    fabricLo: '#04140D',
    fabricAlt: '#E4D8C0',
    fabricAltHi: '#FFF8E8',
    fabricAltLo: '#8C7C62',
    accent: '#9A3F34',
    brass: '#B88A44',
    brassDark: '#7E5B28',
    emerald: '#1E4D3B',
    leaf: '#3E6B4A',
    leafLight: '#6B9A6F',
    pot: '#A86446',
    soil: '#3A2A20',
    paper: '#F3EAD8',
    ink: '#2B2722',
    books: ['#7C302B', '#1E4D3B', '#364D68', '#8C6A38', '#5C4234', '#A9895A', '#4F3B5C', '#2F5E52'],
    rugKind: 'classic',
    glassGlow: '#225943',
    lampGlow: '#FFD584'
  },
  'cozy-reading-room': {
    wood: '#A87C52',
    woodDark: '#775334',
    woodLight: '#E0BC90',
    fabric: '#6E8A76',
    fabricHi: '#C4D8C2',
    fabricLo: '#2E4634',
    fabricAlt: '#F4E8D2',
    fabricAltHi: '#FFFBF0',
    fabricAltLo: '#A8987C',
    accent: '#C06A4B',
    brass: '#C4994F',
    brassDark: '#8A6A32',
    emerald: '#2E6F56',
    leaf: '#56805A',
    leafLight: '#86B084',
    pot: '#B36C4B',
    soil: '#40301F',
    paper: '#F6EEDC',
    ink: '#33291F',
    books: ['#C06A4B', '#6E8A76', '#D9B77E', '#8C5A3C', '#4F6D7A', '#B98C5A', '#7A5C4A', '#3F6B58'],
    rugKind: 'cozy',
    glassGlow: '#3B7A5C',
    lampGlow: '#FFCD84'
  },
  'modern-study': {
    wood: '#4C433C',
    woodDark: '#282320',
    woodLight: '#9A8D7E',
    fabric: '#4F585E',
    fabricHi: '#AEBCC4',
    fabricLo: '#1C2226',
    fabricAlt: '#E7E1D7',
    fabricAltHi: '#FFFDF8',
    fabricAltLo: '#9A9388',
    accent: '#8E6A4E',
    brass: '#C49B52',
    brassDark: '#84672F',
    emerald: '#2A5A48',
    leaf: '#4B7358',
    leafLight: '#7BA083',
    pot: '#D8D2C6',
    soil: '#3A332B',
    paper: '#F5F2EC',
    ink: '#2B2824',
    books: ['#4F585E', '#8E6A4E', '#C9A25C', '#E7E1D7', '#34302D', '#6B7F84', '#A8A095', '#5A4A3E'],
    rugKind: 'modern',
    glassGlow: '#2A5A48',
    lampGlow: '#FFE0B0'
  }
};

/* ------------------------------------------------------------------ */
/* Shared cached materials per theme                                   */
/* ------------------------------------------------------------------ */

interface ThemeMaterials {
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodLight: THREE.MeshStandardMaterial;
  fabric: THREE.MeshStandardMaterial;
  fabricAlt: THREE.MeshStandardMaterial;
  accentFabric: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  brassDark: THREE.MeshStandardMaterial;
  darkLeather: THREE.MeshStandardMaterial;
  blotter: THREE.MeshStandardMaterial;
  glassShade: THREE.MeshStandardMaterial;
  warmGlow: THREE.MeshStandardMaterial;
  lampBulb: THREE.MeshStandardMaterial;
  leaf: THREE.MeshStandardMaterial;
  leafLight: THREE.MeshStandardMaterial;
  pot: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  paper: THREE.MeshStandardMaterial;
  ink: THREE.MeshStandardMaterial;
  ceramic: THREE.MeshStandardMaterial;
  bookMats: THREE.MeshStandardMaterial[];
  rug: THREE.MeshStandardMaterial;
  rugEdge: THREE.MeshStandardMaterial;
  artwork: THREE.MeshStandardMaterial;
  page: THREE.MeshStandardMaterial;
}

const materialsByTheme = new Map<SpaceThemeId, ThemeMaterials>();

function shared<T extends THREE.Material>(m: T): T {
  m.userData.sharedMaterial = true;
  return m;
}

function makeThemeMaterials(themeId: SpaceThemeId): ThemeMaterials {
  const hit = materialsByTheme.get(themeId);
  if (hit) return hit;
  const p = THEME_PALETTES[themeId] ?? THEME_PALETTES['classic-library'];
  const k = themeId;

  const wood = shared(makeWoodMaterial(`${k}-wood`, p.wood, p.woodDark, p.woodLight, 0.56));
  const woodDark = shared(makeWoodMaterial(`${k}-wooddark`, p.woodDark, '#120C08', p.wood, 0.66));
  const woodLight = shared(makeWoodMaterial(`${k}-woodlight`, p.woodLight, p.wood, '#F2D9B6', 0.6));
  const fabric = shared(makeFabricMaterial(`${k}-fabric`, p.fabric, p.fabricHi, p.fabricLo, 0.92));
  const fabricAlt = shared(makeFabricMaterial(`${k}-fabricalt`, p.fabricAlt, p.fabricAltHi, p.fabricAltLo, 0.9));
  const accentFabric = shared(makeFabricMaterial(`${k}-accent`, p.accent, p.fabricAltHi, p.woodDark, 0.9));
  const brass = shared(standardMat(p.brass, 0.32, 0.85));
  const brassDark = shared(standardMat(p.brassDark, 0.42, 0.78));
  const darkLeather = shared(standardMat(p.woodDark, 0.55, 0.05));
  const blotter = shared(standardMat(p.emerald, 0.5, 0.04));
  const glassShade = shared(
    standardMat(p.emerald, 0.22, 0.12, {
      emissive: new THREE.Color(p.glassGlow),
      emissiveIntensity: 0.42
    })
  );
  const warmGlow = shared(
    standardMat('#FFEFD2', 0.6, 0.0, {
      emissive: new THREE.Color(p.lampGlow),
      emissiveIntensity: 0.58,
      side: THREE.DoubleSide
    })
  );
  const lampBulb = shared(
    standardMat('#FFEFD6', 0.35, 0.0, {
      emissive: new THREE.Color(p.lampGlow),
      emissiveIntensity: 1.3
    })
  );
  const leaf = shared(makeWoodMaterial(`${k}-leaf`, p.leaf, '#1F3A26', p.leafLight, 0.72));
  const leafLight = shared(makeWoodMaterial(`${k}-leaflight`, p.leafLight, p.leaf, '#B9D4A8', 0.7));
  const pot = shared(standardMat(p.pot, 0.82, 0.03));
  const soil = shared(standardMat(p.soil, 0.96, 0.0));
  const paper = shared(standardMat(p.paper, 0.9, 0.0));
  const ink = shared(standardMat(p.ink, 0.6, 0.1));
  const ceramic = shared(standardMat(p.fabricAlt, 0.35, 0.05));
  const page = shared(makePageMaterial());
  const bookMats = p.books.map((c) => shared(standardMat(c, 0.78, 0.04)));
  const rug = shared(makeRoomRugMaterial(p.rugKind));
  const rugEdge = shared(standardMat(themeId === 'modern-study' ? '#4A453F' : p.rugKind === 'cozy' ? '#8E543D' : '#173D2F', 0.96, 0.0));
  const artwork = shared(makeArtworkMaterial(p.rugKind));

  const bundle: ThemeMaterials = {
    wood,
    woodDark,
    woodLight,
    fabric,
    fabricAlt,
    accentFabric,
    brass,
    brassDark,
    darkLeather,
    blotter,
    glassShade,
    warmGlow,
    lampBulb,
    leaf,
    leafLight,
    pot,
    soil,
    paper,
    ink,
    ceramic,
    bookMats,
    rug,
    rugEdge,
    artwork,
    page
  };
  materialsByTheme.set(themeId, bundle);
  return bundle;
}

/* ------------------------------------------------------------------ */
/* Geometry helpers                                                    */
/* ------------------------------------------------------------------ */

interface MeshOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  cast?: boolean;
  recv?: boolean;
}

function place(
  parent: THREE.Object3D,
  mesh: THREE.Mesh,
  x: number,
  y: number,
  z: number,
  opts: MeshOpts = {}
): THREE.Mesh {
  mesh.position.set(x, y, z);
  if (opts.rx) mesh.rotation.x = opts.rx;
  if (opts.ry) mesh.rotation.y = opts.ry;
  if (opts.rz) mesh.rotation.z = opts.rz;
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = opts.recv !== false;
  parent.add(mesh);
  return mesh;
}

function box(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: MeshOpts = {}
): THREE.Mesh {
  return place(parent, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material), x, y, z, opts);
}

function rbox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  radius: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: MeshOpts = {}
): THREE.Mesh {
  const r = Math.min(radius, Math.min(w, h, d) / 2 - 0.001);
  const geo = new RoundedBoxGeometry(w, h, d, 3, Math.max(0.004, r));
  return place(parent, new THREE.Mesh(geo, material), x, y, z, opts);
}

function cyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: MeshOpts & { open?: boolean } = {}
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1, opts.open === true);
  return place(parent, new THREE.Mesh(geo, material), x, y, z, opts);
}

function sphere(
  parent: THREE.Object3D,
  r: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: MeshOpts & { scale?: [number, number, number] } = {}
): THREE.Mesh {
  const mesh = place(parent, new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), material), x, y, z, opts);
  if (opts.scale) mesh.scale.set(...opts.scale);
  return mesh;
}

function torus(
  parent: THREE.Object3D,
  r: number,
  tube: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  opts: MeshOpts & { arc?: number } = {}
): THREE.Mesh {
  const geo = new THREE.TorusGeometry(r, tube, 8, 26, opts.arc ?? Math.PI * 2);
  return place(parent, new THREE.Mesh(geo, material), x, y, z, opts);
}

const UP = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();

/** Thin rod/cylinder between two points (lamp arms, plant stems, stretchers). */
function rod(
  parent: THREE.Object3D,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radius: number,
  material: THREE.Material,
  opts: { cast?: boolean; seg?: number } = {}
): THREE.Mesh {
  tmpDir.set(bx - ax, by - ay, bz - az);
  const len = tmpDir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, opts.seg ?? 8);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  mesh.quaternion.setFromUnitVectors(UP, tmpDir.clone().normalize());
  mesh.castShadow = opts.cast !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Piece builders                                                      */
/* ------------------------------------------------------------------ */

function buildBookshelf(m: ThemeMaterials, seedBase: number): THREE.Group {
  const g = new THREE.Group();

  // Carcass
  box(g, 1.46, 2.0, 0.028, 0, 1.06, -0.19, m.woodDark);
  box(g, 0.07, 2.06, 0.42, -0.71, 1.05, 0, m.wood);
  box(g, 0.07, 2.06, 0.42, 0.71, 1.05, 0, m.wood);
  // Plinth + cap
  box(g, 1.54, 0.12, 0.44, 0, 0.06, 0, m.woodDark);
  box(g, 1.5, 0.03, 0.44, 0, 0.125, 0, m.wood);
  // Crown cornice (two stepped moldings)
  box(g, 1.56, 0.07, 0.46, 0, 2.1, 0, m.wood);
  box(g, 1.5, 0.045, 0.44, 0, 2.04, 0, m.woodDark);
  // Brass corner accents on the cornice
  for (const sx of [-0.74, 0.74]) {
    box(g, 0.03, 0.07, 0.45, sx, 2.1, 0, m.brass);
  }

  // Shelves
  const shelfYs = [0.16, 0.6, 1.04, 1.48, 1.88];
  for (const sy of shelfYs) {
    box(g, 1.38, 0.035, 0.38, 0, sy, 0, m.wood);
    box(g, 1.38, 0.022, 0.02, 0, sy + 0.006, 0.185, m.woodDark);
  }

  // Book rows (4 rows) with varied heights, thicknesses, spine bands and brass bookends
  const bookColors = m.bookMats;
  const rows: Array<{ y: number; seed: number }> = [
    { y: shelfYs[0], seed: seedBase + 3 },
    { y: shelfYs[1], seed: seedBase + 17 },
    { y: shelfYs[2], seed: seedBase + 41 },
    { y: shelfYs[3], seed: seedBase + 73 }
  ];
  for (const row of rows) {
    const rand = prng(row.seed);
    const baseY = row.y + 0.0175;
    let x = -0.6;
    let count = 0;
    while (x < 0.52 && count < 12) {
      if (rand() < 0.07 && count > 0) {
        x += 0.035 + rand() * 0.04;
        continue;
      }
      const w = 0.028 + rand() * 0.03;
      const h = 0.2 + rand() * 0.115;
      const d = 0.19 + rand() * 0.045;
      const mat = bookColors[Math.floor(rand() * bookColors.length)];
      const lean = rand() < 0.1 ? (rand() - 0.5) * 0.14 : 0;
      const z = 0.015 + (rand() - 0.5) * 0.025;
      box(g, w, h, d, x + w / 2, baseY + h / 2, z, mat, { rz: lean, cast: false });
      if (rand() < 0.34) {
        box(g, w + 0.005, 0.012, d * 0.97, x + w / 2, baseY + h - 0.04, z, m.brass, {
          rz: lean,
          cast: false
        });
      }
      x += w + 0.006;
      count++;
    }
    // Brass bookends flanking the row
    for (const side of [-1, 1]) {
      const bx = side * 0.625;
      box(g, 0.012, 0.17, 0.18, bx, baseY + 0.085, 0.015, m.brass, { cast: false });
      box(g, 0.11, 0.012, 0.18, bx - side * 0.055, baseY + 0.006, 0.015, m.brass, { cast: false });
    }
  }

  // Top shelf decor: stacked books, brass armillary orb, small vase
  const topY = shelfYs[4] + 0.0175;
  box(g, 0.26, 0.045, 0.19, -0.4, topY + 0.0225, 0, m.bookMats[1], { ry: 0.06, cast: false });
  box(g, 0.22, 0.04, 0.16, -0.4, topY + 0.065, 0, m.bookMats[3], { ry: 0.14, cast: false });
  cyl(g, 0.06, 0.07, 0.02, 14, 0.36, topY + 0.01, 0, m.brass);
  cyl(g, 0.012, 0.012, 0.05, 8, 0.36, topY + 0.04, 0, m.brass);
  sphere(g, 0.075, 0.36, topY + 0.135, 0, m.brass, { cast: true });
  torus(g, 0.098, 0.008, 0.36, topY + 0.135, 0, m.brass, { rx: 0.6 });
  // Small ceramic vase
  cyl(g, 0.035, 0.05, 0.09, 14, 0.06, topY + 0.045, 0.02, m.ceramic);
  cyl(g, 0.022, 0.03, 0.03, 12, 0.06, topY + 0.1, 0.02, m.ceramic);

  return g;
}

function buildDesk(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  // Top + edge band
  box(g, 1.44, 0.05, 0.76, 0, 0.735, 0, m.wood);
  box(g, 1.46, 0.018, 0.78, 0, 0.708, 0, m.woodDark);
  // Apron
  box(g, 1.3, 0.13, 0.035, 0, 0.635, 0.335, m.woodDark);
  box(g, 1.3, 0.13, 0.035, 0, 0.635, -0.335, m.woodDark);
  box(g, 0.035, 0.13, 0.64, -0.65, 0.635, 0, m.woodDark);
  box(g, 0.035, 0.13, 0.64, 0.65, 0.635, 0, m.woodDark);
  // Center drawer with brass pull
  box(g, 0.54, 0.125, 0.02, 0, 0.635, 0.352, m.wood);
  box(g, 0.44, 0.095, 0.02, 0, 0.635, 0.362, m.woodLight);
  sphere(g, 0.02, 0, 0.635, 0.382, m.brass);
  // Legs + brass foot caps
  for (const lx of [-0.62, 0.62]) {
    for (const lz of [-0.29, 0.29]) {
      box(g, 0.06, 0.64, 0.06, lx, 0.33, lz, m.woodDark);
      box(g, 0.074, 0.035, 0.074, lx, 0.0175, lz, m.brass);
    }
  }
  // Side stretcher bars
  rod(g, -0.62, 0.2, -0.29, -0.62, 0.2, 0.29, 0.012, m.woodDark, { cast: false });
  rod(g, 0.62, 0.2, -0.29, 0.62, 0.2, 0.29, 0.012, m.woodDark, { cast: false });

  // Leather blotter with brass corners
  box(g, 1.04, 0.008, 0.46, 0.02, 0.764, 0.06, m.blotter, { cast: false });
  for (const bx of [-0.5, 0.54]) {
    for (const bz of [-0.17, 0.29]) {
      box(g, 0.05, 0.012, 0.05, bx, 0.766, bz, m.brass, { cast: false });
    }
  }

  // Open notebook + leather cover
  box(g, 0.38, 0.012, 0.27, -0.24, 0.775, 0.08, m.darkLeather, { ry: 0.1, cast: false });
  box(g, 0.17, 0.014, 0.24, -0.325, 0.786, 0.08, m.page, { ry: 0.1, rz: 0.045, cast: false });
  box(g, 0.17, 0.014, 0.24, -0.155, 0.786, 0.08, m.page, { ry: 0.1, rz: -0.045, cast: false });

  // Brass pen tray + pen + inkwell
  box(g, 0.17, 0.012, 0.06, 0.4, 0.772, 0.22, m.brass, { ry: -0.2, cast: false });
  rod(g, 0.33, 0.782, 0.235, 0.47, 0.782, 0.212, 0.008, m.ink, { cast: false });
  cyl(g, 0.02, 0.026, 0.05, 12, 0.48, 0.79, -0.12, m.ink);
  cyl(g, 0.014, 0.014, 0.008, 10, 0.48, 0.818, -0.12, m.brass);

  // Brass desk lamp with emerald glass shade
  cyl(g, 0.062, 0.072, 0.02, 18, 0.52, 0.77, -0.24, m.brass);
  cyl(g, 0.04, 0.05, 0.02, 14, 0.52, 0.786, -0.24, m.brassDark);
  cyl(g, 0.011, 0.013, 0.24, 10, 0.52, 0.9, -0.24, m.brass);
  sphere(g, 0.026, 0.52, 1.01, -0.24, m.brass);
  rod(g, 0.52, 1.01, -0.24, 0.55, 1.0, -0.16, 0.009, m.brass, { cast: false });
  cyl(g, 0.032, 0.09, 0.085, 18, 0.56, 0.955, -0.14, m.glassShade, { rx: 0.22, rz: 0.32, open: true });
  sphere(g, 0.03, 0.56, 0.93, -0.135, m.lampBulb, { cast: false });

  return g;
}

function buildReadingChair(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  rbox(g, 0.72, 0.15, 0.7, 0.05, 0, 0.36, 0, m.fabric);
  rbox(g, 0.6, 0.1, 0.56, 0.045, 0, 0.455, 0.04, m.fabricAlt);
  // Piping seam on seat cushion
  box(g, 0.58, 0.012, 0.02, 0, 0.5, 0.3, m.fabricAlt);
  // Backrest + lumbar cushion + accent pillow
  rbox(g, 0.72, 0.62, 0.15, 0.06, 0, 0.74, -0.31, m.fabric, { rx: -0.1 });
  rbox(g, 0.56, 0.4, 0.09, 0.04, 0, 0.72, -0.215, m.fabricAlt, { rx: -0.1 });
  rbox(g, 0.34, 0.28, 0.1, 0.05, 0, 0.7, -0.15, m.accentFabric, { rx: -0.12, rz: 0.04 });
  // Arms + rolled arm tops
  for (const sx of [-1, 1]) {
    rbox(g, 0.13, 0.28, 0.7, 0.05, sx * 0.345, 0.5, 0, m.fabric);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.7, 16), m.fabric);
    place(g, roll, sx * 0.345, 0.59, 0, { rx: Math.PI / 2 });
  }
  // Brass tapered legs
  for (const lx of [-0.28, 0.28]) {
    for (const lz of [-0.27, 0.27]) {
      cyl(g, 0.03, 0.019, 0.19, 12, lx, 0.1, lz, m.brass);
      cyl(g, 0.024, 0.024, 0.014, 12, lx, 0.007, lz, m.brassDark, { cast: false });
    }
  }
  return g;
}

function buildChair(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  box(g, 0.46, 0.04, 0.46, 0, 0.44, 0, m.wood);
  rbox(g, 0.42, 0.055, 0.42, 0.022, 0, 0.482, 0, m.fabricAlt);
  for (const lx of [-0.19, 0.19]) {
    for (const lz of [-0.19, 0.19]) {
      cyl(g, 0.023, 0.015, 0.42, 10, lx, 0.21, lz, m.woodDark);
    }
  }
  // Brass stretchers
  rod(g, -0.19, 0.17, 0.19, 0.19, 0.17, 0.19, 0.008, m.brass, { cast: false });
  rod(g, -0.19, 0.17, -0.19, -0.19, 0.17, 0.19, 0.008, m.brass, { cast: false });
  rod(g, 0.19, 0.17, -0.19, 0.19, 0.17, 0.19, 0.008, m.brass, { cast: false });
  // Back stiles, crest rail, slat + padded panel
  for (const sx of [-0.195, 0.195]) {
    box(g, 0.045, 0.46, 0.045, sx, 0.67, -0.21, m.wood);
  }
  box(g, 0.46, 0.11, 0.05, 0, 0.86, -0.21, m.wood);
  box(g, 0.34, 0.22, 0.025, 0, 0.665, -0.205, m.woodDark);
  rbox(g, 0.3, 0.18, 0.032, 0.014, 0, 0.665, -0.186, m.fabricAlt);
  sphere(g, 0.018, -0.195, 0.92, -0.21, m.brass);
  sphere(g, 0.018, 0.195, 0.92, -0.21, m.brass);
  return g;
}

function buildSofa(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  rbox(g, 1.8, 0.24, 0.82, 0.06, 0, 0.27, 0, m.fabric);
  rbox(g, 1.8, 0.5, 0.2, 0.07, 0, 0.63, -0.32, m.fabric);
  // Back cushions
  for (const sx of [-0.42, 0.42]) {
    rbox(g, 0.78, 0.4, 0.12, 0.05, sx, 0.66, -0.19, m.fabric, { rx: -0.14 });
  }
  // Arms + rolls
  for (const sx of [-1, 1]) {
    rbox(g, 0.16, 0.36, 0.8, 0.06, sx * 0.82, 0.47, 0, m.fabric);
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.8, 16), m.fabric);
    place(g, roll, sx * 0.82, 0.63, 0, { rx: Math.PI / 2 });
  }
  // Seat cushions
  for (const sx of [-0.4, 0.4]) {
    rbox(g, 0.78, 0.12, 0.6, 0.05, sx, 0.43, 0.07, m.fabricAlt);
  }
  // Throw pillows
  rbox(g, 0.34, 0.34, 0.11, 0.05, -0.6, 0.58, -0.08, m.accentFabric, { rz: 0.22, ry: 0.12, rx: -0.12 });
  rbox(g, 0.34, 0.34, 0.11, 0.05, 0.6, 0.58, -0.08, m.accentFabric, { rz: -0.2, ry: -0.12, rx: -0.12 });
  // Brass legs
  for (const lx of [-0.78, 0.78]) {
    for (const lz of [-0.31, 0.31]) {
      cyl(g, 0.03, 0.019, 0.15, 12, lx, 0.075, lz, m.brass);
    }
  }
  return g;
}

function buildSideTable(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  cyl(g, 0.21, 0.23, 0.035, 22, 0, 0.018, 0, m.woodDark);
  cyl(g, 0.05, 0.068, 0.13, 14, 0, 0.1, 0, m.woodDark);
  sphere(g, 0.062, 0, 0.195, 0, m.woodDark);
  cyl(g, 0.04, 0.052, 0.26, 14, 0, 0.34, 0, m.woodDark);
  cyl(g, 0.31, 0.31, 0.04, 26, 0, 0.53, 0, m.wood);
  torus(g, 0.308, 0.012, 0, 0.542, 0, m.brass, { rx: Math.PI / 2 });
  // Saucer + teacup
  cyl(g, 0.075, 0.06, 0.01, 18, 0.09, 0.555, 0.05, m.ceramic);
  cyl(g, 0.045, 0.034, 0.065, 16, 0.09, 0.59, 0.05, m.ceramic);
  torus(g, 0.024, 0.007, 0.142, 0.592, 0.05, m.ceramic, { ry: Math.PI / 2 });
  cyl(g, 0.037, 0.037, 0.006, 14, 0.09, 0.618, 0.05, m.ink, { cast: false });
  // Closed book
  box(g, 0.22, 0.032, 0.15, -0.11, 0.566, -0.05, m.bookMats[1], { ry: 0.32 });
  box(g, 0.2, 0.02, 0.134, -0.104, 0.566, -0.043, m.paper, { ry: 0.32, cast: false });
  return g;
}

function buildTableLamp(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  cyl(g, 0.11, 0.13, 0.035, 20, 0, 0.018, 0, m.brass);
  cyl(g, 0.072, 0.09, 0.03, 16, 0, 0.05, 0, m.brassDark);
  cyl(g, 0.019, 0.026, 0.34, 12, 0, 0.24, 0, m.brass);
  sphere(g, 0.036, 0, 0.2, 0, m.brass);
  cyl(g, 0.014, 0.02, 0.05, 10, 0, 0.43, 0, m.brassDark);
  // Emerald glass shade + inner warm bulb
  cyl(g, 0.1, 0.16, 0.17, 22, 0, 0.52, 0, m.glassShade, { open: true });
  sphere(g, 0.04, 0, 0.5, 0, m.lampBulb, { cast: false });
  torus(g, 0.1, 0.008, 0, 0.605, 0, m.brass, { rx: Math.PI / 2 });
  torus(g, 0.16, 0.008, 0, 0.435, 0, m.brass, { rx: Math.PI / 2 });
  return g;
}

function buildFloorLamp(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  cyl(g, 0.18, 0.2, 0.04, 24, 0, 0.02, 0, m.brass);
  cyl(g, 0.06, 0.115, 0.07, 18, 0, 0.06, 0, m.brassDark);
  cyl(g, 0.02, 0.028, 1.32, 12, 0, 0.76, 0, m.brass);
  sphere(g, 0.04, 0, 0.72, 0, m.brass);
  // Linen shade with warm glow
  cyl(g, 0.155, 0.215, 0.28, 24, 0, 1.54, 0, m.warmGlow, { open: true });
  sphere(g, 0.045, 0, 1.51, 0, m.lampBulb, { cast: false });
  cyl(g, 0.045, 0.052, 0.03, 12, 0, 1.695, 0, m.brass);
  torus(g, 0.155, 0.008, 0, 1.68, 0, m.brass, { rx: Math.PI / 2 });
  torus(g, 0.215, 0.008, 0, 1.4, 0, m.brass, { rx: Math.PI / 2 });
  return g;
}

function buildPlant(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  cyl(g, 0.145, 0.155, 0.02, 18, 0, 0.01, 0, m.woodDark);
  cyl(g, 0.16, 0.115, 0.28, 20, 0, 0.155, 0, m.pot);
  cyl(g, 0.178, 0.178, 0.055, 20, 0, 0.3, 0, m.pot);
  cyl(g, 0.152, 0.152, 0.02, 18, 0, 0.318, 0, m.soil);

  // Upright broad leaves from the crown
  const upright: Array<[number, number, number, number, number]> = [
    [0, 0.72, 0.02, 0.0, 0.22],
    [-0.09, 0.68, 0.05, 0.35, 0.2],
    [0.1, 0.68, -0.02, -0.32, 0.2],
    [0.02, 0.66, -0.09, 0.25, 0.19],
    [-0.03, 0.66, 0.1, -0.22, 0.18],
    [0.12, 0.6, 0.08, -0.45, 0.17],
    [-0.13, 0.6, -0.06, 0.5, 0.17]
  ];
  upright.forEach(([lx, ly, lz, rz, len], i) => {
    const mat = i % 2 === 0 ? m.leaf : m.leafLight;
    rod(g, lx * 0.3, 0.33, lz * 0.3, lx, ly - len * 0.35, lz, 0.012, m.leaf, { cast: false });
    sphere(g, 1, lx, ly, lz, mat, {
      rx: -0.35 + (i % 3) * 0.2,
      rz,
      cast: true,
      scale: [0.085, 0.02, len]
    });
  });

  // Arching stems with drooping leaves
  const arching: Array<[number, number, number, number, number]> = [
    [0.26, 0.94, 0.12, 0.28, 0.15],
    [-0.28, 0.9, 0.14, -0.26, 0.14],
    [0.2, 0.86, -0.24, 0.22, 0.15],
    [-0.22, 0.88, -0.22, -0.24, 0.14],
    [0.05, 1.06, 0.12, 0.05, 0.13],
    [-0.08, 1.04, -0.08, -0.06, 0.13]
  ];
  arching.forEach(([lx, ly, lz, rz, len], i) => {
    rod(g, 0, 0.33, 0, lx * 0.72, ly - 0.06, lz * 0.72, 0.009, m.leaf, { cast: false });
    sphere(g, 1, lx, ly, lz, i % 2 === 0 ? m.leafLight : m.leaf, {
      rx: 0.5,
      rz: rz * 0.8,
      cast: true,
      scale: [0.07, 0.018, len]
    });
  });

  return g;
}

function buildRug(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();
  const edge = m.rugEdge;
  const geo = new THREE.BoxGeometry(2.58, 0.022, 1.78);
  const mesh = new THREE.Mesh(geo, [edge, edge, m.rug, edge, edge, edge]);
  mesh.position.y = 0.011;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  g.add(mesh);
  return g;
}

function buildFrame(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  for (const side of [-1, 1]) {
    const leg = box(g, 0.045, 1.36, 0.045, side * 0.2, 0.65, 0.04, m.wood, { rx: -0.12, rz: side * 0.06 });
    leg.castShadow = true;
  }
  box(g, 0.045, 1.24, 0.045, 0, 0.58, -0.14, m.woodDark, { rx: 0.26 });
  box(g, 0.54, 0.035, 0.045, 0, 0.44, 0.02, m.woodDark);
  box(g, 0.6, 0.035, 0.1, 0, 0.56, 0.075, m.wood);
  box(g, 0.56, 0.68, 0.035, 0, 0.97, 0.085, m.wood);
  box(g, 0.5, 0.62, 0.02, 0, 0.97, 0.094, m.fabricAlt);
  box(g, 0.43, 0.53, 0.014, 0, 0.97, 0.102, m.brass);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), m.artwork);
  place(g, art, 0, 0.97, 0.111, { cast: false });
  // Brass corner brackets on the frame
  for (const sx of [-0.255, 0.255]) {
    for (const sy of [0.685, 1.255]) {
      box(g, 0.08, 0.055, 0.04, sx, sy, 0.09, m.brass, { cast: false });
    }
  }
  return g;
}

function buildOrnament(m: ThemeMaterials): THREE.Group {
  const g = new THREE.Group();

  box(g, 0.42, 0.06, 0.42, 0, 0.03, 0, m.woodDark);
  box(g, 0.34, 0.42, 0.34, 0, 0.27, 0, m.wood);
  box(g, 0.4, 0.05, 0.4, 0, 0.505, 0, m.wood);
  box(g, 0.36, 0.022, 0.36, 0, 0.54, 0, m.brass);
  cyl(g, 0.07, 0.095, 0.045, 16, 0, 0.575, 0, m.brass);
  cyl(g, 0.018, 0.018, 0.05, 10, 0, 0.615, 0, m.brassDark);
  // Armillary sphere: globe + three tilted brass rings + axis rod
  sphere(g, 0.125, 0, 0.75, 0, m.ceramic);
  torus(g, 0.152, 0.01, 0, 0.75, 0, m.brass, { rx: 0.5 });
  torus(g, 0.152, 0.009, 0, 0.75, 0, m.brass, { rx: 1.35, ry: 0.55 });
  torus(g, 0.152, 0.009, 0, 0.75, 0, m.brass, { rx: Math.PI / 2, ry: 0.2 });
  rod(g, 0.06, 0.885, 0.03, -0.06, 0.615, -0.03, 0.008, m.brass, { cast: false });
  sphere(g, 0.018, 0.06, 0.885, 0.03, m.brass);
  sphere(g, 0.018, -0.06, 0.615, -0.03, m.brass);
  return g;
}

/* ------------------------------------------------------------------ */
/* Public factory                                                      */
/* ------------------------------------------------------------------ */

export function createPersonalFurnitureMesh(
  placement: FurniturePlacement,
  themeId: SpaceThemeId
): THREE.Group {
  const m = makeThemeMaterials(themeId);
  const seedBase = Array.from(placement.id).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  let group: THREE.Group;
  switch (placement.furnitureType) {
    case 'bookshelf':
      group = buildBookshelf(m, seedBase);
      break;
    case 'desk':
      group = buildDesk(m);
      break;
    case 'reading-chair':
      group = buildReadingChair(m);
      break;
    case 'chair':
      group = buildChair(m);
      break;
    case 'sofa':
      group = buildSofa(m);
      break;
    case 'side-table':
      group = buildSideTable(m);
      break;
    case 'table-lamp':
      group = buildTableLamp(m);
      break;
    case 'floor-lamp':
      group = buildFloorLamp(m);
      break;
    case 'plant':
      group = buildPlant(m);
      break;
    case 'rug':
      group = buildRug(m);
      break;
    case 'frame':
      group = buildFrame(m);
      break;
    case 'ornament':
      group = buildOrnament(m);
      break;
  }

  group.name = `furniture_${placement.id}`;
  group.position.set(placement.positionX, placement.positionY, placement.positionZ);
  group.rotation.y = placement.rotationY;
  group.scale.set(placement.scaleX, placement.scaleY, placement.scaleZ);

  group.userData.placementId = placement.id;
  group.traverse((child) => {
    child.userData.placementId = placement.id;
  });

  return group;
}

export function createSelectionRing(placement: FurniturePlacement): THREE.Mesh {
  const spec = getFurnitureSpec(placement.furnitureType);
  const w = spec.width * placement.scaleX + 0.18;
  const d = spec.depth * placement.scaleZ + 0.18;
  const geo = new THREE.RingGeometry(0.46, 0.52, 32);
  geo.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color: '#1e4d3b',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(placement.positionX, 0.032, placement.positionZ);
  mesh.rotation.y = placement.rotationY;
  mesh.scale.set(w, 1, d);
  return mesh;
}
