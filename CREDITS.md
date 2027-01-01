# Credits & Licences

## Runtime & build
- **Three.js** `0.188.0` — MIT License (OrbitControls, Reflector, EffectComposer, UnrealBloomPass, OutputPass, RoomEnvironment, BufferGeometryUtils)
- **Vite** `7.x` — MIT License
- **TypeScript** `5.9` — Apache-2.0 License

## Typefaces (self-hosted via Fontsource, SIL Open Font License 1.1)
- **Newsreader** (Production Type) — display serif
- **Hahmlet** (Kil Hyung-jin, Sandoll) — Korean display serif
- **Inter** (Rasmus Andersson) — UI sans
- **Pretendard** (Kil Hyung-jin) — Korean UI sans
- **IBM Plex Mono** (IBM) — plate metadata mono

## Imagery & textures
- **Zero third-party textures or 3D models.** Every map in this project — black-and-white marble inlay
  (albedo, roughness, bump), mahogany/oak grain, painted cream cast iron, book-spine bindings, neo-Grec
  fretwork balustrade alpha panels, coffered laylight glass and glow sprites — is generated procedurally
  at runtime on `<canvas>` in `src/scene/textures.ts` (seeded, deterministic).
- Architectural proportions (61 ft atrium, 25 × 75 ft skylight, 5 balcony tiers / 6 stack levels, 1878,
  Edmund G. Lind, c. 300,000 volumes) follow the public historical record of the George Peabody Library,
  Baltimore. Reference photographs of the interior were consulted for atmosphere only and are not
  embedded in the build.

## 3D characters (Phase 2 · v4 rigged, PR #14)
All four v4 readers are Reading Atlas originals made with **Tripo3D** (`faithpip1212` Pro) from the approved
2020s turn-around sheets ([`docs/concepts/character-male-turnaround.jpg`](docs/concepts/character-male-turnaround.jpg) ·
[`docs/concepts/character-female-turnaround.jpg`](docs/concepts/character-female-turnaround.jpg)):
HD H3.5 image-to-3D → retopology (80,000 tris) → Mixamo humanoid auto-rig → GLB export → **glTF-Transform 4.5.1**
(`resize 1536` → `webp --quality 82` → `simplify --ratio 0.65 --error 0.001`). No Draco, one material / one draw call,
decoded natively by Three.js `GLTFLoader`.
- **Male reader 20s** — `public/models/reader_male.glb`: 10,446,228 B → **3,023,088 B (2.88 MB)**, 79,996 → **51,974 tris**
  (41,133 vertices), skin with **66 joints** (65 `mixamorig:*` + `neutral_bone`), 4K → three **1536² WebP** PBR maps
  (base colour · normal · metallic-roughness), normalised to **1.70 m** in-engine.
- **Female reader 20s** — `public/models/reader_female.glb`: 9,365,608 B → **3,769,760 B (3.60 MB)**, 79,996 → **51,996 tris**
  (46,300 vertices), skin with **65 `mixamorig:*` joints**, three **1536² WebP** PBR maps, normalised to **1.62 m**.
  Source note: Tripo's rig export swapped its two UV sets; the source GLB was patched so `TEXCOORD_0` points at the
  intact UV set (verified by independent software render and in-engine Three.js capture).
- Both files preserve `skin`, `JOINTS_0`, `WEIGHTS_0` (weights sum 1.0, no zero-weight vertices), every `mixamorig:*`
  bone name and `TEXCOORD_0` UVs after optimisation. The rig is live (`attachAnimationMixer` hook ready); animation
  clips are not included yet, so idle/walk/sit remain the procedural approximation.
- The earlier v3 static placeholder (35,980 tris / 1024² WebP / 1.14 MB, no rig) was replaced by the v4 male GLB.

## Reading Atlas
- Phase 1 vertical slice — standalone repository `ccrlcy/reading_atlas`, built fresh with no code,
  shaders, textures or UI carried over from any other project.
- Phase 2 (in progress) — male reader character placed in the Peabody atrium; everything else still procedural.
