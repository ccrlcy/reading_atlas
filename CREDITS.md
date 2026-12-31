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

## 3D character (Phase 2)
- **Male reader** — `public/models/reader_male.glb`: Reading Atlas original character, modelled from the
  approved turn-around sheet ([`docs/concepts/character-male-turnaround.jpg`](docs/concepts/character-male-turnaround.jpg))
  with Tripo3D (image-to-3D), then optimized with glTF-Transform: 239,878 → **35,980 tris** (24,283 vertices),
  4096² → three **1024² WebP** PBR maps (base colour · normal · metallic-roughness), 15.99 MB → **1.14 MB**.
  One material / one draw call, no Draco — decoded natively by Three.js `GLTFLoader`.
- A 76,760-tri / 2048² variant was rendered side-by-side for the close-up review and showed no visible gain over
  the 1.14 MB file (the stylized face softness is in the source sculpt), so the single lightweight GLB ships for
  both High and Standard tiers.

## Reading Atlas
- Phase 1 vertical slice — standalone repository `ccrlcy/reading_atlas`, built fresh with no code,
  shaders, textures or UI carried over from any other project.
- Phase 2 (in progress) — male reader character placed in the Peabody atrium; everything else still procedural.
