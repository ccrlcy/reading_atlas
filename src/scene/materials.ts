import * as THREE from 'three';
import { DIM, OUTER_X, OUTER_Z } from './dimensions';
import {
  createBookSpineTexture,
  createMarbleFloorMaps,
  createPlasterTexture,
  createRailingTexture,
  createSkylightTexture,
  createWoodTexture,
  type MarbleMaps
} from './textures';

/**
 * Injects a baked vertical luminance gradient into a standard material:
 * the lower tiers sit in the shade of the balconies while the upper tiers
 * catch the skylight — a cheap, shader-only stand-in for bounced GI.
 */
export function applyVerticalLuminance<T extends THREE.Material>(mat: T, low: number, high: number): T {
  const lowS = low.toFixed(3);
  const highS = high.toFixed(3);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 vgWorld = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          vgWorld = instanceMatrix * vgWorld;
        #endif
        vgWorld = modelMatrix * vgWorld;
        vWorldY = vgWorld.y;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWorldY;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float vgH = clamp( vWorldY / ${DIM.height.toFixed(2)}, 0.0, 1.0 );
          diffuseColor.rgb *= mix( ${lowS}, ${highS}, smoothstep( 0.0, 1.0, vgH ) );
        }`
      );
  };
  mat.customProgramCacheKey = () => `vg-${lowS}-${highS}`;
  return mat;
}

export interface MaterialSet {
  marbleMaps: MarbleMaps;
  floor: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  cove: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  woodShelf: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodTable: THREE.MeshStandardMaterial;
  woodTableTop: THREE.MeshPhysicalMaterial;
  leather: THREE.MeshStandardMaterial;
  book: THREE.MeshStandardMaterial;
  railLong: THREE.MeshStandardMaterial;
  railShort: THREE.MeshStandardMaterial;
  skylight: THREE.MeshBasicMaterial;
  mullion: THREE.MeshStandardMaterial;
  lampShade: THREE.MeshStandardMaterial;
  lampShadeInner: THREE.MeshStandardMaterial;
  lampBrass: THREE.MeshStandardMaterial;
  bulb: THREE.MeshBasicMaterial;
  page: THREE.MeshStandardMaterial;
  bookCover: THREE.MeshStandardMaterial;
  goldFrame: THREE.MeshPhysicalMaterial;
  wallShell: THREE.MeshStandardMaterial;
  doorGlow: THREE.MeshBasicMaterial;
  sconceGlobe: THREE.MeshBasicMaterial;
}

export function createMaterials(aniso: number): MaterialSet {
  /* ---------- textures ---------- */
  const marbleMaps = createMarbleFloorMaps(3.8, 1024, aniso);
  const repX = (2 * OUTER_X) / 3.8;
  const repZ = (2 * OUTER_Z) / 3.8;
  for (const t of [marbleMaps.map, marbleMaps.roughnessMap, marbleMaps.bumpMap]) {
    t.repeat.set(repX, repZ);
    t.needsUpdate = true;
  }

  const plasterTex = createPlasterTexture(21, 256);
  plasterTex.repeat.set(2, 2);
  const woodMahogany = createWoodTexture('#4d2b17', '#221008', '#8f5a30', 7, 512);
  const woodOak = createWoodTexture('#58331a', '#281309', '#95633a', 11, 512);
  const woodOakTop = woodOak.clone();
  woodOakTop.center.set(0.5, 0.5);
  woodOakTop.rotation = Math.PI / 2;
  woodOakTop.repeat.set(1.6, 1.0);
  woodOakTop.needsUpdate = true;
  const woodDarkTex = createWoodTexture('#35200f', '#160b05', '#5a3a20', 19, 512);

  const bookSpine = createBookSpineTexture();
  const railLongTex = createRailingTexture(8, 1024, 320);
  const railShortTex = createRailingTexture(4, 432, 320);
  const skylightTex = createSkylightTexture(6, 20, 1024, 2048);

  /* ---------- materials ---------- */
  const floor = new THREE.MeshStandardMaterial({
    map: marbleMaps.map,
    roughnessMap: marbleMaps.roughnessMap,
    bumpMap: marbleMaps.bumpMap,
    bumpScale: 0.4,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.35
  });

  const plaster = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: plasterTex,
      color: 0xffffff,
      roughness: 0.58,
      metalness: 0.02,
      envMapIntensity: 0.55
    }),
    0.8,
    1.08
  );

  const ceiling = new THREE.MeshStandardMaterial({
    color: 0xe2d4bc,
    emissive: 0xfff2dc,
    emissiveIntensity: 0.055,
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide
  });

  const cove = new THREE.MeshStandardMaterial({
    color: 0xf6efe1,
    emissive: 0xfff6e6,
    emissiveIntensity: 0.3,
    roughness: 0.8,
    metalness: 0.0,
    side: THREE.DoubleSide
  });

  const brass = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      color: 0xcfa55c,
      roughness: 0.28,
      metalness: 0.92,
      envMapIntensity: 1.25
    }),
    0.83,
    1.08
  );

  const iron = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      color: 0x2b241d,
      roughness: 0.46,
      metalness: 0.55,
      envMapIntensity: 0.7
    }),
    0.78,
    1.05
  );

  const woodShelf = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: woodMahogany,
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.0,
      envMapIntensity: 0.4
    }),
    0.72,
    1.04
  );

  const woodDark = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: woodDarkTex,
      color: 0xffffff,
      roughness: 0.5,
      metalness: 0.0,
      envMapIntensity: 0.4
    }),
    0.78,
    1.02
  );

  const woodTable = new THREE.MeshStandardMaterial({
    map: woodOak,
    color: 0xffffff,
    roughness: 0.42,
    metalness: 0.0,
    envMapIntensity: 0.5
  });

  const woodTableTop = new THREE.MeshPhysicalMaterial({
    map: woodOakTop,
    color: 0xffffff,
    roughness: 0.3,
    metalness: 0.0,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMapIntensity: 0.9
  });

  const leather = new THREE.MeshStandardMaterial({
    color: 0x44291a,
    roughness: 0.56,
    metalness: 0.02,
    envMapIntensity: 0.45
  });

  const book = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: bookSpine,
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.02,
      envMapIntensity: 0.38
    }),
    0.66,
    1.06
  );

  const railLong = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: railLongTex,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.4,
      metalness: 0.45,
      envMapIntensity: 0.9
    }),
    0.76,
    1.04
  );

  const railShort = applyVerticalLuminance(
    new THREE.MeshStandardMaterial({
      map: railShortTex,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.4,
      metalness: 0.45,
      envMapIntensity: 0.9
    }),
    0.76,
    1.04
  );

  const skylight = new THREE.MeshBasicMaterial({
    map: skylightTex,
    color: new THREE.Color(1.0, 1.05, 1.15),
    fog: false,
    toneMapped: true
  });

  const mullion = new THREE.MeshStandardMaterial({
    color: 0xcbb994,
    emissive: 0xfff4de,
    emissiveIntensity: 0.02,
    roughness: 0.6,
    metalness: 0.1
  });

  const lampShade = new THREE.MeshStandardMaterial({
    color: 0x062e1d,
    emissive: 0x0c7a58,
    emissiveIntensity: 0.92,
    roughness: 0.09,
    metalness: 0.03,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
    envMapIntensity: 1.5
  });

  // Warm amber lining just inside the glass — seen from below, it gives the
  // emerald shade a 2700K inner glow instead of a flat mint shell.
  const lampShadeInner = new THREE.MeshStandardMaterial({
    color: 0x5a3a18,
    emissive: 0xffb066,
    emissiveIntensity: 0.7,
    roughness: 0.55,
    metalness: 0.0,
    side: THREE.BackSide
  });
  const lampBrass = new THREE.MeshStandardMaterial({
    color: 0xc99a4e,
    roughness: 0.2,
    metalness: 0.95,
    envMapIntensity: 1.3
  });

  const bulb = new THREE.MeshBasicMaterial({
    color: new THREE.Color(3.0, 1.9, 0.9),
    fog: false
  });

  const page = new THREE.MeshStandardMaterial({
    color: 0xf1e6cf,
    roughness: 0.9,
    metalness: 0.0
  });

  const bookCover = new THREE.MeshStandardMaterial({
    color: 0x3a2517,
    roughness: 0.62,
    metalness: 0.0
  });

  const goldFrame = new THREE.MeshPhysicalMaterial({
    color: 0xc79d52,
    roughness: 0.32,
    metalness: 0.9,
    clearcoat: 0.2,
    envMapIntensity: 1.2
  });

  const wallShell = new THREE.MeshStandardMaterial({
    color: 0x1d1712,
    roughness: 0.95,
    metalness: 0.0
  });

  const doorGlow = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.82, 0.74, 0.56),
    fog: false
  });

  const sconceGlobe = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.1, 1.42, 0.72),
    fog: false
  });

  return {
    marbleMaps,
    floor,
    plaster,
    ceiling,
    cove,
    brass,
    iron,
    woodShelf,
    woodDark,
    woodTable,
    woodTableTop,
    leather,
    book,
    railLong,
    railShort,
    skylight,
    mullion,
    lampShade,
    lampShadeInner,
    lampBrass,
    bulb,
    page,
    bookCover,
    goldFrame,
    wallShell,
    doorGlow,
    sconceGlobe
  };
}
