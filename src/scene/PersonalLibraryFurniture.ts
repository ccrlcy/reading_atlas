import * as THREE from 'three';
import { getFurnitureSpec } from '../library/FurnitureCatalog';
import type { FurniturePlacement, SpaceThemeId } from '../library/LibrarySpace';

interface ThemePalette {
  woodPrimary: string;
  woodDark: string;
  fabric: string;
  fabricAlt: string;
  brass: string;
  emerald: string;
  rug: string;
  rugBorder: string;
}

const THEME_PALETTES: Record<SpaceThemeId, ThemePalette> = {
  'classic-library': {
    woodPrimary: '#6d482f',
    woodDark: '#472d1c',
    fabric: '#2b5844',
    fabricAlt: '#ddd4c2',
    brass: '#b88a44',
    emerald: '#1e4d3b',
    rug: '#7b3e33',
    rugBorder: '#c9a66b'
  },
  'modern-study': {
    woodPrimary: '#4a4039',
    woodDark: '#26211e',
    fabric: '#4a5359',
    fabricAlt: '#e4dfd6',
    brass: '#c49b52',
    emerald: '#2a5a48',
    rug: '#56524c',
    rugBorder: '#b88a44'
  },
  'cozy-reading-room': {
    woodPrimary: '#98714a',
    woodDark: '#6b4d30',
    fabric: '#627864',
    fabricAlt: '#f0e9da',
    brass: '#c4994f',
    emerald: '#2e6f56',
    rug: '#8f6c52',
    rugBorder: '#e2d3b5'
  }
};

function mat(color: string, roughness = 0.72, metalness = 0.05, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export function createPersonalFurnitureMesh(
  placement: FurniturePlacement,
  themeId: SpaceThemeId
): THREE.Group {
  const p = THEME_PALETTES[themeId] ?? THEME_PALETTES['classic-library'];
  const wood = mat(p.woodPrimary, 0.66, 0.04);
  const woodDark = mat(p.woodDark, 0.72, 0.04);
  const fabric = mat(p.fabric, 0.88, 0.02);
  const cream = mat(p.fabricAlt, 0.84, 0.02);
  const brass = mat(p.brass, 0.34, 0.82);
  const emeraldGlass = mat(p.emerald, 0.25, 0.1, {
    emissive: '#225943',
    emissiveIntensity: 0.45
  });
  const warmGlow = mat('#fff1cc', 0.35, 0.0, {
    emissive: '#ffd584',
    emissiveIntensity: 0.85
  });

  const group = new THREE.Group();
  group.name = `furniture_${placement.id}`;

  switch (placement.furnitureType) {
    case 'bookshelf': {
      addBox(group, 1.48, 2.12, 0.05, 0, 1.06, -0.18, woodDark);
      addBox(group, 0.06, 2.14, 0.42, -0.71, 1.07, 0, wood);
      addBox(group, 0.06, 2.14, 0.42, 0.71, 1.07, 0, wood);
      addBox(group, 1.5, 0.06, 0.44, 0, 2.12, 0, woodDark);
      const bookColors = ['#7c302b', '#1e4d3b', '#364d68', '#8c6a38', '#5c4234'];
      const shelfYs = [0.1, 0.54, 0.98, 1.42, 1.82];
      shelfYs.forEach((sy, idx) => {
        addBox(group, 1.38, 0.04, 0.38, 0, sy, 0, wood);
        if (idx < 4) {
          for (let b = 0; b < 7; b++) {
            const bh = 0.24 + ((b * 13 + idx * 7) % 5) * 0.025;
            const bx = -0.54 + b * 0.18;
            addBox(
              group,
              0.12,
              bh,
              0.24,
              bx,
              sy + 0.02 + bh / 2,
              0.02,
              mat(bookColors[(b + idx) % bookColors.length], 0.8),
              false
            );
          }
        }
      });
      break;
    }

    case 'desk': {
      addBox(group, 1.44, 0.06, 0.76, 0, 0.73, 0, wood);
      addBox(group, 1.34, 0.12, 0.66, 0, 0.64, 0, woodDark);
      for (const lx of [-0.62, 0.62]) {
        for (const lz of [-0.29, 0.29]) {
          addBox(group, 0.07, 0.68, 0.07, lx, 0.34, lz, woodDark);
        }
      }
      // Open book & brass pen tray on desk
      addBox(group, 0.34, 0.025, 0.24, -0.18, 0.775, 0.04, cream, false);
      addBox(group, 0.16, 0.018, 0.06, 0.32, 0.77, -0.12, brass, false);
      break;
    }

    case 'reading-chair': {
      addBox(group, 0.78, 0.18, 0.76, 0, 0.32, 0, fabric);
      addBox(group, 0.78, 0.56, 0.16, 0, 0.66, -0.3, fabric);
      addBox(group, 0.14, 0.34, 0.72, -0.34, 0.5, 0, fabric);
      addBox(group, 0.14, 0.34, 0.72, 0.34, 0.5, 0, fabric);
      addBox(group, 0.52, 0.08, 0.52, 0, 0.43, 0.04, cream);
      for (const lx of [-0.3, 0.3]) {
        for (const lz of [-0.28, 0.28]) {
          addBox(group, 0.06, 0.24, 0.06, lx, 0.12, lz, woodDark);
        }
      }
      break;
    }

    case 'chair': {
      addBox(group, 0.48, 0.06, 0.48, 0, 0.44, 0, wood);
      addBox(group, 0.42, 0.05, 0.42, 0, 0.48, 0, fabric, false);
      addBox(group, 0.46, 0.44, 0.06, 0, 0.68, -0.21, wood);
      for (const lx of [-0.19, 0.19]) {
        for (const lz of [-0.19, 0.19]) {
          addBox(group, 0.05, 0.44, 0.05, lx, 0.22, lz, woodDark);
        }
      }
      break;
    }

    case 'sofa': {
      addBox(group, 1.82, 0.24, 0.84, 0, 0.24, 0, fabric);
      addBox(group, 1.82, 0.52, 0.18, 0, 0.58, -0.33, fabric);
      addBox(group, 0.16, 0.38, 0.8, -0.83, 0.45, 0, fabric);
      addBox(group, 0.16, 0.38, 0.8, 0.83, 0.45, 0, fabric);
      addBox(group, 0.72, 0.1, 0.6, -0.38, 0.4, 0.05, cream);
      addBox(group, 0.72, 0.1, 0.6, 0.38, 0.4, 0.05, cream);
      for (const lx of [-0.78, 0.78]) {
        for (const lz of [-0.32, 0.32]) {
          addBox(group, 0.07, 0.12, 0.07, lx, 0.06, lz, woodDark);
        }
      }
      break;
    }

    case 'side-table': {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.045, 18), wood);
      top.position.y = 0.53;
      top.castShadow = true;
      top.receiveShadow = true;
      group.add(top);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.48, 12), woodDark);
      stem.position.y = 0.27;
      stem.castShadow = true;
      group.add(stem);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.04, 16), woodDark);
      base.position.y = 0.02;
      base.receiveShadow = true;
      group.add(base);
      // Ceramic teacup
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.07, 10), cream);
      cup.position.set(0.06, 0.59, 0.04);
      group.add(cup);
      break;
    }

    case 'table-lamp': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.04, 14), brass);
      base.position.y = 0.02;
      group.add(base);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 10), brass);
      stem.position.y = 0.24;
      group.add(stem);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.18, 16), emeraldGlass);
      shade.position.y = 0.5;
      shade.castShadow = true;
      group.add(shade);
      break;
    }

    case 'floor-lamp': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 16), brass);
      base.position.y = 0.02;
      group.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 1.46, 10), brass);
      pole.position.y = 0.76;
      pole.castShadow = true;
      group.add(pole);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.28, 18), warmGlow);
      shade.position.y = 1.56;
      shade.castShadow = true;
      group.add(shade);
      break;
    }

    case 'plant': {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.32, 14), mat('#a86446', 0.85));
      pot.position.y = 0.16;
      pot.castShadow = true;
      group.add(pot);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.55, 8), woodDark);
      trunk.position.y = 0.54;
      group.add(trunk);
      const leafMat = mat('#3e6844', 0.78);
      for (const [lx, ly, lz, lr] of [
        [0, 0.92, 0, 0.22],
        [-0.14, 0.82, 0.1, 0.16],
        [0.14, 0.84, -0.08, 0.17],
        [0.05, 1.02, 0.06, 0.15]
      ]) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(lr, 10, 8), leafMat);
        leaf.position.set(lx, ly, lz);
        leaf.scale.set(1.15, 0.82, 1.05);
        leaf.castShadow = true;
        group.add(leaf);
      }
      break;
    }

    case 'rug': {
      addBox(group, 2.58, 0.022, 1.78, 0, 0.011, 0, mat(p.rug, 0.94, 0.0), false);
      addBox(group, 2.34, 0.025, 1.54, 0, 0.013, 0, mat(p.rugBorder, 0.9, 0.0), false);
      addBox(group, 2.16, 0.027, 1.36, 0, 0.014, 0, mat(p.rug, 0.94, 0.0), false);
      break;
    }

    case 'frame': {
      // Easel legs
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.36, 0.045), wood);
        leg.position.set(side * 0.2, 0.66, 0.04);
        leg.rotation.x = -0.14;
        leg.rotation.z = side * 0.08;
        leg.castShadow = true;
        group.add(leg);
      }
      const rearLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.24, 0.045), woodDark);
      rearLeg.position.set(0, 0.58, -0.14);
      rearLeg.rotation.x = 0.26;
      group.add(rearLeg);
      addBox(group, 0.56, 0.68, 0.04, 0, 0.96, 0.08, brass);
      addBox(group, 0.46, 0.58, 0.046, 0, 0.96, 0.084, cream, false);
      addBox(group, 0.28, 0.34, 0.05, 0, 0.96, 0.088, mat('#486858', 0.85), false);
      break;
    }

    case 'ornament': {
      // Pedestal + brass armillary globe + stacked books
      addBox(group, 0.38, 0.56, 0.38, 0, 0.28, 0, woodDark);
      addBox(group, 0.42, 0.04, 0.42, 0, 0.58, 0, wood);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.05, 12), brass);
      stand.position.y = 0.625;
      group.add(stand);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), cream);
      globe.position.y = 0.77;
      globe.castShadow = true;
      group.add(globe);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.012, 8, 20), brass);
      ring.position.y = 0.77;
      ring.rotation.x = 0.6;
      group.add(ring);
      break;
    }
  }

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
