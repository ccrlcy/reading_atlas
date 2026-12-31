# Reading Atlas — 세계 도서관 · 철학 광장

고대~현대 세계 유명 도서관과 철학자들의 광장·카페를 **게임처럼 이동하며** 독서·철학·사색을 경험하는 **독립 3D 웹서비스** 프로젝트입니다.

> 다른 프로젝트(마루 등)와 코드·디자인·UI 컬러 시스템을 공유하지 않으며, 외부 3D 웹·에디토리얼 리서치를 기반으로 새롭게 설계합니다.

## Phase 1 — George Peabody Library (Baltimore, 1878) 수직 슬라이스

`feat/peabody-phase-1` 브랜치에 구현된 첫 번째 3D 공간입니다. Three.js (WebGL2) + Vite + TypeScript로
**외부 텍스처·모델 없이 100% 브라우저 절차적 생성**으로 구축했으며, 비용은 $0입니다.

### 실행

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # http://127.0.0.1:4173
```

### 공간 실측 비례 (George Peabody Library, 1878, Edmund G. Lind)

| 항목 | 값 |
| --- | --- |
| 아트리움 높이 (바닥 → 천창) | 61 ft · 18.6 m |
| 천창(laylight) 스팬 | 25 × 75 ft · 7.6 × 22.9 m |
| 서가 구조 | 지상 1층 + 주철 발코니 5개 층 = 6단 |
| 장서 | 약 300,000권 |

### 장면 구성 (`src/scene/`)

| 파일 | 역할 |
| --- | --- |
| `dimensions.ts` | 실측 치수 상수 (미터 단위) — 아트리움 7.6 × 22.9 × 18.6 m, 6개 층 |
| `textures.ts` | 절차적 CanvasTexture: 흑백 대리석 인레이(Albedo/Roughness/Bump), 마호가니·오크, 크림 주철 페인트, 책등 장정, 네오-그레크 철제 난간(알파 컷아웃), 코퍼 천창, 글로우 스프라이트 |
| `materials.ts` | PBR 재질 + `applyVerticalLuminance()` — 층별 베이크드 세로 광량 그라디언트(간접광 근사) |
| `architecture.ts` | 대리석 바닥(황동 인레이), 발코니 슬래브·덴틸 코스·황동 비드, 홈이 파인 주철 기둥 108개(Instanced), 난간 패널, 5층 아치 스팬드럴, 코브 천장·천창·코퍼 멀리언, 끝단 아치 포털 |
| `books.ts` | 6개 층 × 4면 서가 캐러셀(Instanced) + 32,084권의 장정 책(InstancedMesh 1 draw call, 15색 팔레트·세트 장정) |
| `furniture.ts` | 긴 열람 책상 8개(원목 Physical clearcoat), 의자 24개, 에메랄드 뱅커 램프 16개, 펼친 책·책 더미, 벽면 스콘 |
| `atmosphere.ts` | 기울어진 볼류메트릭 빛기둥 5개(커스텀 ShaderMaterial, Additive), 부유 먼지 700개, 램프·스콘 글로우 |
| `lighting.ts` | Day 6500K ↔ Dusk 2700K 트랙 보간(조명·천창·노출·블룸·안개·먼지), 실시간 포인트 라이트 5개 + 방향광/바운스 |
| `reflection.ts` | 대리석 바닥용 Fresnel 가중 평면 반사(Reflector 커스텀 셰이더, High 티어 전용) |
| `postfx.ts` | EffectComposer: RenderPass → UnrealBloomPass(하이라이트 선택적) → OutputPass(ACESFilmic) |
| `cameraRig.ts` | OrbitControls + 카메라 프리셋 6개(Entrance / Central Aisle / Reading Table / Gallery Tier 3 / Skylight Look-Up / Reader) 이징 전환 |
| `reader.ts` | Phase 2 남성 열람자 캐릭터 — `public/models/reader_male.glb`(35,980 tris · 1024² WebP PBR 3장 · 1.14 MB) 로드·정규화(1.70 m, 발바닥 y=0), 중앙 통로 히어로 책상 옆 배치, Day/Dusk 재질 보정, 미세 호흡(±0.4 % · 4.5 s)· sway·시선 드리프트 |
| `PeabodyScene.ts` | 씬 오케스트레이션, 품질 티어 전환(High/Standard), 리사이즈, 통계 |

### UI (`src/ui/overlay.ts`, `src/style.css`)

`docs/GRAPHICS_AND_UI_SPEC.md`의 에디토리얼 뮤지엄 토큰을 사용합니다 — 그림자 0, 각진 모서리(0–1px),
1px 헤어라인, Newsreader + Hahmlet / Inter + Pretendard / IBM Plex Mono (Fontsource로 자체 호스팅).

- 좌상단 도판 배지 `PL.01 · 1878 · BALTIMORE · 61 FT ATRIUM`
- 우상단 `Architectural Dossier` 슬라이드 드로어(기본 닫힘) · `Hide UI`
- 하단 카메라 프리셋 스트립 · `Day · 6500K / Dusk · 2700K` 토글 · `High / Standard` 품질 티어
- 모바일 `360×640`: 프리셋 가로 스크롤, 겹침 없음

### 품질 티어

| 티어 | 조건 | 구성 |
| --- | --- | --- |
| **High** | 데스크톱 기본 (≥ 900px, 비터치) | 블룸 + ACES OutputPass, 그림자(2048), 평면 반사(768px RT), DPR ≤ 2 |
| **Standard** | 모바일·터치 자동 기본 | 그림자·반사·블룸 비활성, 세로 광량 그라디언트·빛기둥·먼지 유지, DPR ≤ 1.5 |

### 캡처·검증

`scripts/capture.py` (Playwright + headless Chromium/SwiftShader)가 빌드된 `dist/`를 띄우고
스크린샷, 콘솔/페이지 오류, 실패 네트워크 요청, 렌더 통계, UI 겹침을 확인합니다.

```bash
npm run build
python3 scripts/capture.py            # → /workspace/browser/reading-atlas-peabody-*.png
```

### Phase 2 — 남성 열람자 캐릭터 (2026-12-31)

- **에셋**: `public/models/reader_male.glb` — 35,980 tris / 24,283 verts / 1 드로우콜 / 3×1024² WebP PBR(컬러·노멀·메탈러프), 1.14 MB. Draco·외부 CDN 없이 `GLTFLoader`로 네이티브 로드.
- **배치**: 왼쪽 히어로 열람 책상(x −1.55, z 2.2) 통로 쪽 옆, `x −0.62 · z 2.62 · yaw −0.34` (책상 상판 끝 x −1.07에서 8.7 cm 여유, 발바닥 y = 0.0000, 키 1.700 m).
- **아이들 모션**: 호흡 `scale.y ±0.4 %` · 4.5 s(발바닥 고정), 미세 sway ±0.24°/±0.18°, 시선 드리프트 ±0.34° — 렌더 루프의 `elapsed` 기반.
- **프리셋**: 기존 5개 + `06 Reader` (열람자 클로즈업, 3/4 바디).
- **재질**: `envMapIntensity` Day 0.55 / Dusk 1.35, normalScale 0.9 — 6500K 주간·2700K 황혼 모두에서 과노출·암부 없음.
- **검증**: `scripts/verify_phase2_reader.py` (Playwright, 라이브) — 콘솔/페이지/네트워크 오류 0, GLB 200·1,137,732 B, 호흡 진폭 실측, 품질/테마 토글, 스크린샷 4종.

### 알려진 한계 (Phase 1.5 업그레이드 후보)

- 간접광은 셰이더 세로 광량 그라디언트 + 바운스 방향광 근사이며, Blender Cycles 베이크드 라이트맵(1024²–2048²)은 아직 없습니다.
- 주철 기둥 머리·난간 프릿워크는 절차적 지오메트리/텍스처 수준이며, 스캔 PBR(Poly Haven CC0)이나 수제 노멀맵은 아직 적용하지 않았습니다.
- 책은 InstancedMesh 박스 + 장정 텍스처(32,084권)로, 개별 양장본 모델·페이지 넘김은 Phase 2 범위입니다.
- 걷기 이동·3D 책 펼치기·앰비언트 오디오·여백 노트는 Phase 2–3 로드맵입니다.

## 문서
- [`docs/PLAN.md`](docs/PLAN.md) — 초기 컨셉, 시장 벤치마크, UX 루프, 로드맵
- [`docs/GRAPHICS_AND_UI_SPEC.md`](docs/GRAPHICS_AND_UI_SPEC.md) — 2026 외부 사례 기반 3D 그래픽 파이프라인, 신규 UI 컬러 팔레트, Phase 0~3 스펙
- [`CREDITS.md`](CREDITS.md) — 오픈소스·서체·레퍼런스 출처
