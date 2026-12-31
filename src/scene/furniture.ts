import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SHELF_X, SHELF_Z } from './dimensions';
import { makeInstanced, mat4, UNIT_BOX } from './geometry-utils';
import type { MaterialSet } from './materials';
import { createLightPoolTexture, mulberry32 } from './textures';

export interface SeatSpot {
  /** Seat centre on the floor plan (metres). */
  x: number;
  z: number;
  /** Facing angle (radians) — 0 faces +Z, the chair faces its reading table. */
  yaw: number;
  tableX: number;
  tableZ: number;
}

export interface FurnitureResult {
  group: THREE.Group;
  lampPositions: THREE.Vector3[];
  sconcePositions: THREE.Vector3[];
  poolMat: THREE.MeshBasicMaterial;
  castShadowMeshes: THREE.Mesh[];
  receiveShadowMeshes: THREE.Mesh[];
  /** Deterministic reading-chair positions (same jitter as the chair meshes). */
  seats: SeatSpot[];
}

export const TABLE_Z = [-6.6, -2.2, 2.2, 6.6];
export const TABLE_X = [-1.55, 1.55];
/** Half extents of a reading table top (0.96 × 3.0 m). */
export const TABLE_HALF = { x: 0.48, z: 1.5 } as const;

function childMatrix(
  cx: number,
  cz: number,
  ry: number,
  lx: number,
  ly: number,
  lz: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  rz = 0
): THREE.Matrix4 {
  const parent = new THREE.Matrix4().makeRotationY(ry).setPosition(cx, 0, cz);
  const local = mat4(lx, ly, lz, sx, sy, sz, rx, 0, rz);
  return parent.multiply(local);
}

export function buildFurniture(mats: MaterialSet, aniso: number): FurnitureResult {
  const group = new THREE.Group();
  group.name = 'furniture';
  const rng = mulberry32(424242);
  const castShadowMeshes: THREE.Mesh[] = [];
  const receiveShadowMeshes: THREE.Mesh[] = [];
  const seats: SeatSpot[] = [];

  const lampPositions: THREE.Vector3[] = [];
  const sconcePositions: THREE.Vector3[] = [];

  /* ---------------- tables ------------------------------------------- */
  const topGeo = new THREE.BoxGeometry(0.96, 0.06, 3.0);
  const topMats: THREE.Matrix4[] = [];
  const frameMats: THREE.Matrix4[] = [];
  const legMats: THREE.Matrix4[] = [];

  // turned leg profile
  const legPts: THREE.Vector2[] = [
    new THREE.Vector2(0.042, 0.0),
    new THREE.Vector2(0.058, 0.03),
    new THREE.Vector2(0.05, 0.09),
    new THREE.Vector2(0.036, 0.17),
    new THREE.Vector2(0.054, 0.28),
    new THREE.Vector2(0.04, 0.4),
    new THREE.Vector2(0.05, 0.54),
    new THREE.Vector2(0.068, 0.62),
    new THREE.Vector2(0.064, 0.68)
  ];
  const legGeo = new THREE.LatheGeometry(legPts, 14);

  for (const tx of TABLE_X) {
    for (const tz of TABLE_Z) {
      topMats.push(mat4(tx, 0.75, tz));
      frameMats.push(mat4(tx, 0.665, tz, 0.82, 0.12, 2.82)); // apron
      frameMats.push(mat4(tx, 0.2, tz, 0.09, 0.07, 2.62)); // stretcher
      for (const lx of [-0.36, 0.36]) {
        for (const lz of [-1.32, 1.32]) {
          legMats.push(mat4(tx + lx, 0.015, tz + lz));
        }
      }
    }
  }

  const topMesh = makeInstanced(topGeo, mats.woodTableTop, topMats, { castShadow: true, receiveShadow: true });
  group.add(topMesh);
  castShadowMeshes.push(topMesh);
  receiveShadowMeshes.push(topMesh);
  const frameMesh = makeInstanced(UNIT_BOX, mats.woodTable, frameMats, { castShadow: true, receiveShadow: true });
  group.add(frameMesh);
  castShadowMeshes.push(frameMesh);
  const legMesh = makeInstanced(legGeo, mats.woodTable, legMats, { castShadow: true });
  group.add(legMesh);
  castShadowMeshes.push(legMesh);

  /* ---------------- chairs ------------------------------------------- */
  const seatMats: THREE.Matrix4[] = [];
  const backMats: THREE.Matrix4[] = [];
  const chairWoodMats: THREE.Matrix4[] = [];

  for (const tx of TABLE_X) {
    const rowSign = Math.sign(tx); // +1 right row, -1 left row
    for (const tz of TABLE_Z) {
      const chairX = tx + rowSign * 0.8;
      const ry = rowSign > 0 ? -Math.PI / 2 : Math.PI / 2; // face the table
      for (const dz of [-0.95, 0, 0.95]) {
        const cz = tz + dz + (rng() - 0.5) * 0.06;
        const cx = chairX + (rng() - 0.5) * 0.07;
        const jitter = (rng() - 0.5) * 0.14;
        const rot = ry + jitter;
        seats.push({ x: cx, z: cz, yaw: rot, tableX: tx, tableZ: tz });
        seatMats.push(childMatrix(cx, cz, rot, 0, 0.47, 0, 0.46, 0.055, 0.46));
        backMats.push(childMatrix(cx, cz, rot, 0, 0.73, -0.215, 0.44, 0.42, 0.05, -0.06, 0));
        for (const lx of [-0.19, 0.19]) {
          chairWoodMats.push(childMatrix(cx, cz, rot, lx, 0.235, 0.19, 0.035, 0.46, 0.035));
          chairWoodMats.push(childMatrix(cx, cz, rot, lx, 0.235, -0.19, 0.035, 0.46, 0.035));
          chairWoodMats.push(childMatrix(cx, cz, rot, lx, 0.58, -0.212, 0.035, 0.22, 0.035));
        }
        // backrest spindles + crest rail (same instanced mesh — zero extra draw calls)
        for (const lx of [-0.14, -0.07, 0, 0.07, 0.14]) {
          chairWoodMats.push(childMatrix(cx, cz, rot, lx, 0.73, -0.187, 0.016, 0.37, 0.018));
        }
        chairWoodMats.push(childMatrix(cx, cz, rot, 0, 0.952, -0.212, 0.47, 0.03, 0.062));
      }
    }
  }
  const seatGeo = new THREE.BoxGeometry(1, 1, 1);
  const seatMesh = makeInstanced(seatGeo, mats.leather, seatMats, { castShadow: true, receiveShadow: true });
  group.add(seatMesh);
  castShadowMeshes.push(seatMesh);
  const backMesh = makeInstanced(seatGeo, mats.leather, backMats, { castShadow: true, receiveShadow: true });
  group.add(backMesh);
  castShadowMeshes.push(backMesh);
  const chairWoodMesh = makeInstanced(seatGeo, mats.woodTable, chairWoodMats, { castShadow: true });
  group.add(chairWoodMesh);
  castShadowMeshes.push(chairWoodMesh);

  /* ---------------- banker's lamps ----------------------------------- */
  const shadeGeo = new THREE.CylinderGeometry(0.06, 0.105, 0.34, 22, 1, true, 0, Math.PI);
  shadeGeo.rotateX(Math.PI / 2);
  shadeGeo.rotateZ(Math.PI / 2);

  const shadeMats: THREE.Matrix4[] = [];
  const stemMats: THREE.Matrix4[] = [];
  const bulbMats: THREE.Matrix4[] = [];
  const finialMats: THREE.Matrix4[] = [];

  for (const tx of TABLE_X) {
    for (const tz of TABLE_Z) {
      for (const dz of [-0.78, 0.78]) {
        const lz = tz + dz;
        // base
        stemMats.push(mat4(tx, 0.78 + 0.0125, lz, 0.085, 0.025, 0.085));
        stemMats.push(mat4(tx, 0.78 + 0.04, lz, 0.05, 0.03, 0.05));
        // stem
        stemMats.push(mat4(tx, 0.78 + 0.025 + 0.145, lz, 0.011, 0.3, 0.011));
        // shade (trough along the table's long axis)
        shadeMats.push(mat4(tx, 1.07, lz));
        // bulb
        bulbMats.push(mat4(tx, 1.025, lz));
        // finial knob on top of shade
        finialMats.push(mat4(tx, 1.155, lz, 0.016, 0.02, 0.016));
        lampPositions.push(new THREE.Vector3(tx, 1.04, lz));
      }
    }
  }

  const cylUnit = new THREE.CylinderGeometry(1, 1, 1, 20);
  const brassParts = makeInstanced(cylUnit, mats.lampBrass, stemMats, { castShadow: false });
  group.add(brassParts);
  const shadeInnerGeo = shadeGeo.clone();
  shadeInnerGeo.scale(0.9, 0.9, 0.9);
  const shadeInnerMesh = makeInstanced(shadeInnerGeo, mats.lampShadeInner, shadeMats);
  shadeInnerMesh.renderOrder = 1;
  group.add(shadeInnerMesh);
  const shadeMesh = makeInstanced(shadeGeo, mats.lampShade, shadeMats);
  shadeMesh.renderOrder = 2;
  group.add(shadeMesh);

  const bulbGeo = new THREE.SphereGeometry(0.03, 16, 12);
  const bulbMesh = makeInstanced(bulbGeo, mats.bulb, bulbMats);
  group.add(bulbMesh);
  const finialGeo = new THREE.SphereGeometry(0.02, 12, 8);
  group.add(makeInstanced(finialGeo, mats.lampBrass, finialMats));

  /* ---------------- open books & stacked volumes --------------------- */
  const pageMats: THREE.Matrix4[] = [];
  const coverMats: THREE.Matrix4[] = [];
  const stackMats: THREE.Matrix4[] = [];
  const stackColors: THREE.Color[] = [];
  const stackPalette = ['#6b2523', '#21304d', '#2f4a35', '#4b3322', '#a67c3d', '#3d2b3f', '#2d4b4a', '#c9b28a'].map(
    (c) => new THREE.Color(c)
  );

  for (const tx of TABLE_X) {
    const rowSign = Math.sign(tx);
    for (const tz of TABLE_Z) {
      // two open books per table
      for (const dz of [-0.3, 0.42]) {
        const bx = tx - rowSign * 0.16;
        const bz = tz + dz + (rng() - 0.5) * 0.1;
        const ry = (rng() - 0.5) * 0.5;
        coverMats.push(childMatrix(bx, bz, ry, 0, 0.784, 0, 1, 1, 1));
        pageMats.push(childMatrix(bx, bz, ry, -0.078, 0.795, 0, 1, 1, 1, 0, 0.1));
        pageMats.push(childMatrix(bx, bz, ry, 0.078, 0.795, 0, 1, 1, 1, 0, -0.1));
      }
      // a small stack of closed volumes
      const sx = tx + rowSign * 0.3;
      const sz = tz + (rng() - 0.5) * 0.5;
      let y = 0.78;
      const count = 2 + Math.floor(rng() * 2);
      for (let k = 0; k < count; k++) {
        const h = 0.032 + rng() * 0.022;
        const rot = (rng() - 0.5) * 0.5;
        stackMats.push(mat4(sx + (rng() - 0.5) * 0.03, y + h / 2, sz + (rng() - 0.5) * 0.04, 0.17 + rng() * 0.04, h, 0.24, 0, rot, 0));
        y += h;
        stackColors.push(stackPalette[Math.floor(rng() * stackPalette.length)].clone().multiplyScalar(0.8 + rng() * 0.4));
      }
    }
  }

  const pageGeo = new THREE.BoxGeometry(0.148, 0.008, 0.212);
  const pageMesh = makeInstanced(pageGeo, mats.page, pageMats, { receiveShadow: false });
  group.add(pageMesh);
  const coverGeo = new THREE.BoxGeometry(0.33, 0.01, 0.228);
  const coverMesh = makeInstanced(coverGeo, mats.bookCover, coverMats);
  group.add(coverMesh);
  const tableBookMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.02 });
  const stackMesh = makeInstanced(UNIT_BOX, tableBookMat, stackMats, { castShadow: true });
  for (let i = 0; i < stackColors.length; i++) stackMesh.setColorAt(i, stackColors[i]);
  if (stackMesh.instanceColor) stackMesh.instanceColor.needsUpdate = true;
  group.add(stackMesh);
  castShadowMeshes.push(stackMesh);

  /* ---------------- warm pools of light on tabletops ----------------- */
  const poolTex = createLightPoolTexture(256);
  poolTex.anisotropy = Math.min(4, aniso);
  const poolGeos: THREE.BufferGeometry[] = [];
  const poolBase = new THREE.PlaneGeometry(0.94, 1.42);
  poolBase.rotateX(-Math.PI / 2);
  for (const p of lampPositions) {
    const g = poolBase.clone();
    g.translate(p.x, 0.783, p.z);
    poolGeos.push(g);
  }
  poolBase.dispose();
  const poolMerged = mergeGeometries(poolGeos, false);
  poolGeos.forEach((g) => g.dispose());
  if (!poolMerged) throw new Error('Failed to merge light pool geometry');
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    color: new THREE.Color(1.0, 0.7, 0.36),
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: true
  });
  const poolMesh = new THREE.Mesh(poolMerged, poolMat);
  poolMesh.renderOrder = 3;
  poolMesh.name = 'lamp-light-pools';
  group.add(poolMesh);

  /* ---------------- wall sconces on the ground-tier cornice ---------- */
  const sconceGeo = new THREE.SphereGeometry(0.085, 16, 12);
  const sconceMats: THREE.Matrix4[] = [];
  const sconceHolder: THREE.Matrix4[] = [];
  const addSconce = (x: number, y: number, z: number): void => {
    sconceMats.push(mat4(x, y, z));
    sconceHolder.push(mat4(x, y - 0.1, z, 0.075, 0.03, 0.075));
    sconcePositions.push(new THREE.Vector3(x, y, z));
  };
  const sconceY = 3.7;
  for (const zc of [-9.54, -5.72, -1.91, 1.91, 5.72, 9.54]) {
    addSconce(SHELF_X - 0.1, sconceY, zc);
    addSconce(-(SHELF_X - 0.1), sconceY, zc);
  }
  for (const xc of [-2.85, 2.85]) {
    addSconce(xc, sconceY, SHELF_Z - 0.1);
    addSconce(xc, sconceY, -(SHELF_Z - 0.1));
  }
  addSconce(0, sconceY, SHELF_Z - 0.1);
  group.add(makeInstanced(sconceGeo, mats.sconceGlobe, sconceMats));
  group.add(makeInstanced(cylUnit, mats.lampBrass, sconceHolder));

  return { group, lampPositions, sconcePositions, poolMat, castShadowMeshes, receiveShadowMeshes, seats };
}
