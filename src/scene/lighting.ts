import * as THREE from 'three';
import type { MaterialSet } from './materials';

export type ThemeMode = 'day' | 'dusk';

export interface LightingBindings {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  mats: MaterialSet;
  godrayColor: { value: THREE.Color };
  godrayOpacity: { value: number };
  dustColor: { value: THREE.Color };
  dustOpacity: { value: number };
  lampHaloColor: { value: THREE.Color };
  lampHaloOpacity: { value: number };
  sconceHaloColor: { value: THREE.Color };
  sconceHaloOpacity: { value: number };
  poolMat: THREE.MeshBasicMaterial;
  setBloomStrength: (v: number) => void;
}

interface NumTrack {
  cur: number;
  day: number;
  dusk: number;
  apply: (v: number) => void;
}

interface ColorTrack {
  cur: THREE.Color;
  day: THREE.Color;
  dusk: THREE.Color;
  apply: (c: THREE.Color) => void;
}

function snapTrack(t: NumTrack, which: 'day' | 'dusk'): void {
  t.cur = t[which];
}

export class LightingRig {
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  private numTracks: NumTrack[] = [];
  private colorTracks: ColorTrack[] = [];
  private t = 0;
  private target = 0;
  mode: ThemeMode = 'day';

  constructor(b: LightingBindings) {
    const { scene, mats } = b;

    /* ---------------- lights ---------------- */
    this.hemi = new THREE.HemisphereLight(0xdfe9fb, 0x7a6450, 0.42);
    this.hemi.position.set(0, 18, 0);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xeef4ff, 1.35);
    this.sun.position.set(3.5, 28, 6);
    this.sun.target.position.set(0, 0, -1);
    scene.add(this.sun);
    scene.add(this.sun.target);

    // warm bounce from the marble floor back up into the arches & balconies
    const bounce = new THREE.DirectionalLight(0xffdcb4, 0.5);
    bounce.position.set(0, -6, 1.5);
    bounce.target.position.set(0, 10, 0);
    scene.add(bounce);
    scene.add(bounce.target);

    // two soft fills along the nave, standing in for inter-reflection off the cream iron
    const fillPositions: [number, number, number][] = [
      [0, 6.8, -4.6],
      [0, 6.8, 4.6]
    ];
    const fills = fillPositions.map(([x, y, z]) => {
      const l = new THREE.PointLight(0xfff0dc, 11, 22, 2);
      l.position.set(x, y, z);
      scene.add(l);
      return l;
    });

    // warm practical lights — kept to three, aligned with the widened reading table rows
    const lampPositions: [number, number, number][] = [
      [-3.6, 1.45, 2.2],
      [3.6, 1.45, -2.2],
      [0.0, 1.45, -6.4]
    ];
    const warmLights = lampPositions.map(([x, y, z]) => {
      const l = new THREE.PointLight(0xffab5e, 4.5, 10.5, 2);
      l.position.set(x, y, z);
      scene.add(l);
      return l;
    });

    /* ---------------- numeric tracks ---------------- */
    const num = (day: number, dusk: number, apply: (v: number) => void): void => {
      this.numTracks.push({ cur: day, day, dusk, apply });
    };

    num(0.5, 0.22, (v) => (this.hemi.intensity = v));
    num(1.05, 0.24, (v) => (this.sun.intensity = v));
    num(0.5, 0.24, (v) => (bounce.intensity = v));
    fills.forEach((l) => num(9, 2.8, (v) => (l.intensity = v)));
    warmLights.forEach((l, i) => {
      const dayI = [1.9, 1.7, 1.25][i];
      const duskI = [6.0, 5.5, 4.2][i];
      num(dayI, duskI, (v) => (l.intensity = v));
    });
    num(0.36, 0.1, (v) => (scene.environmentIntensity = v));
    num(0.78, 0.88, (v) => (b.renderer.toneMappingExposure = v));
    num(0.18, 0.42, (v) => b.setBloomStrength(v));

    num(0.055, 0.012, (v) => (mats.ceiling.emissiveIntensity = v));
    num(0.3, 0.05, (v) => (mats.cove.emissiveIntensity = v));
    num(0.85, 2.3, (v) => (mats.lampShade.emissiveIntensity = v));
    num(0.62, 1.6, (v) => (mats.lampShadeInner.emissiveIntensity = v));
    num(0.02, 0.005, (v) => (mats.mullion.emissiveIntensity = v));
    num(0.26, 0.52, (v) => (b.poolMat.opacity = v));
    num(0.105, 0.055, (v) => (b.godrayOpacity.value = v));
    num(0.6, 0.5, (v) => (b.dustOpacity.value = v));
    num(0.3, 0.62, (v) => (b.lampHaloOpacity.value = v));
    num(0.36, 0.82, (v) => (b.sconceHaloOpacity.value = v));

    /* ---------------- colour tracks ---------------- */
    const col = (day: number, dusk: number, apply: (c: THREE.Color) => void): void => {
      const d = new THREE.Color(day);
      this.colorTracks.push({ cur: d.clone(), day: d, dusk: new THREE.Color(dusk), apply });
    };

    col(0xdfe9fb, 0x3b4a72, (c) => this.hemi.color.copy(c));
    col(0x9b8064, 0x221812, (c) => this.hemi.groundColor.copy(c));
    col(0xeef4ff, 0x8ea2d8, (c) => this.sun.color.copy(c));
    col(0xfff0dc, 0xffcf9a, (c) => fills.forEach((l) => l.color.copy(c)));
    col(0xffdcb4, 0xffb070, (c) => bounce.color.copy(c));
    col(0xffb066, 0xffa850, (c) => warmLights.forEach((l) => l.color.copy(c)));

    // background + fog
    col(0xd9d2c3, 0x07070b, (c) => scene.background = c.clone());
    col(0xcfc8b9, 0x12131c, (c) => {
      if (scene.fog) scene.fog.color.copy(c);
    });

    // skylight glass: bright cool daylight ↔ deep twilight blue
    const skyDay = new THREE.Color(1.0, 1.05, 1.15);
    const skyDusk = new THREE.Color(0.055, 0.07, 0.14);
    this.colorTracks.push({
      cur: skyDay.clone(),
      day: skyDay,
      dusk: skyDusk,
      apply: (c) => mats.skylight.color.copy(c)
    });

    col(0xfff6e6, 0x6d7fb8, (c) => mats.cove.emissive.copy(c));
    col(0xfff2dc, 0x38446e, (c) => mats.ceiling.emissive.copy(c));
    col(0xfff4de, 0x2c3557, (c) => mats.mullion.emissive.copy(c));
    col(0x0c7a58, 0x27a878, (c) => mats.lampShade.emissive.copy(c));

    // HDR practicals
    const hdr = (r: number, g: number, bl: number) => new THREE.Color(r, g, bl);
    const bulbDay = hdr(2.6, 1.55, 0.62);
    const bulbDusk = hdr(3.0, 1.66, 0.56);
    this.colorTracks.push({
      cur: bulbDay.clone(),
      day: bulbDay,
      dusk: bulbDusk,
      apply: (c) => mats.bulb.color.copy(c)
    });
    const globeDay = hdr(2.1, 1.42, 0.72);
    const globeDusk = hdr(3.0, 1.9, 0.8);
    this.colorTracks.push({
      cur: globeDay.clone(),
      day: globeDay,
      dusk: globeDusk,
      apply: (c) => mats.sconceGlobe.color.copy(c)
    });
    const doorDay = hdr(0.82, 0.74, 0.56);
    const doorDusk = hdr(0.16, 0.19, 0.32);
    this.colorTracks.push({
      cur: doorDay.clone(),
      day: doorDay,
      dusk: doorDusk,
      apply: (c) => mats.doorGlow.color.copy(c)
    });

    // atmosphere colour tracks
    col(0xc9dcff, 0x5169b8, (c) => b.godrayColor.value.copy(c));
    col(0xfff7e8, 0xffd9a8, (c) => b.dustColor.value.copy(c));
    col(0xffc27a, 0xffa94e, (c) => b.lampHaloColor.value.copy(c));
    col(0xffc985, 0xffb055, (c) => b.sconceHaloColor.value.copy(c));
    col(0xffad55, 0xff983a, (c) => b.poolMat.color.copy(c));

    // fog distances
    const fog = new THREE.Fog(0xcfc8b9, 30, 120);
    scene.fog = fog;
  }

  setShadows(enabled: boolean): void {
    this.sun.castShadow = enabled;
  }

  setMode(mode: ThemeMode, instant = false): void {
    this.mode = mode;
    this.target = mode === 'day' ? 0 : 1;
    if (instant) {
      this.t = this.target;
      for (const tr of this.numTracks) snapTrack(tr, mode);
      for (const tr of this.colorTracks) tr.cur.copy(tr[mode]);
      this.applyAll();
    }
  }

  private applyAll(): void {
    for (const tr of this.numTracks) tr.apply(tr.cur);
    for (const tr of this.colorTracks) tr.apply(tr.cur);
  }

  update(dt: number): void {
    if (Math.abs(this.target - this.t) > 0.001) {
      const k = 1 - Math.exp(-dt * 2.8);
      this.t += (this.target - this.t) * k;
      if (Math.abs(this.target - this.t) < 0.002) this.t = this.target;
      for (const tr of this.numTracks) {
        tr.cur = tr.day + (tr.dusk - tr.day) * this.t;
        tr.apply(tr.cur);
      }
      for (const tr of this.colorTracks) {
        tr.cur.lerpColors(tr.day, tr.dusk, this.t);
        tr.apply(tr.cur);
      }
    }
  }
}
