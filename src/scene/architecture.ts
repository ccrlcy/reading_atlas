import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIM, OUTER_X, OUTER_Z, SHELF_Z, tierFloor } from './dimensions';
import { boxFromBounds, makeInstanced, makeQuad, mat4, UNIT_BOX } from './geometry-utils';
import type { MaterialSet } from './materials';

export interface ArchitectureResult {
  group: THREE.Group;
  skylight: THREE.Mesh;
  cove: THREE.Mesh;
  ceiling: THREE.Mesh;
  archMesh: THREE.Mesh;
  railLongMesh: THREE.InstancedMesh;
  railShortMesh: THREE.InstancedMesh;
  castShadowMeshes: THREE.Mesh[];
  receiveShadowMeshes: THREE.Mesh[];
}

function createFlutedShaftGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(DIM.colR, DIM.colR * 1.05, 1, 72, 1, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const flutes = 16;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < 1e-4) continue;
    const theta = Math.atan2(z, x);
    const k = 0.5 + 0.5 * Math.cos(theta * flutes);
    const scale = 1 - 0.1 * k * k;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }
  g.computeVertexNormals();
  return g;
}

function spandrelShape(bayW: number, totalH: number, spring: number, openW: number): THREE.Shape {
  const r = openW / 2;
  const jamb = (bayW - openW) / 2;
  const cx = bayW / 2;
  const s = new THREE.Shape();
  s.moveTo(0, totalH);
  s.lineTo(0, spring);
  s.lineTo(jamb, spring);
  s.absarc(cx, spring, r, Math.PI, 0, true);
  s.lineTo(bayW, spring);
  s.lineTo(bayW, totalH);
  s.closePath();
  return s;
}

export function buildArchitecture(mats: MaterialSet): ArchitectureResult {
  const group = new THREE.Group();
  group.name = 'architecture';
  const castShadowMeshes: THREE.Mesh[] = [];
  const receiveShadowMeshes: THREE.Mesh[] = [];

  /* ================================================================ */
  /* FLOOR — black & white marble inlay                                */
  /* ================================================================ */
  const floorGeo = new THREE.PlaneGeometry(2 * OUTER_X, 2 * OUTER_Z);
  floorGeo.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(floorGeo, mats.floor);
  floor.receiveShadow = true;
  floor.name = 'marble-floor';
  group.add(floor);
  receiveShadowMeshes.push(floor);

  // brass inlay border frame around the central hall
  const inlayZ = DIM.halfL - 0.35;
  const inlayX = DIM.halfW - 0.3;
  const inlayMats: THREE.Matrix4[] = [
    mat4(0, 0.002, inlayZ, inlayX * 2 + 0.06, 0.004, 0.05),
    mat4(0, 0.002, -inlayZ, inlayX * 2 + 0.06, 0.004, 0.05),
    mat4(inlayX, 0.002, 0, 0.05, 0.004, inlayZ * 2 + 0.06),
    mat4(-inlayX, 0.002, 0, 0.05, 0.004, inlayZ * 2 + 0.06)
  ];
  group.add(makeInstanced(UNIT_BOX, mats.brass, inlayMats, { receiveShadow: true }));

  // restrained emerald & brass plaza runner — flush with marble floor, zero obstruction
  const runnerW = 2.6;
  const runnerL = 6.2;
  const runnerMat = new THREE.MeshStandardMaterial({
    color: 0x16382b,
    roughness: 0.92,
    metalness: 0.04,
    envMapIntensity: 0.18
  });
  const runnerGeo = new THREE.PlaneGeometry(runnerW, runnerL);
  runnerGeo.rotateX(-Math.PI / 2);
  const runnerMesh = new THREE.Mesh(runnerGeo, runnerMat);
  runnerMesh.position.y = 0.0028;
  runnerMesh.receiveShadow = true;
  runnerMesh.name = 'central-plaza-runner';
  group.add(runnerMesh);
  receiveShadowMeshes.push(runnerMesh);

  // thin brass border framing the central emerald runner + inner hairline
  const runnerBorder = (w: number, l: number, t: number, y: number): THREE.Matrix4[] => [
    mat4(0, y, l / 2, w + t, 0.004, t),
    mat4(0, y, -l / 2, w + t, 0.004, t),
    mat4(w / 2, y, 0, t, 0.004, l + t),
    mat4(-w / 2, y, 0, t, 0.004, l + t)
  ];
  group.add(
    makeInstanced(
      UNIT_BOX,
      mats.brass,
      [
        ...runnerBorder(runnerW + 0.04, runnerL + 0.04, 0.045, 0.0032),
        ...runnerBorder(runnerW - 0.36, runnerL - 0.36, 0.02, 0.0036)
      ],
      { receiveShadow: true }
    )
  );

  /* ================================================================ */
  /* BALCONY SLABS, CORNICES & BRASS TRIM                              */
  /* ================================================================ */
  const slabMats: THREE.Matrix4[] = [];
  const trimMats: THREE.Matrix4[] = [];
  const dentilMats: THREE.Matrix4[] = [];
  for (let tier = 1; tier <= DIM.balconyTiers; tier++) {
    const yF = tierFloor(tier);
    const slabT = 0.3;
    // side walkways
    slabMats.push(boxFromBounds(DIM.halfW, yF - slabT, -OUTER_Z, OUTER_X, yF, OUTER_Z));
    slabMats.push(boxFromBounds(-OUTER_X, yF - slabT, -OUTER_Z, -DIM.halfW, yF, OUTER_Z));
    // end walkways
    slabMats.push(boxFromBounds(-DIM.halfW, yF - slabT, -OUTER_Z, DIM.halfW, yF, -DIM.halfL));
    slabMats.push(boxFromBounds(-DIM.halfW, yF - slabT, DIM.halfL, DIM.halfW, yF, OUTER_Z));
    // atrium-edge fascia beams
    slabMats.push(boxFromBounds(DIM.halfW - 0.14, yF - 0.44, -DIM.halfL, DIM.halfW + 0.14, yF + 0.04, DIM.halfL));
    slabMats.push(boxFromBounds(-DIM.halfW - 0.14, yF - 0.44, -DIM.halfL, -DIM.halfW + 0.14, yF + 0.04, DIM.halfL));
    slabMats.push(boxFromBounds(-DIM.halfW, yF - 0.44, -DIM.halfL - 0.14, DIM.halfW, yF + 0.04, -DIM.halfL + 0.14));
    slabMats.push(boxFromBounds(-DIM.halfW, yF - 0.44, DIM.halfL - 0.14, DIM.halfW, yF + 0.04, DIM.halfL + 0.14));

    // classical dentil course under the fascia (long sides & ends)
    const dy = yF - 0.53;
    for (let z = -DIM.halfL + 0.16; z <= DIM.halfL - 0.16; z += 0.33) {
      dentilMats.push(mat4(DIM.halfW - 0.02, dy, z, 0.12, 0.1, 0.1));
      dentilMats.push(mat4(-DIM.halfW + 0.02, dy, z, 0.12, 0.1, 0.1));
    }
    for (let x = -DIM.halfW + 0.16; x <= DIM.halfW - 0.16; x += 0.33) {
      dentilMats.push(mat4(x, dy, DIM.halfL - 0.02, 0.1, 0.1, 0.12));
      dentilMats.push(mat4(x, dy, -DIM.halfL + 0.02, 0.1, 0.1, 0.12));
    }

    // brass bead along the underside of the fascia
    const yb = yF - 0.46;
    trimMats.push(boxFromBounds(DIM.halfW - 0.17, yb, -DIM.halfL - 0.17, DIM.halfW + 0.17, yb + 0.04, DIM.halfL + 0.17));
    trimMats.push(boxFromBounds(-DIM.halfW - 0.17, yb, -DIM.halfL - 0.17, -DIM.halfW + 0.17, yb + 0.04, DIM.halfL + 0.17));
    trimMats.push(boxFromBounds(-DIM.halfW - 0.17, yb, -DIM.halfL - 0.17, DIM.halfW + 0.17, yb + 0.04, -DIM.halfL + 0.17));
    trimMats.push(boxFromBounds(-DIM.halfW - 0.17, yb, DIM.halfL - 0.17, DIM.halfW + 0.17, yb + 0.04, DIM.halfL + 0.17));
  }
  const slabsMesh = makeInstanced(UNIT_BOX, mats.plaster, slabMats, { castShadow: true, receiveShadow: true });
  // walkways & fascia sit a shade warmer/darker than the ivory columns so they read apart
  const slabTint = new THREE.Color(0.86, 0.82, 0.76);
  for (let i = 0; i < slabMats.length; i++) slabsMesh.setColorAt(i, slabTint);
  if (slabsMesh.instanceColor) slabsMesh.instanceColor.needsUpdate = true;
  group.add(slabsMesh);
  castShadowMeshes.push(slabsMesh);
  receiveShadowMeshes.push(slabsMesh);
  group.add(makeInstanced(UNIT_BOX, mats.brass, trimMats));
  group.add(makeInstanced(UNIT_BOX, mats.plaster, dentilMats));

  /* ================================================================ */
  /* CAST-IRON COLUMNS — 18 per tier × 6 tiers                         */
  /* ================================================================ */
  type ColPos = { x: number; z: number };
  const colPositions: ColPos[] = [];
  for (const z of DIM.longColsZ) {
    colPositions.push({ x: -DIM.halfW, z });
    colPositions.push({ x: DIM.halfW, z });
  }
  for (const x of DIM.endColsX) {
    colPositions.push({ x, z: -DIM.halfL });
    colPositions.push({ x, z: DIM.halfL });
  }

  const plasterBoxMats: THREE.Matrix4[] = []; // plinth, pedestal, abacus
  const shaftMats: THREE.Matrix4[] = [];
  const brassRingMats: THREE.Matrix4[] = [];
  const bellMats: THREE.Matrix4[] = [];

  for (let tier = 0; tier <= DIM.balconyTiers; tier++) {
    const yB = tierFloor(tier);
    const H = tier === 0 ? DIM.groundH : DIM.tierH;
    const s = tier === 0 ? 1.12 : 1.0;
    for (const c of colPositions) {
      // plinth
      plasterBoxMats.push(mat4(c.x, yB + 0.1, c.z, 0.66 * s, 0.2, 0.66 * s));
      // pedestal die
      plasterBoxMats.push(mat4(c.x, yB + 0.46, c.z, 0.5 * s, 0.52, 0.5 * s));
      // pedestal cap
      plasterBoxMats.push(mat4(c.x, yB + 0.7, c.z, 0.58 * s, 0.06, 0.58 * s));
      // brass base ring
      brassRingMats.push(mat4(c.x, yB + 0.76, c.z, 0.26 * s, 0.08, 0.26 * s));
      // fluted shaft
      const shaftBottom = 0.8;
      const shaftTop = H - 0.48;
      const shaftH = shaftTop - shaftBottom;
      shaftMats.push(mat4(c.x, yB + shaftBottom + shaftH / 2, c.z, 1, shaftH, 1));
      // brass neck ring
      brassRingMats.push(mat4(c.x, yB + H - 0.45, c.z, 0.235, 0.06, 0.235));
      // capital bell
      bellMats.push(mat4(c.x, yB + H - 0.29, c.z, 1, 1, 1));
      // abacus
      plasterBoxMats.push(mat4(c.x, yB + H - 0.09, c.z, 0.6 * s, 0.14, 0.6 * s));
    }
  }

  const flutedGeo = createFlutedShaftGeometry();
  const shaftMesh = makeInstanced(flutedGeo, mats.plaster, shaftMats, { castShadow: true, receiveShadow: true });
  group.add(shaftMesh);
  castShadowMeshes.push(shaftMesh);
  receiveShadowMeshes.push(shaftMesh);

  const plasterBoxMesh = makeInstanced(UNIT_BOX, mats.plaster, plasterBoxMats, { castShadow: true, receiveShadow: true });
  group.add(plasterBoxMesh);
  castShadowMeshes.push(plasterBoxMesh);

  const ringGeo = new THREE.CylinderGeometry(1, 1, 1, 28);
  group.add(makeInstanced(ringGeo, mats.brass, brassRingMats, { castShadow: false }));

  const bellGeo = new THREE.CylinderGeometry(0.3, 0.19, 0.26, 28, 1, false);
  const bellMesh = makeInstanced(bellGeo, mats.plaster, bellMats, { castShadow: true });
  group.add(bellMesh);
  castShadowMeshes.push(bellMesh);

  /* ================================================================ */
  /* GALLERY BALUSTRADES — gilded neo-Grec fretwork panels             */
  /* ================================================================ */
  const railLongGeo = new THREE.PlaneGeometry(1, 1);
  railLongGeo.translate(0, 0.5, 0);
  const railLongMats: THREE.Matrix4[] = [];
  const railShortMats: THREE.Matrix4[] = [];
  const railCapMats: THREE.Matrix4[] = [];
  const RAIL_H = 1.04;

  for (let tier = 1; tier <= DIM.balconyTiers; tier++) {
    const yF = tierFloor(tier);
    // long sides — 6 bays each
    for (let b = 0; b < DIM.longColsZ.length - 1; b++) {
      const z0 = DIM.longColsZ[b];
      const z1 = DIM.longColsZ[b + 1];
      const zc = (z0 + z1) / 2;
      const w = z1 - z0 - 0.5;
      for (const side of [-1, 1]) {
        const x = side * DIM.halfW;
        railLongMats.push(mat4(x, yF, zc, w, RAIL_H, 1, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0));
        railCapMats.push(mat4(x, yF + RAIL_H + 0.025, zc, 0.09, 0.05, w + 0.1));
      }
    }
    // short ends — centre bay (long motif) + two side bays (short motif), derived from DIM
    const endInner = DIM.endColsX[1];
    const sideBayW = DIM.halfW - endInner;
    for (const side of [-1, 1]) {
      const z = side * DIM.halfL;
      const rotY = side > 0 ? Math.PI : 0;
      const cw = endInner * 2 - 0.5;
      railLongMats.push(mat4(0, yF, z, cw, RAIL_H, 1, 0, rotY, 0));
      railCapMats.push(mat4(0, yF + RAIL_H + 0.025, z, cw + 0.1, 0.05, 0.09));
      for (const sx of [-1, 1]) {
        const xc = sx * ((endInner + DIM.halfW) / 2);
        const sw = sideBayW - 0.5;
        railShortMats.push(mat4(xc, yF, z, sw, RAIL_H, 1, 0, rotY, 0));
        railCapMats.push(mat4(xc, yF + RAIL_H + 0.025, z, sw + 0.1, 0.05, 0.09));
      }
    }
  }
  const railLongMesh = makeInstanced(railLongGeo, mats.railLong, railLongMats);
  group.add(railLongMesh);
  const railShortMesh = makeInstanced(railLongGeo, mats.railShort, railShortMats);
  group.add(railShortMesh);
  group.add(makeInstanced(UNIT_BOX, mats.iron, railCapMats, { castShadow: false }));

  /* ================================================================ */
  /* TOP-TIER ARCHES (tier 5 spandrels under the ceiling)              */
  /* ================================================================ */
  const archGeos: THREE.BufferGeometry[] = [];
  const topFloor = tierFloor(5);
  const totalH = DIM.height - topFloor; // 2.88
  const spring = 0.95;
  const addArch = (bayW: number, matrix: THREE.Matrix4): void => {
    const openW = bayW - 0.78;
    const shape = spandrelShape(bayW, totalH, spring, openW);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 14 });
    g.translate(0, 0, -0.08);
    g.applyMatrix4(matrix);
    archGeos.push(g);
  };
  // long sides
  for (let b = 0; b < DIM.longColsZ.length - 1; b++) {
    const z0 = DIM.longColsZ[b];
    const z1 = DIM.longColsZ[b + 1];
    const bayW = z1 - z0;
    for (const side of [-1, 1]) {
      addArch(bayW, mat4(side * DIM.halfW, topFloor, z0, 1, 1, 1, 0, -Math.PI / 2, 0));
    }
  }
  // short ends
  const endBays: [number, number][] = [
    [-DIM.halfW, DIM.endColsX[0]],
    [DIM.endColsX[0], DIM.endColsX[1]],
    [DIM.endColsX[1], DIM.halfW]
  ];
  for (const [x0, x1] of endBays) {
    for (const side of [-1, 1]) {
      addArch(x1 - x0, mat4(x0, topFloor, side * DIM.halfL, 1, 1, 1, 0, 0, 0));
    }
  }
  const archMerged = mergeGeometries(archGeos, false);
  archGeos.forEach((g) => g.dispose());
  if (!archMerged) throw new Error('Failed to merge arch geometry');
  const archMesh = new THREE.Mesh(archMerged, mats.plaster);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  archMesh.name = 'top-arches';
  group.add(archMesh);
  castShadowMeshes.push(archMesh);
  receiveShadowMeshes.push(archMesh);

  /* ================================================================ */
  /* CEILING, COVED DECK, LAYLIGHT GLASS & COFFERED MULLIONS           */
  /* ================================================================ */
  const hw = DIM.skyHalfW;
  const hl = DIM.skyHalfL;

  const ceilShape = new THREE.Shape();
  ceilShape.moveTo(-OUTER_X, -OUTER_Z);
  ceilShape.lineTo(OUTER_X, -OUTER_Z);
  ceilShape.lineTo(OUTER_X, OUTER_Z);
  ceilShape.lineTo(-OUTER_X, OUTER_Z);
  ceilShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-hw, -hl);
  hole.lineTo(hw, -hl);
  hole.lineTo(hw, hl);
  hole.lineTo(-hw, hl);
  hole.closePath();
  ceilShape.holes.push(hole);
  const ceilGeo = new THREE.ShapeGeometry(ceilShape);
  ceilGeo.rotateX(Math.PI / 2);
  const ceiling = new THREE.Mesh(ceilGeo, mats.ceiling);
  ceiling.position.y = DIM.height;
  ceiling.name = 'ceiling';
  group.add(ceiling);

  // cove: four sloped quads from the ceiling opening up to the laylight rim
  const rimHw = hw - 0.24;
  const rimHl = hl - 0.24;
  const y0 = DIM.height;
  const y1 = DIM.skyGlassY;
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  const coveGeos: THREE.BufferGeometry[] = [
    // west (x = -hw)
    makeQuad(V(-hw, y0, -hl), V(-hw, y0, hl), V(-rimHw, y1, rimHl), V(-rimHw, y1, -rimHl), [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ]),
    // east (x = +hw)
    makeQuad(V(hw, y0, hl), V(hw, y0, -hl), V(rimHw, y1, -rimHl), V(rimHw, y1, rimHl), [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ]),
    // north (z = -hl)
    makeQuad(V(hw, y0, -hl), V(-hw, y0, -hl), V(-rimHw, y1, -rimHl), V(rimHw, y1, -rimHl), [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ]),
    // south (z = +hl)
    makeQuad(V(-hw, y0, hl), V(hw, y0, hl), V(rimHw, y1, rimHl), V(-rimHw, y1, rimHl), [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1]
    ])
  ];
  const coveMerged = mergeGeometries(coveGeos, false);
  coveGeos.forEach((g) => g.dispose());
  if (!coveMerged) throw new Error('Failed to merge cove geometry');
  const cove = new THREE.Mesh(coveMerged, mats.cove);
  cove.name = 'cove';
  group.add(cove);

  // laylight glass
  const glassGeo = new THREE.PlaneGeometry(hw * 2, hl * 2);
  glassGeo.rotateX(Math.PI / 2); // face downward
  const skylight = new THREE.Mesh(glassGeo, mats.skylight);
  skylight.position.y = y1;
  skylight.name = 'laylight-glass';
  group.add(skylight);

  // three-dimensional mullion bars for parallax (unit box instanced)
  const mullionMats: THREE.Matrix4[] = [];
  const cols = 6;
  for (let k = 0; k <= cols; k++) {
    const x = -hw + (k / cols) * hw * 2;
    mullionMats.push(mat4(x, y1 - 0.07, 0, 0.06, 0.14, hl * 2));
  }
  const rows = 20;
  for (let r = 0; r <= rows; r++) {
    const z = -hl + (r / rows) * hl * 2;
    mullionMats.push(mat4(0, y1 - 0.075, z, hw * 2, 0.1, 0.05));
  }
  group.add(makeInstanced(UNIT_BOX, mats.mullion, mullionMats));

  /* ================================================================ */
  /* OUTER WALL SHELL — closes shadow gaps behind the shelving          */
  /* ================================================================ */
  const shellMats: THREE.Matrix4[] = [
    mat4(-(OUTER_X + 0.04), DIM.height / 2, 0, 0.08, DIM.height, OUTER_Z * 2 + 0.2),
    mat4(OUTER_X + 0.04, DIM.height / 2, 0, 0.08, DIM.height, OUTER_Z * 2 + 0.2),
    mat4(0, DIM.height / 2, -(OUTER_Z + 0.04), OUTER_X * 2 + 0.2, DIM.height, 0.08),
    mat4(0, DIM.height / 2, OUTER_Z + 0.04, OUTER_X * 2 + 0.2, DIM.height, 0.08)
  ];
  group.add(makeInstanced(UNIT_BOX, mats.wallShell, shellMats));

  /* ================================================================ */
  /* FAR-END PORTAL — arched doorway with warm lobby glow               */
  /* ================================================================ */
  const portalW = 2.32;
  const portalH = 3.45;
  const doorW = 1.5;
  const doorSpring = 2.15;
  const doorR = doorW / 2;
  const pShape = new THREE.Shape();
  pShape.moveTo(0, 0);
  pShape.lineTo(portalW, 0);
  pShape.lineTo(portalW, portalH);
  pShape.lineTo(0, portalH);
  pShape.closePath();
  const pHole = new THREE.Path();
  const jamb = (portalW - doorW) / 2;
  pHole.moveTo(jamb, 0);
  pHole.lineTo(jamb, doorSpring);
  pHole.absarc(portalW / 2, doorSpring, doorR, Math.PI, 0, true);
  pHole.lineTo(jamb + doorW, 0);
  pHole.closePath();
  pShape.holes.push(pHole);
  const portalGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.24, bevelEnabled: false, curveSegments: 18 });
  const portalMesh = new THREE.Mesh(portalGeo, mats.woodDark);
  portalMesh.position.set(-portalW / 2, 0, -SHELF_Z - 0.24);
  portalMesh.castShadow = true;
  portalMesh.name = 'far-portal';
  group.add(portalMesh);
  castShadowMeshes.push(portalMesh);

  const doorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 3.02), mats.doorGlow);
  doorGlow.position.set(0, 1.48, -SHELF_Z - 0.3);
  group.add(doorGlow);

  // dark glazing bars across the glowing door
  const doorBars: THREE.Matrix4[] = [];
  const barZ = -SHELF_Z - 0.26;
  for (const x of [-0.4, 0, 0.4]) doorBars.push(mat4(x, 1.48, barZ, 0.045, 3.0, 0.05));
  for (const y of [1.15, 2.1, 2.9]) doorBars.push(mat4(0, y, barZ, 1.5, 0.045, 0.05));
  group.add(makeInstanced(UNIT_BOX, mats.woodDark, doorBars));

  // brass keystone above the arch
  group.add(
    makeInstanced(UNIT_BOX, mats.brass, [mat4(0, doorSpring + doorR + 0.18, -SHELF_Z + 0.02, 0.16, 0.28, 0.06)])
  );

  return {
    group,
    skylight,
    cove,
    ceiling,
    archMesh,
    railLongMesh,
    railShortMesh,
    castShadowMeshes,
    receiveShadowMeshes
  };
}
