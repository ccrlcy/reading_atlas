import * as THREE from 'three';
import type { BuildingLayout, DoorSlot } from './BuildingLayout';
import type { RoomDoorAssignment } from './BuildingRoomRegistry';
import type { SharedBuilding } from './SharedBuilding';
import { standardMat } from './BuildingMaterials';

const MONO = '"IBM Plex Mono", "Pretendard", monospace';
const SANS = '"Pretendard", "Inter", sans-serif';
const SERIF = '"Hahmlet", "Newsreader", serif';

const PLAQUE_W = 0.54;
const PLAQUE_H = 0.3;
const PLAQUE_CANVAS_W = 640;
const PLAQUE_CANVAS_H = 356;

export interface BuildingDoorView {
  readonly slot: DoorSlot;
  readonly group: THREE.Group;
  setAssignment(assignment: RoomDoorAssignment | null): void;
  openCue(): void;
  closeCue(): void;
  update(dt: number): void;
  getOpenAmount(): number;
  dispose(): void;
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

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawBrassField(ctx: CanvasRenderingContext2D, w: number, h: number, dark: boolean): void {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (dark) {
    grad.addColorStop(0, '#4A3524');
    grad.addColorStop(0.5, '#3E2C1D');
    grad.addColorStop(1, '#33241A');
  } else {
    grad.addColorStop(0, '#D6AE64');
    grad.addColorStop(0.48, '#B88A44');
    grad.addColorStop(1, '#9A7237');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Brushed brass hairlines
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,240,210,0.06)' : 'rgba(40,24,10,0.05)';
    ctx.fillRect(0, y, w, 1);
  }
  // Engraved border
  ctx.strokeStyle = dark ? 'rgba(200,164,104,0.75)' : 'rgba(52,34,16,0.6)';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.strokeStyle = dark ? 'rgba(200,164,104,0.35)' : 'rgba(255,240,210,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, w - 40, h - 40);
}

function drawPlaque(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  slot: DoorSlot,
  assignment: RoomDoorAssignment | null
): void {
  ctx.clearRect(0, 0, w, h);
  const empty = !assignment;
  drawBrassField(ctx, w, h, empty);

  const ink = empty ? '#E4C88F' : '#2A1C10';
  const inkSoft = empty ? 'rgba(228,200,143,0.72)' : 'rgba(42,28,16,0.72)';

  ctx.textBaseline = 'middle';
  // Left block: ROOM / number / visibility badge
  ctx.textAlign = 'left';
  ctx.fillStyle = inkSoft;
  ctx.font = `500 26px ${MONO}`;
  ctx.fillText('R O O M', 44, 78);
  ctx.fillStyle = ink;
  ctx.font = `600 96px ${MONO}`;
  ctx.fillText(slot.roomNumber, 42, 170);
  ctx.font = `600 24px ${SANS}`;
  ctx.fillStyle = inkSoft;
  ctx.fillText(empty ? '공실 · EMPTY' : assignment.visibilityLabelKo, 44, 264);

  // Divider
  ctx.strokeStyle = inkSoft;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(236, 44);
  ctx.lineTo(236, h - 44);
  ctx.stroke();

  // Right block: room name / owner / meta
  const rx = 262;
  const maxW = w - rx - 36;
  if (assignment) {
    ctx.fillStyle = ink;
    ctx.font = `600 44px ${SERIF}`;
    ctx.fillText(fitText(ctx, assignment.space.name, maxW), rx, 108);
    ctx.font = `600 26px ${SANS}`;
    ctx.fillText(fitText(ctx, assignment.ownerLabel, maxW), rx, 170);
    ctx.font = `500 21px ${SANS}`;
    ctx.fillStyle = inkSoft;
    ctx.fillText(fitText(ctx, `${assignment.themeNameKo}`, maxW), rx, 214);
    ctx.font = `600 22px ${SANS}`;
    ctx.fillStyle = assignment.canEnter ? ink : '#7A2E1E';
    ctx.fillText(assignment.canEnter ? '입장 가능' : '소유자만 입장', rx, 262);
  } else {
    ctx.fillStyle = ink;
    ctx.font = `600 42px ${SERIF}`;
    ctx.fillText('빈 방', rx, 116);
    ctx.font = `500 23px ${SANS}`;
    ctx.fillStyle = inkSoft;
    ctx.fillText(fitText(ctx, '아직 배정된 개인 방이 없습니다', maxW), rx, 178);
    ctx.font = `500 20px ${SANS}`;
    ctx.fillText(fitText(ctx, 'MY LIBRARY에서 새 개인 방을 만들면', maxW), rx, 220);
    ctx.fillText(fitText(ctx, '이 문에 자동으로 배정됩니다', maxW), rx, 250);
  }
}

function drawNumberPlate(ctx: CanvasRenderingContext2D, w: number, h: number, number: string): void {
  drawBrassField(ctx, w, h, false);
  ctx.fillStyle = '#2A1C10';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 70px ${MONO}`;
  ctx.fillText(number, w / 2, h / 2 + 3);
}

/**
 * Builds one corridor doorway: walnut door leaf on a brass-banded frame, a warm
 * illuminated doorway recess (the door-open cue), an engraved brass room plaque
 * (number · name · owner · visibility) and a small occupied-room lamp above the lintel.
 *
 * Local space: wall plane at x = 0, inward normal +X, doorway centred on z = 0.
 */
export function createBuildingDoor(
  slot: DoorSlot,
  building: SharedBuilding,
  layout: BuildingLayout
): BuildingDoorView {
  const pal = building.palette;
  const w = layout.doorWidth;
  const h = layout.doorHeight;

  const group = new THREE.Group();
  group.name = `building_door_${slot.id}`;
  // Sits 5 cm proud of the wall plane so the leaf clears the walnut wainscoting.
  group.position.set(slot.x + slot.inwardSign * 0.05, 0, slot.z);
  group.rotation.y = slot.inwardSign === 1 ? 0 : Math.PI;

  const walnutDark = standardMat('#4A3322', 0.68, 0.05);
  const panelMat = standardMat('#6B4A32', 0.6, 0.06);
  const brass = standardMat(pal.brassHex, 0.34, 0.82);
  const leafMat = standardMat('#7A5639', 0.55, 0.07);

  /* Doorway recess: warm light plane that is revealed when the leaf swings open */
  const glowMat = standardMat('#33251A', 0.9, 0.0, {
    emissive: new THREE.Color(pal.glowHex),
    emissiveIntensity: 0.05
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), glowMat);
  glow.rotation.y = Math.PI / 2;
  glow.position.set(0.018, h / 2, 0);
  group.add(glow);

  /* Door frame: walnut jambs + lintel with a brass rule on the lintel */
  for (const s of [-1, 1]) {
    addBox(group, 0.2, h + 0.18, 0.14, 0.05, (h + 0.18) / 2, s * (w / 2 + 0.07), walnutDark);
  }
  addBox(group, 0.22, 0.17, w + 0.44, 0.05, h + 0.15, 0, walnutDark);
  addBox(group, 0.016, 0.035, w + 0.36, 0.165, h + 0.15, 0, brass, false);

  /* Hinged door leaf */
  const hinge = new THREE.Group();
  hinge.position.set(0.06, 0, -w / 2);
  group.add(hinge);
  addBox(hinge, 0.06, h - 0.06, w - 0.04, 0, (h - 0.06) / 2, w / 2, leafMat);
  // Raised panels on both faces + brass kick plate
  for (const faceX of [-0.034, 0.034]) {
    addBox(hinge, 0.014, 0.94, w - 0.36, faceX, 1.66, w / 2, panelMat, false);
    addBox(hinge, 0.014, 0.6, w - 0.36, faceX, 0.62, w / 2, panelMat, false);
    addBox(hinge, 0.018, 0.028, w - 0.36, faceX * 1.05, 1.17, w / 2, brass, false);
  }
  addBox(hinge, 0.016, 0.13, w - 0.32, 0.035, 0.15, w / 2, brass, false);
  // Brass lever handle (corridor face) + rose
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.024, 14), brass);
  rose.rotation.z = Math.PI / 2;
  rose.position.set(0.052, 1.04, w - 0.16);
  hinge.add(rose);
  addBox(hinge, 0.028, 0.028, 0.17, 0.078, 1.04, w - 0.23, brass, false);

  /* Over-door number plate */
  const numberTex = new THREE.CanvasTexture(
    (() => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 120;
      drawNumberPlate(c.getContext('2d')!, 320, 120, slot.roomNumber);
      return c;
    })()
  );
  numberTex.colorSpace = THREE.SRGBColorSpace;
  addBox(group, 0.03, 0.19, 0.45, 0.015, h + 0.36, 0, brass);
  const numberPlateMat = standardMat('#ffffff', 0.55, 0.08, { map: numberTex });
  const numberPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), numberPlateMat);
  numberPlate.rotation.y = Math.PI / 2;
  numberPlate.position.set(0.032, h + 0.36, 0);
  group.add(numberPlate);

  /* Occupied-room lamp above the lintel */
  const lampMat = standardMat('#FFF1D2', 0.3, 0.0, {
    emissive: new THREE.Color(pal.glowHex),
    emissiveIntensity: 0.08
  });
  addBox(group, 0.12, 0.032, 0.032, 0.06, h + 0.44, 0.44, brass, false);
  const lampCap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.046, 0.04, 10), brass);
  lampCap.position.set(0.11, h + 0.42, 0.44);
  group.add(lampCap);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.062, 14, 10), lampMat);
  lamp.position.set(0.11, h + 0.35, 0.44);
  group.add(lamp);

  /* Engraved room plaque on the wall pier beside the door */
  const plaqueCanvas = document.createElement('canvas');
  plaqueCanvas.width = PLAQUE_CANVAS_W;
  plaqueCanvas.height = PLAQUE_CANVAS_H;
  const plaqueCtx = plaqueCanvas.getContext('2d')!;
  const plaqueTex = new THREE.CanvasTexture(plaqueCanvas);
  plaqueTex.colorSpace = THREE.SRGBColorSpace;
  plaqueTex.wrapS = THREE.ClampToEdgeWrapping;
  plaqueTex.wrapT = THREE.ClampToEdgeWrapping;
  plaqueTex.anisotropy = 4;
  drawPlaque(plaqueCtx, PLAQUE_CANVAS_W, PLAQUE_CANVAS_H, slot, null);
  plaqueTex.needsUpdate = true;

  const plaqueZ = 1.09;
  addBox(group, 0.036, PLAQUE_H + 0.05, PLAQUE_W + 0.05, 0.02, 1.74, plaqueZ, brass);
  const plaqueMat = standardMat('#ffffff', 0.55, 0.08, { map: plaqueTex });
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(PLAQUE_W, PLAQUE_H), plaqueMat);
  plaque.rotation.y = Math.PI / 2;
  plaque.position.set(0.04, 1.74, plaqueZ);
  group.add(plaque);

  let openAmount = 0;
  let targetOpen = 0;

  // Doors sit flush on the wall plane; letting them cast directional shadows produces
  // shadow-map acne ladders on the plaster beside every jamb, so they stay shadow-free.
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) (obj as THREE.Mesh).castShadow = false;
  });

  const view: BuildingDoorView = {
    slot,
    group,
    setAssignment(assignment: RoomDoorAssignment | null): void {
      drawPlaque(plaqueCtx, PLAQUE_CANVAS_W, PLAQUE_CANVAS_H, slot, assignment);
      plaqueTex.needsUpdate = true;
      if (!assignment) {
        lampMat.emissive.set(pal.glowHex);
        lampMat.emissiveIntensity = 0.08;
      } else if (assignment.canEnter) {
        lampMat.emissive.set(pal.glowHex);
        lampMat.emissiveIntensity = 1.35;
      } else {
        lampMat.emissive.set('#8C8272');
        lampMat.emissiveIntensity = 0.22;
      }
    },
    openCue(): void {
      targetOpen = 1;
    },
    closeCue(): void {
      targetOpen = 0;
    },
    update(dt: number): void {
      if (Math.abs(targetOpen - openAmount) < 0.001) {
        openAmount = targetOpen;
      } else {
        openAmount += (targetOpen - openAmount) * (1 - Math.exp(-9 * dt));
      }
      hinge.rotation.y = openAmount * 1.72;
      glowMat.emissiveIntensity = 0.05 + openAmount * 1.7;
    },
    getOpenAmount(): number {
      return Number(openAmount.toFixed(3));
    },
    dispose(): void {
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      plaqueTex.dispose();
      numberTex.dispose();
      brass.dispose();
      walnutDark.dispose();
    }
  };
  return view;
}
