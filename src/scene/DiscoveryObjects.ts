/**
 * Reading Atlas — 3D Discovery Objects for the Peabody Atrium (PR #18).
 *
 * Places 10 lightweight, low-poly archival objects (BOOK, QUOTE, BOOKMARK,
 * NOTE, ARCHITECTURE) across the widened 12.8 m atrium with zero extra
 * real-time lights. Undiscovered items show a gentle brass halo ring that
 * softly dims once collected.
 */
import * as THREE from 'three';
import { DISCOVERY_ITEMS } from '../exploration/catalog';
import type { DiscoveryItem } from '../exploration/types';

interface DiscoveryEntry {
  item: DiscoveryItem;
  root: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beacon: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  discovered: boolean;
}

export class DiscoveryObjects {
  readonly group = new THREE.Group();
  private readonly entries: DiscoveryEntry[] = [];
  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private elapsed = 0;

  constructor(initialDiscoveredIds: Iterable<string> = []) {
    this.group.name = 'discovery-objects';
    const discoveredSet = new Set(initialDiscoveredIds);

    // Shared lightweight materials (no real-time lights added)
    const matLeather = new THREE.MeshStandardMaterial({ color: 0x5c2b22, roughness: 0.62, metalness: 0.08 });
    const matPaper = new THREE.MeshStandardMaterial({ color: 0xf1e9d6, roughness: 0.85, metalness: 0.02 });
    const matAged = new THREE.MeshStandardMaterial({ color: 0xe6dac0, roughness: 0.9, metalness: 0.0 });
    const matEmerald = new THREE.MeshStandardMaterial({ color: 0x164a37, roughness: 0.55, metalness: 0.12 });
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xc29c52, roughness: 0.34, metalness: 0.78 });
    this.sharedMats.push(matLeather, matPaper, matAged, matEmerald, matBrass);

    const geoBook = new THREE.BoxGeometry(0.24, 0.048, 0.32);
    const geoBand = new THREE.BoxGeometry(0.246, 0.052, 0.032);
    const geoCard = new THREE.BoxGeometry(0.24, 0.008, 0.17);
    const geoRibbon = new THREE.BoxGeometry(0.065, 0.006, 0.28);
    const geoTassel = new THREE.BoxGeometry(0.072, 0.01, 0.035);
    const geoPlaque = new THREE.CylinderGeometry(0.24, 0.26, 0.018, 24);
    const geoPlaqueInner = new THREE.CylinderGeometry(0.18, 0.18, 0.022, 24);
    const geoRing = new THREE.RingGeometry(0.28, 0.34, 28);
    geoRing.rotateX(-Math.PI / 2);
    const geoBeacon = new THREE.CylinderGeometry(0.016, 0.016, 0.36, 8);
    this.sharedGeos.push(geoBook, geoBand, geoCard, geoRibbon, geoTassel, geoPlaque, geoPlaqueInner, geoRing, geoBeacon);

    for (const item of DISCOVERY_ITEMS) {
      const root = new THREE.Group();
      root.name = `discovery:${item.id}`;
      root.position.set(item.x, item.y, item.z);
      root.rotation.y = item.yaw;
      root.userData = { discoveryId: item.id, kind: item.kind };

      if (item.kind === 'BOOK') {
        const body = new THREE.Mesh(geoBook, matLeather);
        body.position.y = 0.024;
        body.castShadow = true;
        body.receiveShadow = true;
        const band = new THREE.Mesh(geoBand, matBrass);
        band.position.y = 0.025;
        root.add(body, band);
      } else if (item.kind === 'QUOTE') {
        const slip = new THREE.Mesh(geoCard, matPaper);
        slip.position.y = 0.014;
        slip.receiveShadow = true;
        const seal = new THREE.Mesh(geoTassel, matEmerald);
        seal.position.set(0, 0.02, 0.05);
        root.add(slip, seal);
      } else if (item.kind === 'BOOKMARK') {
        const ribbon = new THREE.Mesh(geoRibbon, matEmerald);
        ribbon.position.y = 0.012;
        const tip = new THREE.Mesh(geoTassel, matBrass);
        tip.position.set(0, 0.014, 0.13);
        root.add(ribbon, tip);
      } else if (item.kind === 'NOTE') {
        const memo = new THREE.Mesh(geoCard, matAged);
        memo.position.y = 0.014;
        memo.rotation.y = 0.18;
        const clip = new THREE.Mesh(geoTassel, matBrass);
        clip.position.set(0, 0.021, -0.065);
        root.add(memo, clip);
      } else {
        // ARCHITECTURE — subtle low-profile brass floor medallion
        const base = new THREE.Mesh(geoPlaque, matBrass);
        base.position.y = 0.009;
        base.receiveShadow = true;
        const inner = new THREE.Mesh(geoPlaqueInner, matEmerald);
        inner.position.y = 0.01;
        root.add(base, inner);
      }

      const discovered = discoveredSet.has(item.id);
      const ringMat = new THREE.MeshBasicMaterial({
        color: discovered ? 0x6f7f75 : 0xd4b166,
        transparent: true,
        opacity: discovered ? 0.14 : 0.48,
        depthWrite: false,
        side: THREE.DoubleSide
      });
      const ring = new THREE.Mesh(geoRing, ringMat);
      ring.position.y = item.y > 0.2 ? 0.006 : 0.018;
      root.add(ring);

      // Hairline vertical glint only while undiscovered (aids sightline from a distance)
      const beaconMat = new THREE.MeshBasicMaterial({
        color: 0xe6ca85,
        transparent: true,
        opacity: discovered ? 0.0 : 0.22,
        depthWrite: false
      });
      const beacon = new THREE.Mesh(geoBeacon, beaconMat);
      beacon.position.y = 0.22;
      beacon.visible = !discovered;
      root.add(beacon);

      this.group.add(root);
      this.entries.push({ item, root, ring, ringMat, beacon, beaconMat, discovered });
    }
  }

  syncDiscovered(ids: Iterable<string>): void {
    const set = new Set(ids);
    for (const e of this.entries) {
      const done = set.has(e.item.id);
      if (done === e.discovered) continue;
      e.discovered = done;
      e.ringMat.color.setHex(done ? 0x6f7f75 : 0xd4b166);
      e.ringMat.opacity = done ? 0.14 : 0.48;
      e.beacon.visible = !done;
      e.beaconMat.opacity = done ? 0.0 : 0.22;
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    // Gentle, low-cost pulse solely on undiscovered rings
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (e.discovered) continue;
      const wave = 0.5 + 0.5 * Math.sin(this.elapsed * 2.1 + i * 0.9);
      e.ringMat.opacity = 0.28 + wave * 0.34;
      const s = 0.96 + wave * 0.1;
      e.ring.scale.set(s, s, 1);
      e.beaconMat.opacity = 0.14 + wave * 0.14;
    }
  }

  /** Raycast helper: returns discoveryId if an interactive mesh belongs to a discovery. */
  pickDiscoveryId(obj: THREE.Object3D | null): string | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (typeof cur.userData?.discoveryId === 'string') {
        return cur.userData.discoveryId;
      }
      cur = cur.parent;
    }
    return null;
  }

  dispose(): void {
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    for (const e of this.entries) {
      e.ringMat.dispose();
      e.beaconMat.dispose();
    }
  }
}
