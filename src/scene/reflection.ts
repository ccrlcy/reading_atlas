import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { OUTER_X, OUTER_Z } from './dimensions';
import type { MaterialSet } from './materials';

const FloorReflectionShader = {
  name: 'MarbleFloorReflection',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tDistort: { value: null },
    uStrength: { value: 0.4 },
    uDistortAmt: { value: 0.006 }
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vProjUv;
    varying vec3 vWorldPos;
    void main() {
      vProjUv = textureMatrix * vec4( position, 1.0 );
      vec4 wp = modelMatrix * vec4( position, 1.0 );
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tDistort;
    uniform float uStrength;
    uniform float uDistortAmt;
    varying vec4 vProjUv;
    varying vec3 vWorldPos;

    void main() {
      vec2 uv = vProjUv.xy / max( vProjUv.w, 0.0001 );
      vec2 dUv = vWorldPos.xz / 3.8;
      vec3 rough = texture2D( tDistort, dUv ).rgb;
      vec2 distort = ( vec2( rough.r, rough.g ) - vec2( 0.2 ) ) * uDistortAmt;

      vec3 refl = texture2D( tDiffuse, uv + distort ).rgb * 0.5;
      refl += texture2D( tDiffuse, uv + distort + vec2( 0.0012, 0.0 ) ).rgb * 0.125;
      refl += texture2D( tDiffuse, uv + distort - vec2( 0.0012, 0.0 ) ).rgb * 0.125;
      refl += texture2D( tDiffuse, uv + distort + vec2( 0.0, 0.0022 ) ).rgb * 0.125;
      refl += texture2D( tDiffuse, uv + distort - vec2( 0.0, 0.0022 ) ).rgb * 0.125;

      vec3 V = normalize( cameraPosition - vWorldPos );
      float fres = pow( 1.0 - clamp( V.y, 0.0, 1.0 ), 4.0 );
      float gloss = 1.0 - smoothstep( 0.08, 0.36, rough.r );
      float k = uStrength * ( 0.08 + 0.92 * fres ) * ( 0.22 + 0.78 * gloss );
      gl_FragColor = vec4( refl * color * k, 1.0 );
    }
  `
};

export interface FloorReflection {
  reflector: Reflector;
  setStrength(v: number): void;
}

/** Delicate Fresnel-weighted planar reflection laid over the marble as a glossy glaze. */
export function createFloorReflection(mats: MaterialSet, width: number, height: number): FloorReflection {
  const distortTex = mats.marbleMaps.roughnessMap.clone();
  distortTex.repeat.set(1, 1);
  distortTex.needsUpdate = true;

  const shader = {
    name: FloorReflectionShader.name,
    uniforms: THREE.UniformsUtils.clone(FloorReflectionShader.uniforms),
    vertexShader: FloorReflectionShader.vertexShader,
    fragmentShader: FloorReflectionShader.fragmentShader
  };

  const geo = new THREE.PlaneGeometry(OUTER_X * 2, OUTER_Z * 2);
  const reflector = new Reflector(geo, {
    clipBias: 0.003,
    textureWidth: width,
    textureHeight: height,
    color: 0xffffff,
    multisample: 0,
    shader
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = 0.006;
  reflector.name = 'marble-reflection-glaze';

  const mat = reflector.material as THREE.ShaderMaterial;
  mat.uniforms.tDistort.value = distortTex;
  mat.uniforms.color.value = new THREE.Color(0.86, 0.9, 1.0);
  mat.uniforms.uStrength.value = 0.4;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.AdditiveBlending;
  reflector.renderOrder = 4;

  return {
    reflector,
    setStrength: (v: number) => {
      mat.uniforms.uStrength.value = v;
    }
  };
}
