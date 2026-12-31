import * as THREE from 'three';

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/** Compose a transform matrix from position / scale / Euler rotation. */
export function mat4(
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Matrix4 {
  _p.set(x, y, z);
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

export interface InstancedOptions {
  castShadow?: boolean;
  receiveShadow?: boolean;
  layer?: number;
  frustumCulled?: boolean;
}

export function makeInstanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  matrices: THREE.Matrix4[],
  opts: InstancedOptions = {}
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) mesh.setMatrixAt(i, matrices[i]);
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = opts.castShadow ?? false;
  mesh.receiveShadow = opts.receiveShadow ?? false;
  if (opts.layer !== undefined) mesh.layers.set(opts.layer);
  mesh.frustumCulled = opts.frustumCulled ?? false;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Axis-aligned box from bounds (min/max corners). */
export function boxFromBounds(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): THREE.Matrix4 {
  return mat4(
    (minX + maxX) / 2,
    (minY + maxY) / 2,
    (minZ + maxZ) / 2,
    maxX - minX,
    maxY - minY,
    maxZ - minZ
  );
}

/** A quad (two triangles) from 4 points in CCW order. */
export function makeQuad(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
  uvs: [number, number][]
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z]);
  const uv = new Float32Array([...uvs[0], ...uvs[1], ...uvs[2], ...uvs[3]]);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}
