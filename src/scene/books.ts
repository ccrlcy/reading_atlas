import * as THREE from 'three';
import { DIM, SHELF_X, SHELF_Z, tierFloor } from './dimensions';
import { boxFromBounds, makeInstanced, mat4, UNIT_BOX } from './geometry-utils';
import type { MaterialSet } from './materials';
import { mulberry32 } from './textures';

type Wall = {
  kind: 'long' | 'end';
  side: number; // +1 | -1
  runMin: number;
  runMax: number;
  comps: number;
};

const WALLS: Wall[] = [
  { kind: 'long', side: 1, runMin: -SHELF_Z, runMax: SHELF_Z, comps: 23 },
  { kind: 'long', side: -1, runMin: -SHELF_Z, runMax: SHELF_Z, comps: 23 },
  { kind: 'end', side: 1, runMin: -SHELF_X, runMax: SHELF_X, comps: 14 },
  { kind: 'end', side: -1, runMin: -SHELF_X, runMax: SHELF_X, comps: 14 }
];

function shelfUnitHeight(tier: number): number {
  if (tier === 0) return 3.55;
  if (tier === DIM.balconyTiers) return 2.66;
  return 2.55;
}

export interface BooksResult {
  group: THREE.Group;
  bookMesh: THREE.InstancedMesh;
  bookCount: number;
}

export function buildBookshelves(mats: MaterialSet): BooksResult {
  const group = new THREE.Group();
  group.name = 'bookshelves';
  const rng = mulberry32(18780123);

  const woodMats: THREE.Matrix4[] = [];
  const bookMatrices: THREE.Matrix4[] = [];
  const bookColors: THREE.Color[] = [];

  // --- binding palette ---------------------------------------------------
  const palette: { color: THREE.Color; w: number }[] = (
    [
      ['#2f4a35', 12],
      ['#1f3a2b', 8],
      ['#6b2523', 11],
      ['#7d2f2a', 7],
      ['#21304d', 11],
      ['#2c3f5e', 6],
      ['#4b3322', 10],
      ['#5e4228', 8],
      ['#a67c3d', 5],
      ['#c9b28a', 5],
      ['#d8cdb4', 3],
      ['#211d1a', 8],
      ['#3d2b3f', 4],
      ['#2d4b4a', 4],
      ['#8a5a2c', 5]
    ] as [string, number][]
  ).map(([hex, w]) => ({ color: new THREE.Color(hex), w }));
  const totalW = palette.reduce((s, p) => s + p.w, 0);
  const pickColor = (): THREE.Color => {
    let r = rng() * totalW;
    for (const p of palette) {
      r -= p.w;
      if (r <= 0) return p.color.clone();
    }
    return palette[0].color.clone();
  };

  const ROT_LONG_RIGHT = Math.PI / 2;
  const ROT_LONG_LEFT = -Math.PI / 2;
  const ROT_END_NEAR = 0;
  const ROT_END_FAR = Math.PI;

  const DEPTH = 0.46;

  for (let tier = 0; tier <= DIM.balconyTiers; tier++) {
    const yB = tierFloor(tier);
    const unitH = shelfUnitHeight(tier);
    const plinthH = 0.16;
    const corniceH = 0.16;
    const rows = tier === 0 ? 7 : 5;
    const innerH = unitH - plinthH - corniceH;
    const rowH = innerH / rows;

    for (const wall of WALLS) {
      const isLong = wall.kind === 'long';
      const side = wall.side;
      const sMin = wall.runMin;
      const sMax = wall.runMax;
      const compW = (sMax - sMin) / wall.comps;

      const isPortalWall = tier === 0 && wall.kind === 'end' && side === -1;

      // ---- helpers: world-space extents for an along-wall run + depth ---
      const alongBox = (
        s0: number,
        s1: number,
        y0: number,
        y1: number,
        d0: number,
        d1: number
      ): THREE.Matrix4 => {
        const a0 = Math.min(s0, s1);
        const a1 = Math.max(s0, s1);
        if (isLong) {
          const xa = side * (SHELF_X + d0);
          const xb = side * (SHELF_X + d1);
          return boxFromBounds(Math.min(xa, xb), y0, a0, Math.max(xa, xb), y1, a1);
        }
        const za = side * (SHELF_Z + d0);
        const zb = side * (SHELF_Z + d1);
        return boxFromBounds(a0, y0, Math.min(za, zb), a1, y1, Math.max(za, zb));
      };

      // ---- plinth, back panel, cornice ----------------------------------
      woodMats.push(alongBox(sMin, sMax, yB, yB + plinthH, -0.02, DEPTH + 0.02));
      woodMats.push(alongBox(sMin, sMax, yB + plinthH, yB + unitH - corniceH, DEPTH - 0.05, DEPTH));
      woodMats.push(alongBox(sMin, sMax, yB + unitH - corniceH, yB + unitH, -0.04, DEPTH + 0.05));

      // ---- shelf boards + vertical dividers ------------------------------
      const shelfY0 = yB + plinthH;
      for (let r = 0; r <= rows; r++) {
        const top = shelfY0 + r * rowH;
        woodMats.push(alongBox(sMin, sMax, top - 0.04, top, 0.02, DEPTH - 0.03));
      }
      for (let c = 0; c <= wall.comps; c++) {
        const s = sMin + c * compW;
        woodMats.push(alongBox(s - 0.018, s + 0.018, shelfY0, yB + unitH - corniceH, 0.02, DEPTH - 0.02));
      }

      // ---- books ----------------------------------------------------------
      for (let r = 0; r < rows; r++) {
        const boardTop = shelfY0 + r * rowH;
        for (let c = 0; c < wall.comps; c++) {
          if (isPortalWall && (c === 4 || c === 5)) continue;
          const cs = sMin + c * compW + 0.045;
          const ce = sMin + (c + 1) * compW - 0.045;

          let cursor = cs + rng() * 0.05 + (rng() < 0.18 ? rng() * 0.22 : 0);
          if (rng() < 0.06) cursor += 0.15 + rng() * 0.3;

          // occasional matching bindings (sets / encyclopaedias)
          let setLeft = 0;
          let setColor = new THREE.Color('#333333');
          let setH = 0.28;
          let setT = 0.05;

          while (cursor < ce - 0.03) {
            if (rng() < 0.03) {
              cursor += 0.025 + rng() * 0.055;
              continue;
            }
            if (setLeft <= 0) {
              if (rng() < 0.24) {
                setLeft = 3 + Math.floor(rng() * 5);
                setColor = pickColor();
                setH = rowH * (0.56 + rng() * 0.26);
                setT = 0.042 + rng() * 0.035;
              } else {
                setLeft = 1;
                setColor = pickColor();
                setH = rowH * (0.5 + rng() * 0.32);
                setT = 0.034 + Math.pow(rng(), 1.2) * 0.05;
              }
            }
            setLeft--;

            let t = setT * (0.94 + rng() * 0.12);
            if (cursor + t > ce - 0.015) break;
            const h = Math.min(rowH - 0.065, Math.max(0.19, setH * (0.97 + rng() * 0.06)));
            const depth = 0.17 + rng() * 0.04;
            const dCenter = 0.05 + depth / 2;
            const sCenter = cursor + t / 2;
            const yCenter = boardTop + h / 2;

            let x: number, z: number, ry: number;
            if (isLong) {
              x = side * (SHELF_X + dCenter);
              z = sCenter;
              ry = side > 0 ? ROT_LONG_RIGHT : ROT_LONG_LEFT;
            } else {
              x = sCenter;
              z = side * (SHELF_Z + dCenter);
              ry = side > 0 ? ROT_END_NEAR : ROT_END_FAR;
            }
            bookMatrices.push(mat4(x, yCenter, z, t, h, depth, 0, ry, 0));

            const col = setColor.clone();
            const shade = 0.78 + rng() * 0.42;
            col.multiplyScalar(shade);
            col.offsetHSL((rng() - 0.5) * 0.015, (rng() - 0.5) * 0.08, 0);
            bookColors.push(col);

            cursor += t + 0.0025 + (rng() < 0.08 ? rng() * 0.012 : 0);
          }
        }
      }
    }
  }

  // shelving structure — layer 0 so it is captured in the floor reflection
  const woodMesh = makeInstanced(UNIT_BOX, mats.woodShelf, woodMats, { receiveShadow: false });
  woodMesh.name = 'shelf-carcass';
  group.add(woodMesh);

  // books — layer 1: excluded from the planar reflection pass to keep it fast
  const bookMesh = makeInstanced(UNIT_BOX, mats.book, bookMatrices, { layer: 1 });
  bookMesh.name = 'book-volumes';
  for (let i = 0; i < bookColors.length; i++) bookMesh.setColorAt(i, bookColors[i]);
  if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  group.add(bookMesh);

  return { group, bookMesh, bookCount: bookMatrices.length };
}
