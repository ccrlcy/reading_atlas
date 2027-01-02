import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from './textures';

/* ------------------------------------------------------------------ */
/* Volumetric godray shafts slanting down from the laylight           */
/* ------------------------------------------------------------------ */

export interface GodrayResult {
  mesh: THREE.Mesh;
  uniforms: { uColor: { value: THREE.Color }; uOpacity: { value: number }; uTime: { value: number } };
}

export function createGodrays(): GodrayResult {
  const d = new THREE.Vector3(0.13, -1, 0.19).normalize();
  const yTop = 18.85;
  const yBottom = 0.55;
  const s = (yTop - yBottom) / -d.y;

  const shaftZs = [-7.4, -3.7, 0, 3.7, 7.4];
  const shafts: { z: number; w: number; opacity: number }[] = [
    { z: shaftZs[0], w: 2.15, opacity: 0.92 },
    { z: shaftZs[1], w: 2.4, opacity: 1.0 },
    { z: shaftZs[2], w: 2.45, opacity: 1.0 },
    { z: shaftZs[3], w: 2.35, opacity: 0.95 },
    { z: shaftZs[4], w: 2.0, opacity: 0.78 }
  ];

  const geos: THREE.BufferGeometry[] = [];
  const buildQuad = (
    topC: THREE.Vector3,
    botC: THREE.Vector3,
    axis: THREE.Vector3,
    halfWidth: number
  ): THREE.BufferGeometry => {
    const a = topC.clone().addScaledVector(axis, -halfWidth);
    const b = topC.clone().addScaledVector(axis, halfWidth);
    const c = botC.clone().addScaledVector(axis, halfWidth);
    const dd = botC.clone().addScaledVector(axis, -halfWidth);
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, dd.x, dd.y, dd.z], 3)
    );
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };

  for (const sh of shafts) {
    const topC = new THREE.Vector3(0.15, yTop, sh.z);
    const botC = topC.clone().addScaledVector(d, s);
    geos.push(buildQuad(topC, botC, new THREE.Vector3(1, 0, 0), sh.w));
    geos.push(buildQuad(topC, botC, new THREE.Vector3(0.16, 0, 1).normalize(), sh.w * 0.48));
  }

  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  if (!merged) throw new Error('Failed to merge godray geometry');

  const uniforms = {
    uColor: { value: new THREE.Color(0.84, 0.91, 1.0) },
    uOpacity: { value: 0.105 },
    uTime: { value: 0 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float u = vUv.x;
        float v = vUv.y; // 1 at skylight, 0 at floor
        float edge = smoothstep( 0.0, 0.32, u ) * ( 1.0 - smoothstep( 0.68, 1.0, u ) );
        float vert = smoothstep( 0.0, 0.5, v ) * ( 0.3 + 0.7 * v );
        // slow, soft dust-streak modulation so the shaft never reads as a flat band
        float s1 = sin( u * 11.0 + v * 2.3 + uTime * 0.11 );
        float s2 = sin( u * 4.3 - v * 6.5 + uTime * 0.06 + 1.7 );
        float streak = 0.74 + 0.26 * s1 * s2;
        float a = edge * vert * streak * uOpacity;
        gl_FragColor = vec4( uColor, a );
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  const mesh = new THREE.Mesh(merged, material);
  mesh.name = 'godray-shafts';
  mesh.renderOrder = 5;
  mesh.frustumCulled = false;

  return { mesh, uniforms };
}

/* ------------------------------------------------------------------ */
/* Drifting dust motes catching the skylight                           */
/* ------------------------------------------------------------------ */

export interface DustResult {
  points: THREE.Points;
  uniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uOpacity: { value: number };
    uPointScale: { value: number };
  };
}

export function createDustMotes(count = 700): DustResult {
  const rng = mulberry32(9001);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() - 0.5) * 11.8;
    positions[i * 3 + 1] = 0.4 + rng() * 17.6;
    positions[i * 3 + 2] = (rng() - 0.5) * 20.5;
    seeds[i] = rng();
    sizes[i] = 0.028 + rng() * 0.05;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const uniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color(1.0, 0.97, 0.9) },
    uOpacity: { value: 0.62 },
    uPointScale: { value: 600 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPointScale;
      attribute float aSeed;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        p.x += sin( uTime * 0.1 + aSeed * 37.0 ) * 0.42 + sin( uTime * 0.045 + aSeed * 11.0 ) * 0.5;
        p.y += sin( uTime * 0.07 + aSeed * 23.0 ) * 0.32;
        p.z += cos( uTime * 0.08 + aSeed * 29.0 ) * 0.42;
        vec4 mv = modelViewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * mv;
        float twinkle = 0.35 + 0.65 * ( 0.5 + 0.5 * sin( uTime * ( 0.4 + aSeed * 1.1 ) + aSeed * 90.0 ) );
        gl_PointSize = clamp( aSize * uPointScale / max( 0.4, -mv.z ), 1.0, 14.0 );
        vAlpha = twinkle;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        float d = length( gl_PointCoord - 0.5 );
        float a = smoothstep( 0.5, 0.08, d );
        gl_FragColor = vec4( uColor, a * a * vAlpha * uOpacity );
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.name = 'dust-motes';
  return { points, uniforms };
}

/* ------------------------------------------------------------------ */
/* Warm halo glows around banker's lamps & wall sconces                */
/* ------------------------------------------------------------------ */

export interface HaloResult {
  points: THREE.Points;
  uniforms: { uColor: { value: THREE.Color }; uOpacity: { value: number }; uPointScale: { value: number } };
}

export function createHaloPoints(
  positions: THREE.Vector3[],
  color: [number, number, number],
  sizeWorld: number,
  opacity: number,
  softness = 2.0
): HaloResult {
  const arr = new Float32Array(positions.length * 3);
  positions.forEach((p, i) => {
    arr[i * 3] = p.x;
    arr[i * 3 + 1] = p.y;
    arr[i * 3 + 2] = p.z;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));

  const uniforms = {
    uColor: { value: new THREE.Color(color[0], color[1], color[2]) },
    uOpacity: { value: opacity },
    uPointScale: { value: 600 }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      uniform float uPointScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4( position, 1.0 );
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp( ${sizeWorld.toFixed(3)} * uPointScale / max( 0.5, -mv.z ), 2.0, 420.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        float d = length( gl_PointCoord - 0.5 );
        float a = smoothstep( 0.5, 0.0, d );
        a = pow( a, ${softness.toFixed(1)} );
        gl_FragColor = vec4( uColor, a * uOpacity );
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 7;
  return { points, uniforms };
}
