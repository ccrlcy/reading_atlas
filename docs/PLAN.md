# Reading Atlas — 세계 도서관 · 철학 광장 마스터 기획서

> 최종 업데이트: **2027-01-02** (`main` 기준 **`13b5dfd` — PR #24 `fix/opening-cinematic-qa` 머지** · PR #27 `feature/character-rig-animation` 검증 반영, **미머지·미배포** · **PR #21 `671d5ad` · PR #22 `41ba384` · PR #23 `712fad1` 머지** · **PR #13 머지 `0d4a663` · D1 `0002_creator_studio.sql` 적용** · **PR #14 머지 `49397d3` · 라이브 Worker `e6d7d64c`** · **PR #15 머지 `b013162` · D1 `0003_personal_exhibitions.sql` 적용 · 라이브 Worker `39ee003c`** · **PR #16 머지 `63c9bff` · 라이브 배포 (피바디 그랜드 아트리움 12.8m 폭 확장 — 최초 Worker `3d011fb4`)** · **PR #17 머지 `3ef0284` · 라이브 배포 (모바일 분리형 카메라 · 플로팅 조이스틱 — PR #16 합본 Worker `1dc67bf0`)** · **PR #18·#19 머지 `ea706ad` · 라이브 Worker `180c7456`**)  
> 저장소: **`ccrlcy/reading_atlas`** (공개 · **완전 독립 프로젝트** — 타 프로젝트와 코드·색상·에셋 일절 비공유)

---

## 0. 현재 진행 현황 (2027-01-02 기준)

| 단계 | 내용 | 상태 | 커밋 / PR |
| --- | --- | --- | --- |
| **독립 저장소 정리** | 옛 혼입 문서 제거, 독립 그래픽/UI 스펙 반영, 옛 원격 브랜치 정리 완료 | **완료** | `7020aaa` |
| **40곳 건축 아카이브** | 고대~현대 유명 도서관·철학 광장/카페 40곳, 도판 105컷(JPG), 실제 도면 17곳, 출처/라이선스 표기 | **완료** | PR #1 (`55d8ac4`) |
| **Library World 게임 기획** | 압박 없는 코지 3D 소셜 게임 구조, 5대 행동, 4~5등신 성인 친화형 캐릭터 방향 확정 | **완료** | `13bd053`, `d902a7a` |
| **공식 기준 캐릭터 시트** | 20대 초반 남/여 3면 턴어라운드 시트 (오트밀·아이보리·세이지·탄 가죽) | **완료** | `f460ada` |
| **Phase 1: 3D 버티컬 슬라이스** | **조지 피바디 도서관 (1878)** Three.js 실시간 앱 (61ft 아트리움, 5층 발코니, 32,084권 `InstancedMesh`, Day/Dusk, 빛기둥, 대리석 Fresnel 반사, 신규 에디토리얼 UI, 콘솔/셰이더 오류 0건) | **완료** | PR #2 (`50b86ba`) |
| **Phase 1 무료 라이브 배포** | **`https://reading-atlas.ccrlcy.workers.dev`** (Cloudflare Workers Free, $0) | **완료** | `21d3b9a` |
| **Phase 1.5 다듬기 + 버그 수정** | 주간 헤더 페이퍼 미스트 스크림, 모바일 프리셋 스크롤 큐, 에메랄드 뱅커 램프·의자 세로 살 보강, **카메라 바닥 클램프(`minY ≥ 0.55`)** | **완료** | `ef04d8d` |
| **Phase 2 명세 & 초기 정적 GLB 투입** | [`CHARACTER_SPEC.md`](CHARACTER_SPEC.md) + 1세대 `public/models/reader_male.glb`(1.14 MB, 36k tris, 1024² WebP PBR) 피바디 중앙 통로 배치 · `06 Reader` 프리셋 | **완료** | `2593944`, `8cf8d7b`, `d895ec2` |
| **핵심 게임플레이 v1 (M1~M4)** | `WALK` 3인칭 추적·WASD/가상 조이스틱·AABB 충돌 · 39개 앵커·고전 명문장 12편(EN/KO)·5/15/25분 사색 타이머·절차적 앰비언트 · `MY STUDY`(문장 도감/여백 노트/MD 내보내기) · `ATLAS · 40` 허브·비언어 교류 칩(`Wave/Nod/Sit Quietly`) | **완료 · 라이브 배포** | PR #3 (`87d1a6e`) · Worker `28e3315a` |
| **개인 도서관·개인 방 3D 시스템** | 독립형 개인 도서관 + 공동 건물 내 개인 방, 12종 가구 카탈로그·에디터(드래그/회전/크기/삭제), 3종 테마, `reading_atlas_spaces_v1` 로컬 저장 | **완료 (머지)** | PR #5 (`6086aa4`) |
| **도서관 캐릭터 상호작용** | 3인칭 캐릭터 이동·OBB 충돌·가구 상호작용(앉기/책상/서가)·벽 오클루전 카메라 | **완료 (머지)** | PR #6 (`de659ee`) |
| **공동 건물 복도·번호 방문** | `classic-hall` 공동 복도(로비→복도→휴식 라운지), 번호 매긴 방 문 배정·입장/퇴장 흐름, 절차적 재질(회벽·월넛 세장·에메랄드 러너·창호·황동 스콘) | **완료 (머지)** | PR #7 (`884f17b`) |
| **개인 방 3D 그래픽 리빌드** | 개인 방·개인 도서관 내부를 공동 건물 수준으로 재구축(3테마 플라스터·판재 마루·몰딩·창살 창·빛기둥·러그·스콘, 가구 디테일, 에디터/보행 벽 오클루전 전면 수정) | **완료 · 라이브 배포** | PR #8 (`c4f1107`) · Worker `fdb7f325` |
| **3단계: 독서·콘텐츠 발견 시스템** | 퍼블릭 도메인 고전 **28선 · 4개 컬렉션**(스토아·동양·문학·철학), 서가 `[E]` **Shelf Collection / Book Picker**(컬렉션 탭·추천/읽은 책·제목/저자 검색), Book Reader 컬렉션 빵·같은 서가 이전/다음 책·1탭 문장 수집·`MY STUDY에서 보기`, `MY STUDY` 진도 요약·컬렉션 필·추천 미열람·`다시 읽기`, `readBookIds` 추가 호환 저장·컬렉션 라벨 MD 내보내기 | **완료 · 라이브 배포** | PR #9 (`599702b`) · Worker `ba662cc3` |
| **ATLAS · 40 사진·도면 시각화 리빌드** | 텍스트 목록이던 `ATLAS · 40`을 뮤지엄급 시각 아카이브로 리빌드 — 도판 105컷 경량 WebP(5.9 MB)·카드 표지 썸네일 40·실제 도면 17곳 전용 뷰(원본 비율 ↔ 확대 보기), 16:10 사진 카드·`LIVE 3D`/`COMING SOON`/`도면` 배지, `전체 40`·`LIVE 3D`·`도면 보유 17` 필터·시대 탭·한/영 검색, 상세 갤러리·Wikimedia 출처 표기·프룬크잘 슬롯 정정 | **완료 · 라이브 배포** | PR #10 (`f4d543b`) · Worker `de1c0125` |
| **MY LIBRARY 진입 UX 개선** | 첫 실행(0개) 환영 카드 — 실제 3D 룸 캡처 3종 WebP 테마 미리보기·원탭 빠른 시작(클래식 서재 / 공동 건물 개인 방 / 직접 설정)·생성 폼 비주얼 테마 썸네일 선택·기존 카드 테마 썸네일 | **완료 · 라이브 배포** | PR #11 (`2ddda05`) · Worker `421f941d` |
| **D1 클라우드 동기화 · 공유 링크** | Cloudflare Workers + D1 백엔드(`worker/index.ts` · `migrations/0001_init.sql`), 익명 SHA-256 기기 토큰(`X-Owner-Token`)으로 개인 공간·독서 일지 백업/동기화, 8자 `share_slug` 읽기 전용 `/?room=<slug>` 방문·`내 서재로 복제하기`, MY LIBRARY `공유` 버튼·상태 필(`로컬 저장`/`클라우드 동기화됨`), D1 미바인딩/오프라인 시 localStorage 무오류 폴백 · **Cloudflare D1 Free `reading-atlas-db` 연결(`DB`) · `0001_init.sql` 적용 · 라이브 API 스모크 통과** | **완료 · 라이브 배포** | PR #12 (`dfc9227`) · Worker `95f37230` |
| **CREATOR STUDIO (M8 Phase 1)** | 문장에서 글로 — 6종 창작물(`quote`·`margin_note`·`impression`·`review`·`essay`·`recommendation`), D1 `creations`·`creation_versions`·`creation_sources` + REST API 6 라우트(소유자 격리 `403`), 로컬 `reading_atlas_creations_v1` 저장 + D1 동기화(오프라인/미설정 무오류 폴백), 에디토리얼 Studio 드로어(목록/편집/버전 기록), MY STUDY `글로 발전시키기 →` · **D1 `0002_creator_studio.sql` 적용 · 라이브 API 스모크 통과** | **완료 · 라이브 배포** | PR #13 (`0d4a663`) · Worker `50496e40` |
| **v4 리깅 캐릭터 (남·여 20대)** | Tripo HD → 리토폴로지 80k → **Mixamo 자동 리깅(65 `mixamorig:*` 본 + 스킨)** → glTF-Transform 경량화: 남 `reader_male.glb`(51,974 tris · 3,023,088 B · 1.70 m), 여 `reader_female.glb`(51,996 tris · 3,769,760 B · 1.62 m, UV 정정본), 3×1536² WebP q82 PBR. `ReaderCharacter` 아바타 전환(`localStorage['reading_atlas_avatar_v1']`)·오버레이 `M / F` 토글, 피바디·개인 방·공동 건물 3씬 공통 적용, `attachAnimationMixer` 훅 유지 | **완료 · 라이브 배포** | PR #14 (`49397d3` · Worker `e6d7d64c`) |
| **PERSONAL EXHIBITION (개인 서재 전시)** | `CREATOR STUDIO` 창작물을 개인 서재 3D 공간에 **책장 진열(양장본)** · **벽면 액자(프레임 글)** · **독서대(펼친 원고)**로 전시 — 콘텐츠(`creations`)와 전시 배치(`exhibitions`) 분리, 한 창작물 다중 공간/슬롯 전시, 원본 수정 시 실시간 반영, 전시 삭제 시 원본 보존, D1 `0003_personal_exhibitions.sql` + Worker API(소유자 검증 `403` · 비공개 전시 비소유자 `404` · `/api/share/:slug` 공개 전시 포함), `전시 관리` 드로어(추가·슬롯·공개/비공개·미리보기·방문자 관점 보기·제거), 에디토리얼 **Exhibition Reader** · **D1 `0003_personal_exhibitions.sql` 적용 · 라이브 API 스모크 통과** | **완료 · 라이브 배포** | PR #15 (`b013162` · Worker `39ee003c`) |
| **피바디 그랜드 아트리움 폭 확장 (PR #16)** | 피바디 도서관 아트리움 내부 폭 7.6m → **12.8m**(`DIM.halfW 3.8 → 6.4`, 약 1:1.45 W:H)로 확장 — 천창 `skyHalfW 2.35 → 4.2` · 엔드 열 `±2.133m`(3개 ~4.27m 베이) · `OUTER_X 8.78` · `SHELF_X 8.30` · 독서 테이블 `TABLE_X ±3.6` · 램프 `±4.4` · `architecture.ts`·`books.ts`(end 벽 서가 14 컴파트먼트)·`furniture.ts`·`lighting.ts`·`atmosphere.ts`(빛기둥 폭 2.0~2.45m · 먼지 범위 11.8m)·`PeabodyScene.ts`(그림자 카메라 ±11)·`reader.ts`(`READER_PLACEMENT x -2.67`) 갱신 · `cameraRig.ts` `CAMERA_PRESETS`·타깃 클램프 `±(SHELF_X - 0.7)` · `anchors.ts` 좌석 스탠드 `±(SHELF_X - 0.8)`·책상 스팟 `±2.61`·서가 앵커 `±7.32` · `movement.ts` `MOVEMENT_BOUNDS minX/maxX = ±(SHELF_X - 0.6)`(±7.7) — 멀티플레이 보행 동선 확장 | **완료 · 라이브 배포** | PR #16 (`63c9bff` · 최초 Worker `3d011fb4` · PR #17 합본 `1dc67bf0`) |
| **모바일 카메라·조이스틱 편안함 (PR #17)** | `ExploreController` 카메라를 보행에서 완전 분리(캐러셀 자동 회전 제거 · 수동 드래그 `camYaw`/`camPitch` · 피치 클램프 `[0.18, 0.72]` · 지수 감쇠 · `dist 4.4`/착석 `3.3` · `side 0` · `fov 58`) · `VirtualJoystick` **플로팅 따라오는 앵커**(`MAX_TRAVEL 50px` · 데드존 `0.12` · 왼쪽 아래 존 · 독립 `pointerId` 멀티터치 안전 · 해제/블러/HUD dispose 리셋) · 개인 서재·공동 건물도 동일한 `4.4m`/`0.30` 피치·저감도 드래그·부드러운 감쇠, 방 에디터 `OrbitControls rotateSpeed 0.45` · 전시물 탭(≤8px) vs 드래그 유지 · `tsc`+`vite build` 0 errors · Playwright 데스크톱 51/51 + 모바일 42/42 PASS · **PR #16 영역(`CAMERA_PRESETS`·`dimensions.ts`·`furniture.ts`·`MOVEMENT_BOUNDS`·`READER_PLACEMENT`) 미수정 — 충돌 없는 병합** | **완료 · 라이브 배포** | PR #17 (`3ef0284` · Worker `1dc67bf0`) |
| **Exploration & Discovery (PR #18)** | 피바디 확장 아트리움 위에 EXPLORE → DISCOVER → INTERACT → READ → REFLECT → COLLECT 탐험 루프 — 첫 방문 퀘스트 6종·실제 독서 판정·발견 기록·탐험 저널, D1 `0004_exploration_discovery.sql`(`exploration_state`·`exploration_discoveries`·`exploration_journal_entries`) + `/api/exploration` GET/PUT·`/discover`·`/journal` | **완료 · 라이브 배포** | PR #18 (`0d8366f` · Worker `180c7456`) |
| **Personal Exhibition System (PR #19)** | PR #15 전시 기반 위에 5종 3D 전시 형태(`bookshelf`·`frame`·`writing_frame`·`lectern`·`display_table`)·6개 컬렉션 태그·3단계 공개 범위(`private`/`visitors`/`public`)·이동/회전 오프셋·소유자 전용 메타데이터 API(`PUT /api/exhibitions/:id/transform`), D1 `0005_personal_exhibition_system.sql`(`exhibition_metadata`·`exhibition_collections`) | **완료 · 라이브 배포** | PR #19 (`ea706ad` · Worker `180c7456`) |
| **Opening Cinematic · 게임 스토리보드 (PR #22·#23)** | `docs/GAME_STORYBOARD.md` 20컷 스토리보드 + 첫 방문 20컷/82초 실시간 카메라 오프닝(Book Reader 미리보기·MY STUDY 실제 UI, Skip/Esc, 재방문·공유 링크 생략, reduced-motion). QA·연출·레이아웃 보완: 컷 10개 재구도, Head 본 절차 look cue, 드로어·캡션 레이아웃 수정, `?share=` 별칭 | **머지(`13b5dfd`)** | PR #22(`41ba384`) · #23(`712fad1`) · #24(`13b5dfd`) |
| **65본 절차 애니메이션 캐릭터 리그 (PR #27)** | `src/scene/readerRig.ts` 신규 — `mixamorig*` 22개 주요 본의 rest 자세를 로드 시 캡처해 캐릭터 공간 델타로 **idle · walk · sit · read · wave · nod** 6종 절차 포즈를 남·여 GLB 공통으로 구동(걸음은 `stridePhase` 동기·반대팔 스윙·발바닥 접지 해석, 앉기는 좌석 높이에 맞춰 골반 강하+허벅지·정강이 각도 해석, 독서는 고개 숙임+팔 앞으로, `wave` 1.8s·`nod` 1.1s 자동 복귀). `ReaderCharacter`의 `attachAnimationMixer` 훅·`setLookCue`(PR #24)와 충돌 없이 레이어, `prefers-reduced-motion` 시 정적 자세, `window.__readingAtlas.setPose(state, phase?)`/`readerInfo().rig` QA 훅, Presence 칩 `Wave`/`Nod`가 실제 제스처 트리거. Playwright 데스크톱 1280×720·모바일 390×844 검증(남·여), 오프닝 20컷 회귀(Cut 06·12·18·Skip) 오류 0 | **PR 열림 · 미머지 · 미배포** | PR #27 `feature/character-rig-animation` |

---

## 1. 한 줄 컨셉

> **"배경만 틀어 두는 공부 방이 아니라, 실제 세계의 도서관과 철학자 카페를 게임처럼 이동하며 고전 명문장을 펼치고, 조용히 사색하며 한 줄 여백 노트를 남기는 힐링형 3D 소셜 지식 아틀라스"**

- **핵심 정체성**: 이용자는 **여행자**(여러 도서관 탐험) · **독자이자 작가**(문장·생각 기록) · **공간의 주인**(서재·서점·공동 도서관) 세 가지 역할을 동시에 가집니다.
- **절대 원칙**: 타 프로젝트의 코드·UI·색상을 가져다 쓰지 않고, 2026년 외부 3D 웹·에디토리얼 리서치를 기반으로 독립 설계합니다.

---

## 2. 시장 벤치마크 & 차별화 포인트 (2026년 조사)

| 서비스 / 사례 | 강점 | 한계 / 우리가 뚫을 빈틈 |
| --- | --- | --- |
| **LifeAt.io** (Pro 연 $8/월·월 $12) | 틱톡 숏폼 확산, 타이머·배경 위젯 다양 | 분위기 위젯 중심이라 무료 대체재 많고 유료 전환 동기 약함 |
| **Virtual Library 2.0** (`mabijaoude/virtual-library`) | 9개 3D 건축 양식 방 걷기 + 책 검색 | 실제 세계 유명 도서관의 건축·서사 아카이브와 사색 루프 부족 |
| **Philosophy Atlas** (`Da3dalusCode/philosophy-museum`) | 걷는 철학 전시관 + 사고실험 | 정적인 전시 중심, 카페·독서 타이머·여백 노트 없음 |
| **The Third Shelf / Casebound** | Three.js 서가 걷기 + 퍼블릭 도메인 원문 + 3D 양장본 | 단일 서가에 한정됨 |
| **Animal Crossing / Sky / Journey / Firewatch** | 공간 성장 · 비언어 교류 · 환경 서사 | 도서관·문장·사유라는 지적 콘텐츠 결합 빈틈 |

**차별화 3축**
1. **실제 세계 도서관·철학 광장 40곳 아카이브** (`data/libraries.json` + 도판 105컷 + 실측 도면 17곳)
2. **합법 퍼블릭 도메인 고전 서가** (Project Gutenberg / Standard Ebooks 원문 + 질문/해석)
3. **압박 없는 코지 소셜 루프** (시간 제한 미션·순위 경쟁·강제 채팅·강제 휴식 보상 ZERO, 비언어 교류 우선)

---

## 3. 디자인 시스템 & 그래픽 파이프라인

상세 스펙: [`GRAPHICS_AND_UI_SPEC.md`](GRAPHICS_AND_UI_SPEC.md) · [`LIBRARY_WORLD_GAME_DESIGN.md`](LIBRARY_WORLD_GAME_DESIGN.md) · [`concepts/README.md`](concepts/README.md)

- **UI 컬러 팔레트**:
  - 주간: Travertine Paper `#F5F3EE` · Surface `#FFFFFF` · Ink `#1F1D1A` · **Library Emerald `#1E4D3B`** · **Brushed Brass `#B88A44`**
  - 야간: Espresso Obsidian `#1A191B` · Surface `#252226` · Ink `#EFECE6` · **Emerald Lit `#2E6F56`** · **Foil Gold `#D1A963`**
  - 규칙: 그림자 0 · 각진 모서리(`0–2px`) · `1px` 헤어라인 · `Newsreader`/`Hahmlet` + `Inter`/`Pretendard` + `IBM Plex Mono`
- **3D 그래픽 핵심**:
  - Day(`6500K`) ↔ Dusk(`2700K`) 색온도 대비
  - 볼류메트릭 빛기둥(Godrays) + 부유 먼지 입자 + ACESFilmic + 선택적 Bloom
  - 대리석 Fresnel 평면 반사(High) / 표준 최적화(Standard, 모바일 자동 적용)
  - `InstancedMesh` 대규모 장서 렌더링(피바디 32,084권 = 1 draw call)
- **확정 캐릭터 방향**:
  - **감성적 3D · 4~5등신 · 20대 초반 사람형 가상 캐릭터 (남/여 페어)**
  - 밝은 팔레트: 오트밀 베이지 울 코트/카디건 · 웜 아이보리 케이블 니트 · 뮤트 세이지 그린 머플러 · 라이트 카키-토프/크림 베이지 팬츠 · 허니-탄 코냑 가죽 사첼/로퍼 · 브러시드 브래스 원형 안경

---

## 4. 기술 스택 (초기 고정비 $0)

- **프론트엔드 / 3D**: TypeScript · Vite · **Three.js** (`ACESFilmicToneMapping`, `InstancedMesh`, 자체 호스팅 폰트)
- **호스팅 / 멀티플레이 (예정)**: Cloudflare Workers Free + SQLite Durable Objects
- **콘텐츠(고전 원문)**: Project Gutenberg / Standard Ebooks (퍼블릭 도메인)
- **에셋 / 라이선스**: 자체 프로시저럴 + CC0 3D, Wikimedia Commons CC/PD 건축 도판(`data/README.md` 105행 출처 명시)

---

## 5. 확정 체크리스트

- [x] 프로젝트 이름 및 독립 저장소 확정 (`ccrlcy/reading_atlas`, 공개 유지)
- [x] 타 프로젝트와 코드·문서·색상 완전 분리 및 옛 원격 브랜치 삭제
- [x] 40곳 도서관·철학 광장 아카이브 깃 업로드 (PR #1 머지)
- [x] Phase 1 첫 3D 공간 확정 및 구현 (**조지 피바디 도서관**, PR #2 머지)
- [x] 신규 UI 컬러 팔레트 및 그래픽 스펙 확정
- [x] 20대 초반 남/여 기준 캐릭터 디자인 및 컨셉 시트 확정 (`docs/concepts/`)
- [x] Phase 1 무료 라이브 배포 (`https://reading-atlas.ccrlcy.workers.dev`, `21d3b9a`)
- [x] Phase 1.5 다듬기 + 카메라 바닥 클램프(`minY ≥ 0.55`, `ef04d8d`)
- [x] Phase 2 캐릭터 명세(`docs/CHARACTER_SPEC.md`) 및 정적 `reader_male.glb` 투입 (`8cf8d7b`, `d895ec2`)
- [x] 핵심 게임플레이 v1 (M1~M4): `WALK` · 고전 책 뷰어 · `MY STUDY` · `ATLAS 40` · 비언어 교류 (PR #3 머지 `87d1a6e`, Worker `28e3315a`)
- [ ] 실기기(아이폰/PC GPU) 최신 라이브 v1 체험 및 피드백 반영
- [x] 모바일 우상단 텍스트 메뉴 가독성 페이퍼 스크림 추가 (`bf85da7`)
- [x] 개인 도서관·상호작용·공동 건물 복도·개인 방 3D 리빌드 (PR #5~#8, `c4f1107` · Worker `fdb7f325`)
- [x] ATLAS · 40 사진·도면 시각화 리빌드 (PR #10 머지 `f4d543b` · Worker `de1c0125` 라이브 배포)
- [x] MY LIBRARY 진입 UX 개선 (PR #11 머지 `2ddda05` · Worker `421f941d` 라이브 배포)
- [x] D1 클라우드 동기화 · 공유 링크 (PR #12 머지 `dfc9227` · D1 `reading-atlas-db` 바인딩 · Worker `95f37230` 라이브 배포)
- [x] CREATOR STUDIO (PR #13 머지 `0d4a663` · D1 `0002_creator_studio.sql` 적용 · Worker `50496e40` 라이브 배포)
- [x] PERSONAL EXHIBITION (PR #15 머지 `b013162` · D1 `0003_personal_exhibitions.sql` 적용 · Worker `39ee003c` 라이브 배포)
- [x] 피바디 그랜드 아트리움 폭 확장 (PR #16 머지 `63c9bff` · 최초 Worker `3d011fb4` 라이브 배포 · PR #17 합본 `1dc67bf0`)
- [x] 모바일 카메라·조이스틱 편안함 개편 (PR #17 머지 `3ef0284` · Worker `1dc67bf0` 라이브 배포)
- [x] Exploration & Discovery (PR #18 머지 `0d8366f` · D1 `0004` 적용 · Worker `180c7456` 라이브 배포)
- [x] Personal Exhibition System (PR #19 머지 `ea706ad` · D1 `0005` 적용 · Worker `180c7456` 라이브 배포)
- [ ] 안경 분리 A-포즈 리깅 GLB(`Idle_Stand/Walk/Idle_Sit/Read_Open`) 제작 및 `attachAnimationMixer` 연동
- [ ] 실시간 비언어 멀티플레이(Durable Objects) 및 다음 3D 도서관 씬 확장
- [ ] 커스텀 도메인 후보 결정


---

## 6. 추가 확정 제품 정책 및 통합 시스템 명세 (2027-01-01)

다음 결정이 확정되었다.

| 영역 | 확정 결정 |
| --- | --- |
| 캐릭터 | BOTH-CUSTOM — 남성형·여성형 기본형 모두 제공, 외형·의상 커스터마이징 |
| 도서관 운영 | BOTH — 개인 공간과 공동 공간 병행 |
| 개인 공간 구조 | HYBRID — 독립형 개인 도서관 + 공동 건물 내 개인 방 |
| 소셜 교류 | LIMITED — 비언어적 교류 중심, 초기 자유 채팅 제외 |
| 창작물 등록 | HYBRID — 개인 공간은 공개 범위 설정, 공동 공간은 검토·승인 후 공개 |

상세 기능, 콘텐츠 상태값, 공간 권한, 데이터 모델 및 M5~M12 완료 기준은 [PRODUCT_SYSTEM_SPEC.md](PRODUCT_SYSTEM_SPEC.md)를 단일 기준 문서로 참조한다.

**구현 상태 주의:** 위 항목은 제품 정책 및 개발 목표로 확정된 것이며, M5 이후 기능이 이미 구현되었다는 의미가 아니다.

---

## 7. 개인 도서관 공간 시스템 구현 현황 (PR #5 `6086aa4` 머지 · PR #6 `de659ee` · PR #7 `884f17b`)

- **머지 상태**: 개인 도서관·개인 방 시스템은 PR #5(`6086aa4`)로 머지, 캐릭터 상호작용·벽 오클루전은 PR #6(`de659ee`), 공동 건물 복도·번호 방문은 PR #7(`884f17b`)로 머지되어 `main`에 반영됨. 아래는 PR #5의 최초 구현 기록이다.
- **원 브랜치**: `feature/personal-library-system` (로컬 MVP 저장 어댑터 `reading_atlas_spaces_v1` 기반, 기존 `reading_atlas_journal_v1` 분리 유지)
- **구현 완료**:
  - 공통 공간 데이터 모델(`LibrarySpace`, `FurniturePlacement`, `SpaceLayout`) 및 `SpaceStorageAdapter` 추상화
  - `MY LIBRARY` 드로어: 독립형 개인 도서관(`standalone`) 및 공동 건물 내 개인 방(`room`) 생성·목록·입장·편집·삭제
  - 개인 3D 실내 공간(`PersonalLibraryScene`) + 3종 작동 테마(`Classic Library`, `Modern Study`, `Cozy Reading Room`)
  - 12종 가구 카탈로그(`책장`, `책상`, `독서 의자`, `일반 의자`, `소파`, `작은 테이블`, `스탠드 조명`, `바닥 조명`, `화분`, `카펫`, `액자`, `장식품`) 및 충돌/경계 검사·그리드 스냅·드래그/터치 이동·회전·크기 조정·삭제·저장/취소
  - 공개 범위(`PRIVATE`, `VISITORS`, `PUBLIC`) 클라이언트 프로토타입 설정 및 서버 인증/허용 목록 검증 TODO 명시
- **검증 결과**:
  - `npm run build` (`tsc --noEmit && vite build`) 통과
  - Playwright Headless Chrome E2E (`1280×720` 데스크톱 + `390×844` 모바일 터치): 피바디 `WALK`·`MY STUDY` 유지, 개인 도서관/개인 방 생성, 가구 배치·이동·회전·삭제·저장, 새로고침 복원, 공간별 독립 저장 확인 (`ALL_PERSONAL_LIBRARY_E2E_PASSED`, 콘솔/페이지 오류 0건)
  - 실기기(모바일/데스크톱 실제 하드웨어) 테스트: 미실행

---

## 8. 개인 방 3D 그래픽 리빌드 (PR #8 `c4f1107` 머지 · Worker `fdb7f325` 라이브 배포)

`PersonalLibraryScene` / `PersonalLibraryFurniture` 내부를 PR #7의 `SharedBuildingScene`과 같은 에디토리얼 수준으로 재구축했다. 동작·충돌·에디터 배치·`localStorage` 데이터는 그대로다.

- **건축·재질**: `BuildingMaterials`의 절차적 캔버스 텍스처를 재사용·확장해 3테마별 회벽 플라스터, 판재 마루+테두리 인레이, 몰딩(걸레받이·허리띠·그림 레일·천장 코니스), 2×3 창살 창(하늘 그라디언트·정원 실루엣·커튼·빛기둥·바닥 글로우), 3종 직조 러그, 황동/패브릭 벽 스콘 적용
  - `classic-library`: 아이보리 회벽 `#F5F3EE`, 월넛 세장, 짙은 월넛 마루, 에메랄드·황동 러그, 에메랄드 커튼, 2700K 촛대형 황동 스콘
  - `cozy-reading-room`: 웜 크림 회벽, 허니 오크 마루, 테라코타·크림 러그, 린넨 커튼, 따뜻한 스콘 글로우
  - `modern-study`: 웜 스톤 `#EDEBE6`, 페일 애시 마루, 매트 차콜 세장+브러시드 황동 트림, 갤러리형 튜브 스콘, 커튼 없음
- **가구·조명**: 책장(장정본 높이·두께 변화, 황동 책띠·북엔드·상단 소품), 책상(가죽 블로터·펼친 노트·황동 스탠드·서랍), 암체어/소파(라운드 쿠션·파이핑·던지개·황동 다리), 화분(흙·관엽 잎), 액자(테마별 아트워크) 등 12종 디테일 고도화. 창가 키 라이트(그림자 2048)·부드러운 필·창/스콘 포인트 라이트 밸런스 조정
- **벽 오클루전**: 카메라가 벽 바깥 또는 근접 시 해당 벽을 완전히 페이드아웃(에디터 오비트·보행/뷰 모두), 코너에서 2면이 동시에 가려지는 경우도 처리해 편집 화면 우측의 잘린 벽면 제거
- **검증**: `npm run build`(`tsc --noEmit && vite build`) 0 errors · Playwright 1회 패스(`1280×720` + `390×844`)로 3종 테마 순환·에디터 오클루전·모바일 조이스틱/프롬프트·저장 스키마 확인, 콘솔/페이지/네트워크 오류 0


---

## 9. 3단계: 독서·콘텐츠 발견 시스템 (PR #9 `599702b` 머지 · Worker `ba662cc3` 라이브 배포)

책장과 독서를 하나의 보상형 발견 루프로 잇는 PR이다. `reading_atlas_spaces_v1` 스키마와 `PeabodyScene` / `SharedBuildingScene` / `PersonalLibraryScene` 3D 지오메트리는 건드리지 않았고, 기존 `reading_atlas_journal_v1` 저장은 **추가 필드(`readBookIds?: string[]`, 기본 `[]`)만** 확장해 100% 하위 호환된다.

- **큐레이션 고전 28선 · 4 컬렉션**: 기존 12편은 ID·원문·번역·출처를 그대로 유지하고 16편의 pre-1929 퍼블릭 도메인 고전을 추가(`stoic` · `east-asia` · `literature` · `philosophy` 각 7권). 각 항목에 `year`, `collection`, `shelfLabel`, `reflectionPrompt`(KO/EN) 추가, 번역 출처(Project Gutenberg / Standard Ebooks / PD) 명시 — `src/game/quotes.ts`
- **책장 ↔ 책 발견 피커(Shelf Collection / Book Picker)**: 피바디 아트리움·개인 도서관/개인 방의 책장 `[E]`/TAP 이 공용 피커를 연다. 트래버틴/에메랄드/브래스 · 1px 헤어라인 · 그림자 0. 4개 컬렉션 탭(+전체), `추천`/`읽은 책` 필터, 제목·저자 검색, `문장 수집됨`/`읽음` 상태 배지, 카드 클릭 시 Book Reader 직행 — `src/ui/shelfPicker.ts`
- **Reader ↔ MY STUDY 루프**: 리더에 컬렉션 빵(서가 › 컬렉션 › 책), 같은 컬렉션 안 `이전 책`/`다음 책`, 1탭 `문장 수집`, 여백 노트, `MY STUDY에서 보기`, `책장 보기` 추가. MY STUDY에 `수집한 문장 N · 열어 본 책 M / 28` 진도 요약, 컬렉션 필, 추천 미열람 3선, `다시 읽기` 추가. Markdown 내보내기는 컬렉션별 현황·서가 라벨·열어 본 책 목록으로 확장 — `src/ui/bookReader.ts`, `src/ui/journalDrawer.ts`, `src/game/journal.ts`
- **빠른 독서 유지**: 책상/좌석 `[E]` 빠른 읽기는 그대로이며, 리더의 `책장 보기`로 같은 서가 피커를 바로 열 수 있다.
- **검증**: `tsc --noEmit && vite build` 0 errors · Playwright 1회 패스(`1280×720` + `390×844`)로 pre-PR9 `reading_atlas_journal_v1`(readBookIds 없음) 마이그레이션·28선·피커 필터/검색·리더 수집·MY STUDY 루프·개인 방 피커·MD 내보내기 확인, 콘솔/페이지/네트워크 오류 0 (`ra-pr9-shelf-picker.png`, `ra-pr9-reader-collect.png`, `ra-pr9-study-mobile.png`)

---

## 10. ATLAS · 40 사진·도면 시각화 리빌드 (PR #10 `f4d543b` 머지 · Worker `de1c0125` 라이브 배포)

텍스트 목록이던 `ATLAS · 40`을 실제 건축 도판으로 보는 **뮤지엄급 시각 아카이브**로 리빌드했다. `PeabodyScene` · `PersonalLibraryScene` · `SharedBuildingScene`과 `reading_atlas_journal_v1` · `reading_atlas_spaces_v1` 저장 스키마는 건드리지 않았다.

- **경량 WebP 에셋 (`public/data/atlas-assets/`, $0)**: `data/assets/*.jpg` 105컷을 전부 WebP로 변환 — 도판 105컷(사진 최대 700px·q56, 도면 최대 1000px·q76) + 카드 표지 썸네일 40컷(420px·q62), 총 **145파일 5.90 MB**. 빌드 스크립트 `scripts/build_atlas_assets.py`로 재생성 가능
- **도판 메타데이터 보강 (`public/data/libraries.json`)**: 기존 슬림 필드를 100% 유지한 채 사이트별 `cover`(썸네일·원본 경로·해상도·캡션·작가·라이선스·원본 링크), `views[]`(외관/내부 도판), `floorPlan`(실측 도면 17곳), `hasFloorPlan`, `licenseNotice` 추가. 프룬크잘의 `exterior-prunksaal.jpg`(실제 돔 천장화)를 `dome`(내부)으로 정정하고 진짜 외관(`exterior2`)을 `외관` 슬롯으로 승격해 표지·갤러리 순서를 바로잡음
- **시각 카드 그리드**: 760px 에디토리얼 시트(트래버틴/서피스/먹색/에메랄드/브래스, 1px 헤어라인, 그림자 0·각진 코너 유지) · 16:10 `object-cover` 표지 사진(썸네일 `loading="lazy"`) · `LIVE 3D`(에메랄드, 피바디 1곳) / `COMING SOON`(39곳) / `도면`(브래스, 17곳) 배지 · 이름(한/영)·시대·도시/국가·연대·건축가 훅
- **컴팩트 필터 바**: `전체 40` · `LIVE 3D` · `도면 보유 17` 칩 + 검색 입력(도서관명·국가·시대 한/영) + 기존 시대 탭(`Ancient · 4` / `Medieval / Baroque · 11` / `Modern · 20` / `Philosophy Plaza / Cafe · 5`) 유지
- **도서관 상세 시트**: 카드 클릭 시 `← 목록으로` 에디토리얼 상세 뷰 — 도판 갤러리(외관/내부/추가 컷 전환, 캡션 + Wikimedia Commons 작가·라이선스·원본 링크), 실측 도면 17곳 전용 `FLOOR PLAN · 실측 도면` 섹션(기본 `원본 비율` 맞춤, `확대 보기` 1:1 원본 픽셀 스크롤 — 도면 클릭으로도 전환, 데스크톱은 도판+도면 스프레드), 시대·위치·건축가·규모·분위기·도판 수 스펙, 역사·열람 분위기 요약과 건축 포인트, `Visited`/`Save` 기록. 피바디에는 **`피바디 3D 입장하기 →`** CTA, 나머지 39곳에는 `COMING SOON` 안내
- **검증**: `tsc --noEmit && vite build` 0 errors · Playwright 1회 패스(`1280×720` + `390×844`, `scripts/verify_atlas_visual_archive.py`) 54/54 통과 — 카드 40·썸네일 40·배지 1/39/17·필터/검색·상세 갤러리·도면 원본 비율↔확대 보기·출처 표기·방문/저장 `localStorage`·피바디 CTA·모바일 단일 컬럼/무오버플로 확인, 렌더된 모든 이미지 `complete && naturalWidth > 0`(0 broken), 콘솔/페이지/네트워크 오류 0 (`ra-pr10-atlas-grid.png`, `ra-pr10-atlas-detail.png`, `ra-pr10-atlas-mobile.png`)

---

## 11. MY LIBRARY 진입 UX 개선 (PR #11 `2ddda05` 머지 · Worker `421f941d` 라이브 배포)

처음 `MY LIBRARY`를 여는 순간(공간 0개)을 초대하고 시각적으로 보여 주는 첫 실행 UX다. 기존 공간 생성·편집, `reading_atlas_spaces_v1` · `reading_atlas_journal_v1` 스키마, 3D 씬(`PeabodyScene` · `PersonalLibraryScene` · `SharedBuildingScene`)은 그대로다.

- **실제 3D 테마 미리보기 (`public/data/theme-previews/`, $0)**: PR #8 실캡처(`ra-pr8-room-{classic,cozy-reading-room,modern-study}.png`)에서 상단 HUD 바를 잘라 520px WebP(q74)로 압축한 3장(각 ~10 KB). `scripts/build_theme_previews.py`로 재생성 가능 — 빈 상태 스타터 카드·생성 폼 테마 선택기·기존 공간 카드 썸네일에 공용 사용
- **첫 실행 환영 카드 (`spaces.length === 0`)**: 트래버틴/서피스/에메랄드/브래스 1px 헤어라인·그림자 0 에디토리얼 카드 — 한 줄 소개 문구, 3테마 실사 썸네일 그리드(선택 시 에메랄드 테두리), 원탭 빠른 시작 `클래식 서재 바로 만들기`(선택 테마로 독립형 생성 후 즉시 입장) · `공동 건물 개인 방 바로 만들기`(`classic-hall` 개인 방 생성 후 즉시 입장) · `직접 설정해서 만들기`(기존 생성 폼)
- **생성 폼·기존 카드 다듬기**: 생성 폼의 테마 `<select>`를 비주얼 썸네일 카드 선택기로 교체(선택 테마 유지), 기존 공간 카드 왼쪽에 테마 썸네일 추가. `focus({ preventScroll: true })`·`#app.scrollLeft === 0` 유지
- **검증**: `tsc --noEmit && vite build` 0 errors · Playwright 1회 패스(`1280×720` + `390×844`, `scripts/verify_my_library_ux.py`) — 빈 상태 3테마 썸네일/원탭 버튼·원탭 생성 후 즉시 입장·폼 테마 선택·카드 썸네일·0 broken images·`#app.scrollLeft === 0`·모바일 무오버플로, 콘솔/페이지/네트워크 오류 0 (`ra-pr11-mylibrary-empty.png`, `ra-pr11-mylibrary-list.png`, `ra-pr11-mylibrary-mobile.png`)

---

## 12. D1 클라우드 동기화 · 공유 링크 (PR #12 `dfc9227` 머지 · D1 `reading-atlas-db` 연결 · Worker `95f37230` 라이브 배포)

로그인 없이(`$0` Cloudflare Workers Free + D1 Free) 개인 서재와 독서 일지를 익명으로 백업·동기화하고, 개인 공간을 읽기 전용 링크 `/?room=<slug>`로 공유할 수 있는 백엔드·클라이언트 모듈·최소 UI 통합이다. `PeabodyScene` · `PersonalLibraryScene` · `SharedBuildingScene`, `reading_atlas_spaces_v1` · `reading_atlas_journal_v1` 스키마는 그대로이며, D1 이 아직 바인딩되지 않아도 전부 `localStorage`로 무오류 폴백한다.

- **D1 마이그레이션 (`migrations/0001_init.sql`)**: `spaces`(id PK · owner_hash · share_slug UNIQUE · visibility DEFAULT `'private'` · title · theme_id · space_type · payload_json · updated_at · created_at) + `journals`(owner_hash PK · payload_json · updated_at) + `idx_spaces_owner_hash` · `idx_spaces_share_slug` 인덱스
- **Worker (`worker/index.ts`) + `wrangler.jsonc`**: `main: worker/index.ts`, `assets: { directory: "./dist", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: ["/api/*"] }`. D1 은 **`d1_databases` 바인딩 `DB` → `reading-atlas-db` (`database_id` `3744e740-2a7f-4e5d-8f57-53d5f100c778`)** 로 연결되어 라이브에서 `GET /api/health` 가 `200 { ok: true, db: "d1" }` 로 응답한다. (`env.DB` 가 없는 환경에서는 기존대로 `/api/health` → `{ ok: true, db: "unconfigured" }`, 나머지 `/api/*` → `503 { ok: false, reason: "db_unconfigured" }` 폴백)
  - `GET /api/health` · `GET /api/spaces` · `PUT /api/spaces/:id`(≤128 KB) · `DELETE /api/spaces/:id` · `POST /api/spaces/:id/share`(8자 영숫자 `share_slug` 생성/재사용, `visibility='unlisted'`) · `GET /api/share/:slug`(공개 읽기 전용, `owner_hash`/`ownerId` 제외) · `GET/PUT /api/journal`(≤256 KB)
  - `X-Owner-Token`(≥16자)은 Web Crypto SHA-256 hex 로 해시한 `owner_hash` 만 저장하며, 타인 소유 공간 수정·삭제·공유 시도는 `403 forbidden`. `400/401/403/404/413/503` 오류 코드와 `payload_json` 새니타이즈(유효 가구 12종 외 제거, 최대 64개 배치, `ownerId` 제거)
- **클라이언트 (`src/sync/cloudSync.ts`)**: `localStorage['reading_atlas_owner_v1']`에 `crypto.randomUUID()` 익명 토큰 1회 생성·보관, `checkCloudHealth` · `syncSpacesToCloud` · `pullSpacesFromCloud` · `shareSpace` · `fetchSharedSpace` · `syncJournalToCloud` · `deleteSpaceFromCloud` · `pullJournalFromCloud`. 오프라인(`navigator.onLine === false`)·미설정·비정상 응답에서 예외/콘솔 로그 없이 `{ ok: false }` 로 조용히 폴백
- **UI 통합 (`src/ui/libraryManager.ts`, `src/ui/sharedRoomBanner.ts`, `src/main.ts`, `src/style.css`)**
  - `MY LIBRARY` 헤더 상태 필: `로컬 저장`(미설정/오프라인) ↔ `클라우드 동기화됨`(`db === 'd1'`)
  - 공간 카드 `공유` 버튼: D1 활성이면 최신 공간·배치를 PUT 후 `POST .../share` → `/?room=<slug>` 절대 URL 클립보드 복사 + 토스트 + `공유됨`; 미바인딩이면 `"클라우드 DB 연결 후 공유 링크가 활성화됩니다"` 토스트(네트워크 요청 없음)
  - `/?room=<slug>` 진입: 공유 서재를 **읽기 전용 방문 모드**로 3D 입장 — 편집 HUD 없이 상단 에디토리얼 배너(`SHARED READING ROOM · 읽기 전용` · 서재 제목 · `공유된 서재 (읽기 전용)` · `내 서재로 복제하기` · `피바디로 돌아가기`), 터치 조이스틱·`[E]/TAP` 프롬프트 유지. 복제 시 배치 8점을 그대로 가져와 내 소유 `PRIVATE` 서재(`<제목> (복제)`)로 저장 후 입장. 없는/잘못된 슬러그는 오류 배너 + `피바디로 돌아가기`
  - 백그라운드 동기화: 클라우드 활성 시 공간 변경·일지 변경을 디바운스해 자동 PUT, 시작 시 클라우드에만 있는 더 최신 공간·빈 로컬 일지 복원
- **D1 프로비저닝 · 라이브 배포 (2027-01-01 완료 · $0 Cloudflare Free)**
  - D1 Free 데이터베이스 **`reading-atlas-db`** 생성 (`database_id` `3744e740-2a7f-4e5d-8f57-53d5f100c778`, 계정 `3591b830bebd5af75a4fff8805f03c0a`)
  - `migrations/0001_init.sql` 원격 적용 완료 — `spaces` · `journals` 테이블 + `idx_spaces_owner_hash` · `idx_spaces_share_slug` 인덱스 + `d1_migrations` 에 `0001_init.sql` 기록 (대시보드 D1 콘솔에서 실행; 배포용 `CLOUDFLARE_API_TOKEN` 에 D1 편집 권한이 없어 `wrangler d1` CLI 대신 콘솔 사용)
  - `wrangler.jsonc` 에 `d1_databases: [{ binding: "DB", database_name: "reading-atlas-db", database_id: "3744e740-2a7f-4e5d-8f57-53d5f100c778" }]` 반영 · `tsc --noEmit` / `tsc --noEmit -p tsconfig.worker.json` / `vite build` **0 errors**
  - **`reading-atlas` Worker만** `wrangler deploy` — Version ID **`95f37230-9b61-4b4c-8ad4-b8f0f6c1ee05`**, `https://reading-atlas.ccrlcy.workers.dev` (다른 Worker·프로젝트 미접촉)
  - **라이브 스모크 테스트 통과**: `GET /api/health` → `200 {"ok":true,"db":"d1"}` · `GET /` → `200`, SHA256 이 로컬 `dist/index.html` 과 일치 · `PUT /api/spaces/smoke-test-room` → `200` · `POST .../share` → `200` + `shareSlug` · `GET /api/share/<slug>` → `200`(owner 필드·토큰 미노출) · `DELETE /api/spaces/smoke-test-room` → `200` → `GET /api/share/<slug>` `404` · `/data/libraries.json` · `/models/reader_male.glb` `200` · 정리 후 D1 `spaces` 0행 · `journals` 0행
- **검증**: `tsc --noEmit` + `tsc --noEmit -p tsconfig.worker.json` + `vite build` **0 errors** · `node scripts/verify_d1_cloud_sync.mjs` (in-memory D1 mock, **54/54** — health·전 라우트 503 폴백·토큰 401·owner 403 격리·slug 생성/재사용·비공개 필드 제거·413/400·journal·ASSETS 폴백·마이그레이션/`wrangler.jsonc` 스키마) · `python3 scripts/verify_d1_share_ui.py` Playwright **55/55** (데스크톱 `1280×720` + 모바일 `390×844` — 상태 필 전환·미설정 토스트·클라우드 공유 PUT/POST·클립보드·배너·읽기 전용·복제·오류 배너·오프라인 무오류, 콘솔/페이지/네트워크 오류 0) · 스크린샷 `/workspace/browser/ra-pr12-mylibrary-share.png`, `/workspace/browser/ra-pr12-shared-visit.png`

---

## 13. CREATOR STUDIO — M8 Phase 1 (PR #13 `0d4a663` 머지 · D1 `0002_creator_studio.sql` 적용 · Worker `50496e40` 라이브 배포)

`main`(`be05ace`, PR #12 라이브)에서 분기한 **문장에서 글로** — 수집한 문장과 생각을 6종의 구조화된 창작물로 쓰고, 버전과 출처를 함께 보존해 D1(로컬 폴백)에 저장하는 창작 스튜디오다. 스펙 단일 기준 문서는 **[`CREATOR_STUDIO_SPEC.md`](CREATOR_STUDIO_SPEC.md)** (PR #13~#17 로드맵 분리 · 6종 타입 · D1 스키마 · REST 계약 · 소유권 보안 · MY STUDY 연동). **캐릭터·애니메이션·결제 작업 없음.** PR #13 머지(`0d4a663`) 후 원격 D1 마이그레이션과 Cloudflare 라이브 배포까지 완료했다.

- **D1 마이그레이션 (`migrations/0002_creator_studio.sql`)**: 기존 `spaces` · `journals` 무변경. `creations`(id PK · owner_hash · kind · title · body · status DEFAULT `'draft'` · current_version DEFAULT 1 · created_at · updated_at) + `creation_versions`(id PK · creation_id · version_number · title · body · created_at · `UNIQUE(creation_id, version_number)`) + `creation_sources`(id PK · creation_id · book_id · quote_id · author_name · book_title · excerpt · created_at) + 인덱스 `idx_creations_owner_updated(owner_hash, updated_at DESC)` · `idx_creation_versions_creation(creation_id, version_number DESC)` · `idx_creation_sources_creation(creation_id)`
- **Worker API (`worker/index.ts`)** — 기존 `hashOwnerToken`/`sha256Hex`(X-Owner-Token ≥16자) · `env.DB` 미바인딩 시 `503 db_unconfigured` 재사용:
  - `GET /api/creations` (선택 `?kind=`, `sourceCount` 포함) · `POST /api/creations` (v1 스냅샷 + `sources[]`, 요청 ≤ 64 KB · 제목 ≤ 200자 · kind 검증, 중복 id 같은 소유자 `409 creation_exists` / 타인 `403`) · `GET /api/creations/:id` (소유자 검증 + `sources[]`) · `PUT /api/creations/:id` (title·body 변경 시에만 `current_version+1` + 새 버전 행, `sources[]` 필드가 있을 때만 교체) · `DELETE /api/creations/:id` (버전·출처 자식 행 먼저 삭제) · `GET /api/creations/:id/versions` (최신순)
  - 소유자 격리 `403 forbidden` (읽기·수정·삭제·버전) · `400/401/403/404/405/409/413/503` · 응답에 `owner_hash` 절대 미포함
- **클라이언트 (`src/creator/types.ts` · `src/creator/creationStore.ts` · `src/sync/cloudSync.ts`)**: `localStorage['reading_atlas_creations_v1']` 단일 문서(기존 `reading_atlas_journal_v1` · `reading_atlas_spaces_v1` 무변경). 6종 한/영 라벨(`quote` 수집 문장 · `margin_note` 여백 노트 · `impression` 독서 감상 · `review` 서평 · `essay` 에세이 · `recommendation` 추천 도서). 전체 버전 이력 로컬 보존 + `db === 'd1'` 일 때 `pushCreationToCloud`(첫 동기화 POST → 이후 PUT) · `deleteCreationFromCloud` · 시작 시 `pullCreationsFromCloud` 병합. 오프라인/미설정에서 예외·콘솔·네트워크 오류 0의 조용한 로컬 폴백
- **에디토리얼 UI (`src/ui/creatorStudio.ts` · `src/ui/journalDrawer.ts` · `src/ui/overlay.ts` · `src/main.ts` · `src/style.css`)**:
  - 상단 내비 **`STUDIO`** 버튼(`#btn-studio`, 1280×720·390×844 모두 겹침/잘림 0 — 761~1400px 구간 내비 간격·폰트 미세 조정)
  - **목록 뷰**: 종류 필터 칩(`전체` + 6종, 개수) · `+ 새 글 쓰기` 에메랄드 CTA · 상태 필(`로컬 저장` / `클라우드 동기화됨`) · 창작물 카드(종류 배지 · 제목 · 발췌 · `v1`/`v2` · `출처 N` 배지 · `편집`/`삭제`)
  - **편집 뷰**: 종류 선택 칩 · 제목 입력 · 구조화 출처 카드(제거 `×` / `+ 출처 추가` — MY STUDY 수집 문장에서 선택) · 본문 에디터(글자 수) · `저장`(생성→v1, 제목·본문 변경 시 다음 버전) · `버전 기록` 패널(v2→v1 최신순, 현재 표시) · `← 목록으로`
  - **MY STUDY 연동**: 수집한 문장 카드마다 **`글로 발전시키기 →`** — 클릭 시 Studio 편집 뷰가 `kind: 'margin_note'` · 제목(`작품명 · 저자`) · 문장+책/저자 출처 카드 · 부드러운 시작 문구로 미리 채워져 열림
  - 팔레트 `#F5F3EE` / `#FFFFFF` / `#1F1D1A` / `#1E4D3B` / `#B88A44`, 1px 헤어라인, 그림자 0, CSS 변수 경유로 Dusk 테마 자동 지원
- **검증**: `tsc --noEmit` + `tsc --noEmit -p tsconfig.worker.json` + `vite build` **0 errors** · `node scripts/verify_creator_api.mjs` (in-memory D1 mock, **78/78** — 6 라우트 전부 · PUT 버전 증가 · 출처 저장/교체 · 소유자 A/B `403` 격리 · `400/401/404/405/409/413/503` · 캐스케이드 삭제 · `0002` 스키마 · journal 회귀) · `python3 scripts/verify_creator_studio_ui.py` Playwright **79/79** (데스크톱 `1280×720` + 모바일 `390×844` — MY STUDY → 발전시키기 → 사전 채움 편집기 → 저장 v1 → 수정·저장 v2 → `버전 기록` v2/v1 → 목록 카드 → 필터/새 글/출처 추가/삭제 → D1 POST/PUT/DELETE 목 검증, 콘솔·페이지·네트워크 오류 0) · 스크린샷 `/workspace/browser/ra-pr13-studio-list.png` · `/workspace/browser/ra-pr13-studio-editor.png` · `/workspace/browser/ra-pr13-studio-mobile.png`
- **라이브 배포 (PR #13 머지 후 실행)**: `main` `0d4a663` 기준 `tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build` **0 errors** → 원격 D1 `reading-atlas-db`(`3744e740-2a7f-4e5d-8f57-53d5f100c778`)에 `migrations/0002_creator_studio.sql` 적용 — 대시보드 D1 콘솔에서 실행(배포용 `CLOUDFLARE_API_TOKEN` 에 D1 편집 권한 없음): `creations` · `creation_versions` · `creation_sources` 테이블 + `idx_creations_owner_updated` · `idx_creation_versions_creation` · `idx_creation_sources_creation` 인덱스 생성, `d1_migrations` 에 `0002_creator_studio.sql` 기록 → **`reading-atlas` Worker만** `wrangler deploy` — Version ID **`50496e40-b4fc-4063-bec8-327fa766ac61`** (`https://reading-atlas.ccrlcy.workers.dev`, 다른 Worker 미접촉)
- **라이브 스모크 테스트 통과**: `GET /api/health` → `200 {"ok":true,"db":"d1"}` · `GET /` → `200`, SHA256 `03303292…` 로컬 `dist/index.html` 과 일치 · `POST /api/creations` (`margin_note`, 출처 1) → `201` v1 · `PUT /api/creations/:id` → `200 versioned:true`, `currentVersion 2` · `GET .../versions` → `[v2, v1]` · `GET .../:id` → `200`(출처 1 유지 · `owner_hash` 미노출) · `DELETE .../:id` → `200 versionsDeleted:2 sourcesDeleted:1` · 삭제 후 `GET .../:id` → `404 not_found` · 정리 후 D1 `creations` · `creation_versions` · `creation_sources` 모두 0행

---

## 14. v4 리깅 캐릭터 — 남·여 20대 Mixamo 65본 (PR #14 · `49397d3` · 완료 · 라이브 배포 Worker `e6d7d64c`)

`main`(`aa9be93`)에서 분기. 1세대 정적 `reader_male.glb`(36k tris · 리깅 없음)를 **Tripo HD H3.5 → 리토폴로지 80,000 tris → Mixamo 자동 리깅**한 v4 남·여 GLB로 교체했다. `PeabodyScene` · `PersonalLibraryScene` · `SharedBuildingScene`, `CREATOR STUDIO`, `ATLAS · 40`, `MY LIBRARY`, D1 동기화, 모든 `reading_atlas_*` 저장 스키마와 기존 3D 지오메트리는 그대로다.

- **에셋 (`public/models/reader_male.glb` 교체 · `reader_female.glb` 신규)** — glTF-Transform 4.5.1: `resize 1536` → `webp q82` → `simplify --ratio 0.65 --error 0.001`(얼굴·스킨 보존, 35~40k 이하로 과도 감면 안 함):
  - **남** `reader_male.glb`: 10,446,228 B → **3,023,088 B (2.88 MB)** · 79,996 → **51,974 tris** (41,133 verts) · 1스킨 **66 joints = `mixamorig:*` 65 + `neutral_bone`** · 3×1536² WebP · 정규화 키 **1.70 m**
  - **여** `reader_female.glb`: 9,365,608 B → **3,769,760 B (3.60 MB)** · 79,996 → **51,996 tris** (46,300 verts) · 1스킨 **65 `mixamorig:*` joints** · 3×1536² WebP · 정규화 키 **1.62 m** · Tripo 리깅 내보내기의 `TEXCOORD_0`/`TEXCOORD_1` 뒤바뀜을 정정한 원본을 사용해 Three.js에서 얼굴·녹색 재킷·케이블 니트·치마까지 100% 정상 렌더
  - 두 GLB 모두 `skin` · `JOINTS_0` · `WEIGHTS_0`(정점 가중치 합 1.0, 0가중 0개) · 모든 `mixamorig:*` 본(원본과 이름 집합 동일) · `TEXCOORD_0`(0~1 유효) · `animations: []` 보존. `@gltf-transform/cli` + 독립 스킨/UV 검증기 + 소프트웨어 렌더 차이(4K 원본 대비 MAE 0.54, 심플 대비 0.22)로 확인
- **`src/scene/reader.ts`** — `ReaderAvatar = 'male' | 'female'`, `READER_HEIGHTS = { male: 1.70, female: 1.62 }`, `AVATAR_STORAGE_KEY = 'reading_atlas_avatar_v1'`(평문 `male`/`female`, 차단 localStorage 무오류 폴백). `ReaderCharacter`가 아바타별 GLB를 로드/정규화(발바닥 y=0, XZ 중심 정렬)하고 **모델을 제자리에서 교체**(이전 모델 GPU 자원 `dispose`, 로드 순번 가드로 빠른 전환 경합 방지, 실패 시 기존 상태 유지). `update()`가 공유 아바타 변경을 감지해 피바디·개인 방·공동 건물의 모든 `ReaderCharacter`가 자동 추종. `attachAnimationMixer()` 훅·`getPose()`·`setSeated/Reading/Locomotion`·`onPoseChange` 유지, `getMetrics()`에 `avatar`·`bones`·`skinJoints`·`skinned` 추가
- **오버레이 `M / F` 토글 (`src/ui/overlay.ts` · `src/style.css` · `src/main.ts`)** — 하단 품질 세그 옆의 작은 `.avatar-seg`(`M`/`F`, `data-avatar`, `aria-pressed`, 툴팁 `남성/여성 독자 캐릭터`). 390×844 폰에서는 테마 세그의 Kelvin 접미사(`· 6500K`)를 숨겨 `DAY | DUSK · M | F · HIGH | STANDARD`가 한 줄에 클리핑 없이 들어감. `__readingAtlas.setAvatar(v)`·`readerInfo()`(피바디)·`personalLibrary.readerInfo()`·`building.readerInfo()` 디버그 API 추가
- **검증**: `tsc --noEmit` + `tsc --noEmit -p tsconfig.worker.json` + `vite build` **0 errors** · Playwright 1회 패스(데스크톱 `1280×720` High **33/33**, 모바일 `390×844` **11/11**, 콘솔·페이지·실패 요청·HTTP≥400 **0**) — 기본 남 1.70 m/66본 → 실제 버튼 클릭으로 F 전환(여 1.62 m/65본, 위치 유지) → `reading_atlas_avatar_v1=female` 저장 → 새로고침 유지 → 개인 방·공동 건물에서 아바타 추종 및 실시간 교체 확인 · `inspect_glb.py`로 배포 GLB 2종의 본·스킨·UV 재확인 · 스크린샷 `/workspace/browser/ra-v4-male-closeup.png` · `/workspace/browser/ra-v4-female-closeup.png` · `/workspace/browser/ra-v4-room-mobile.png`
- **머지 후 참고**: 이 PR은 머지·배포하지 않는다. 머지 후 `wrangler deploy`로 정적 에셋(`dist/models/reader_{male,female}.glb`)만 갱신하면 된다(D1 마이그레이션 없음).

---

## 15. PERSONAL EXHIBITION — 개인 서재 전시 시스템 (PR #15 · `b013162` · 완료 · 라이브 배포 Worker `39ee003c`)

`main`(`b6e3f96`)에서 분기. `CREATOR STUDIO`의 창작물을 개인 서재 3D 공간 안에 **책장 진열 · 벽면 액자 · 독서대** 세 가지 형태로 큐레이션해 전시하는 개인 전시 시스템이다. **콘텐츠(`creations`)와 전시 배치(`exhibitions`)를 분리**했고, 기존 `spaces` · `journals` · `creations` · `creation_versions` · `creation_sources`, `PeabodyScene` · `PersonalLibraryScene` · `SharedBuildingScene`, `ATLAS · 40` · `MY LIBRARY` · `CREATOR STUDIO`, v4 리깅 캐릭터(`M/F`)와 모든 `reading_atlas_*` localStorage 스키마는 그대로다. PR #15 머지(`b013162`) 후 원격 D1 마이그레이션(`0003_personal_exhibitions.sql`)과 `reading-atlas` Worker 라이브 배포, 라이브 스모크까지 완료했다.

- **D1 마이그레이션 (`migrations/0003_personal_exhibitions.sql`)**: `exhibitions`(`id` PK · `owner_hash` · `creation_id` · `space_id` · `exhibition_type` CHECK `bookshelf|frame|lectern` · `slot_key` · `position_json` DEFAULT `'{"x":0,"y":0,"z":0,"rotY":0}'` · `sort_order` DEFAULT 0 · `visibility` CHECK `public|private` DEFAULT `'public'` · `created_at` · `updated_at`) + 인덱스 `idx_exhibitions_space_sort(space_id, sort_order)` · `idx_exhibitions_creation(creation_id)` · `idx_exhibitions_owner(owner_hash)` — 기존 `0001` · `0002` 무변경
- **Worker API (`worker/index.ts`)** — 기존 `X-Owner-Token` SHA-256 `owner_hash` 인증 재사용, `env.DB` 미바인딩 시 `503 db_unconfigured` 폴백:
  - `GET /api/spaces/:spaceId/exhibitions` — 소유자는 `public` + `private` 전부, 비소유자/비인증은 **공개 공유된 공간의 `visibility='public'`만** (비공개 존재 여부·`owner_hash` 비노출). 응답은 `creations` · `creation_sources` 와 **실시간 조인**(제목·본문·종류·`currentVersion`·`updatedAt`·`sources[]`·`authorLabel`)
  - `POST /api/spaces/:spaceId/exhibitions` — 공간 소유자 + 원본 창작물 소유자 동시 검증(타인 `403`), 같은 `creation_id`를 여러 공간/슬롯에 전시 허용, 슬롯 중복 `409 slot_occupied` · 중복 id `409 exhibition_exists` · 없는 창작물 `404 creation_not_found` · 상한 `MAX_EXHIBITIONS_PER_SPACE = 48`, 요청 ≤ 16 KB
  - `PUT /api/exhibitions/:id` — 소유자 검증(`exhibition_type` · `slot_key` · `position_json` · `sort_order` · `visibility` 갱신) · `DELETE /api/exhibitions/:id` — 소유자 검증, **`exhibitions` 행만 삭제**(`{ ok: true, deleted, creationPreserved: true }`, `creations` 원본 유지) · `GET /api/exhibitions/:id` — 소유자는 항상, 방문자는 `visibility='public'` 이고 상위 공간이 공유(`share_slug`)된 경우만(비공개는 `404 not_found` — 제목/본문/작성자/원본 미노출)
  - `GET /api/share/:slug` — 기존 응답에 **새니타이즈된 `exhibitions[]`**(`visibility='public'`만, 실시간 조인, `owner_hash` 등 소유자 필드 0) 추가
  - 작성자 표기는 중립 상수 `Reading Atlas 독자` — 응답 어디에도 `owner_hash` 미포함. 커뮤니티 큐레이션/관리자 승인은 PR #15 범위 밖
- **클라이언트 스토어 · 동기화 (`src/exhibition/types.ts` · `src/exhibition/slots.ts` · `src/exhibition/exhibitionStore.ts` · `src/sync/cloudSync.ts`)**:
  - `localStorage['reading_atlas_exhibitions_v1']` — 전시 배치만 저장(`spaceId` · `creationId` · `exhibitionType` · `slotKey` · `position{x,y,z,rotY}` · `sortOrder` · `visibility`, 제목/본문 복사 없음). 렌더링 시 `creationStore`와 **실시간 조인**하므로 원본 수정 즉시 반영·전시 삭제 시 원본 보존·D1 `0003` 미적용 환경에서도 로컬 무오류 폴백
  - `slots.ts` — 방 배치(가구·창·문·스콘)에서 벽면 빈 구획·책장 선반·독서대 자리를 결정적으로 계산(`wall-east/west/south/north` · `shelf-1..4` · `lectern-main`), 같은 슬롯 충돌 방지
  - `cloudSync.ts` — `pushExhibitionToCloud`(POST → 409 `exhibition_exists` 시 PUT → 이후 PUT) · `deleteExhibitionFromCloud` · `pullExhibitionsFromCloud` · `GET /api/share/:slug` 의 `exhibitions[]` 정규화(`SharedRoom.exhibitions`). `db === 'd1'`일 때만 동기화, 오프라인/미설정은 조용한 로컬 폴백
- **3D 전시 오브젝트 (`src/scene/ExhibitionObjects.ts` · `src/scene/PersonalLibraryScene.ts`, 공유 방문 모드 `SharedBuildingScene` 포함)**:
  - **`bookshelf` 책장 전시** — 책장 선반 위에 세워 두는 양장본(직물 커버/책등 캔버스 텍스처, 제목 금박, 창작물 해시에 따른 emerald · burgundy · brass 색 변주)
  - **`frame` 벽면 액자** — 월넛 · 황동 프레임 벽면 플라크(캔버스 760×964: 제목 · 본문 길이 맞춤 레이아웃 · 출처 인용 · `지은이 · {authorLabel}` · `v{n}`), 벽 오클루전 페이드에 연동해 가려지면 함께 페이드/숨김
  - **`lectern` 독서대** — 월넛 · 황동 강연대 위 펼친 원고(좌: 제목/메타 · 우: 본문 발췌 캔버스 페이지, 리본)
  - **레이캐스팅 인터랙션** — 클릭/탭(≤8px · ≤800ms)으로 전시물을 열면 **에디토리얼 Exhibition Reader** (`src/ui/exhibitionReader.ts`, `#exhibition-reader` 우측 시트: 종류 배지 · 전시 형태 · 공개 범위 · 제목 · `지은이 · Reading Atlas 독자` · `v{n} · 날짜` · 출처 인용/출처 카드 · 본문 문단 · `원본은 CREATOR STUDIO에 그대로 보관` 안내), 캐릭터 이동·카메라 오빗과 충돌 없음
  - `dispose`/재빌드/문서회전 대응, 벽면 액자 페이드, 모바일 터치 탭 시트 클릭스루 방지(`drawerManager` 가드)
- **UI (`src/ui/exhibitionManager.ts` · `src/ui/libraryEditor.ts` · `src/ui/libraryManager.ts` · `src/main.ts` · `src/style.css`)**:
  - `MY LIBRARY` 공간 카드 **`전시 관리`** 버튼 + 개인 방 HUD 상단 **`전시 관리`** 버튼 → `#exhibition-manager` 드로어(트래버틴/서피스/먹색/에메랄드/브래스, 1px 헤어라인, 그림자 0, Dusk 변수 지원, 데스크톱·모바일 대응)
  - `+ 전시물 추가` → `CREATOR STUDIO` 창작물 선택 → 전시 형태(`책장` / `벽면 액자` / `독서대`) → 자리(슬롯, 사용 중 자리 비활성·안내) → `공개 / 비공개` → 전시. 카드에서 자리 변경 · 공개 범위 전환 · `미리보기` · `전시 제거`(인라인 확인: **“원본 글은 CREATOR STUDIO에 그대로 유지됩니다.”**) · **`방문자 관점 보기`** 토글(비공개 전시를 목록과 3D에서 즉시 숨김, 닫으면 초기화)
  - `main.ts` Debug API `__readingAtlas.exhibitions` (`state()` · `reader()` · `scene()` · `preview(id)` · `closeReader()` · `openManager(spaceId)` · `openForActiveSpace()`)
- **검증 (모두 실제 실행 결과)**:
  - `tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build` **0 errors**
  - `node scripts/verify_exhibition_api.mjs` (in-memory D1 mock) **128/128** — 추가/목록/수정/삭제 · 같은 `creation_id` 다중 공간·슬롯 전시 · 전시 삭제 후 원본 `creation` 보존 · 원본 수정 후 `GET /api/spaces/:spaceId/exhibitions` · `GET /api/share/:slug` 실시간 반영 · 소유자 전용 쓰기(타인 `403`) · 비공개 전시 방문자 `404`/`/api/share` 미포함(누출 0) · `503 db_unconfigured` 폴백 · `0003` 스키마 + `0001`/`0002`/기존 `creations`·`spaces`·`journals` 회귀
  - `python3 scripts/verify_personal_exhibition_ui.py` (Playwright 단일 스크립트, 데스크톱 `1280×720` + 모바일 `390×844`) **125/125** — Studio 글 작성 → MY LIBRARY → `전시 관리` → `bookshelf`·`frame`·`lectern`(1개 비공개) 추가 → 새로고침 영속 → 3D 전시물 렌더 → 3D 클릭으로 Exhibition Reader → `방문자 관점 보기` 비공개 숨김 → 원본 수정 실시간 반영 → 전시 제거(원본 보존) → 기존 캐릭터 보행·카메라·`M/F`·`MY LIBRARY`·`STUDIO` 무결성, 콘솔/페이지/실패 요청/HTTP≥400 **0**
  - 스크린샷(육안 확인): `/workspace/browser/ra-pr15-room-exhibitions.png` · `/workspace/browser/ra-pr15-exhibition-reader.png` · `/workspace/browser/ra-pr15-manager.png` · `/workspace/browser/ra-pr15-mobile.png`
- **라이브 배포 (PR #15 머지 후 실행)**: `main` `b013162` 기준 `npm run build`(`tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build`) **0 errors** → 원격 D1 `reading-atlas-db`(`3744e740-2a7f-4e5d-8f57-53d5f100c778`)에 `migrations/0003_personal_exhibitions.sql` 적용 — 대시보드 D1 콘솔에서 실행(배포용 `CLOUDFLARE_API_TOKEN` 에 D1 편집 권한 없음): `exhibitions` 테이블 + `idx_exhibitions_space_sort` · `idx_exhibitions_creation` · `idx_exhibitions_owner` 인덱스 생성, `d1_migrations` 에 `0003_personal_exhibitions.sql` 기록(id 3) → **`reading-atlas` Worker만** `wrangler deploy` — Version ID **`39ee003c-404a-4d1d-b64d-a22e9b50acc4`** (`https://reading-atlas.ccrlcy.workers.dev`, 100% 배포, 다른 Worker 미접촉) → **라이브 스모크 30/30 PASS**: `GET /api/health` `{ok:true,db:"d1"}` · `GET /` 200 및 SHA-256 `dae543e1783a…` = `dist/index.html` 일치 · 임시 토큰 A로 공간(공유 슬러그 발급)·창작물 1·전시 2(공개 `frame` `wall-north` + 비공개 `lectern` `lectern-main`) 생성(201) · 소유자 목록 2건 vs 비인증 방문자·User B 각 1건(공개만) · `/api/share/:slug` 공개 전시 1건만 포함·`owner_hash` 0·익명 `Reading Atlas 독자` 표기 · 비공개 전시 방문자 `404` · User B 삭제 `403` · User A 삭제 `200 creationPreserved:true` 후 원본 창작물·출처 유지 확인 · 정리 후 API 조회 모두 `not_found` · D1 콘솔 잔여 행 `exhibitions 0 · creations 0 · creation_versions 0 · creation_sources 0 · spaces 0`(기존 `journals 1`만 유지)

## 16. 피바디 그랜드 아트리움 폭 확장 (PR #16 · `63c9bff` · 완료 · 라이브 배포)

`feat: widen Peabody atrium for calm multiplayer circulation`. 피바디 도서관 아트리움을 7.6m 폭에서 **12.8m 폭**으로 넓혀 멀티플레이 보행 동선을 편안하게 했다(`DIM.halfW 3.8 → 6.4`, 약 1:1.45 W:H).

- **치수 (`src/scene/dimensions.ts`)**: `halfW 6.4` · 천창 `skyHalfW 2.35 → 4.2` · 엔드 열 `±2.133m`(3개 ~4.27m 베이) · `OUTER_X 8.78` · `SHELF_X 8.30`
- **씬 반영**: `architecture.ts`(확장 폭 기준 발코니·기둥·천창) · `books.ts`(end 벽 서가 10→14 컴파트먼트) · `furniture.ts`(독서 테이블 `TABLE_X ±1.55 → ±3.6`, 램프 `±2.85 → ±4.4`) · `lighting.ts`(실내 점등 `±3.6` · 거리 `10.5`) · `atmosphere.ts`(빛기둥 폭 `1.55~1.8 → 2.0~2.45` · 먼지 범위 `6.9 → 11.8`) · `PeabodyScene.ts`(그림자 카메라 `±8 → ±11`) · `reader.ts`(`READER_PLACEMENT x -0.62 → -2.67`) · `cameraRig.ts`(`CAMERA_PRESETS` 확장 폭에 맞게 · 타깃 X 클램프 `±(SHELF_X - 0.7)`)
- **상호작용·이동**: `anchors.ts`(좌석 스탠드 `±(SHELF_X - 0.8)` · 책상 스팟 `±2.61` · 서가 앵커 `±7.32`) · `movement.ts`(`MOVEMENT_BOUNDS minX/maxX = ±(SHELF_X - 0.6)` = ±7.7)
- **라이브 배포**: `main` `63c9bff` 기준 `npm run build` 0 errors → 2027-01-02 09:22 KST `reading-atlas` Worker로 **최초 배포** — Version ID **`3d011fb4-462c-472b-9e91-88f3305161e8`** (`GET /` 200 · SHA-256 `cad9e6963d00…` 일치 · `GET /api/health` `{ok:true,db:"d1"}` · 다른 Worker·D1 미접촉). 이후 PR #17 합본 배포로 현재 라이브 Version ID **`1dc67bf0-ab42-4a0e-86fe-2393b8f44506`**.
- **PR**: https://github.com/ccrlcy/reading_atlas/pull/16 (머지·배포 완료)

## 17. 모바일 카메라·조이스틱 편안함 개편 (PR #17 · `3ef0284` · 완료 · 라이브 배포 Worker `1dc67bf0`)

`🎯 1. 추천: 분리형 힐링 시점 (이동 시 카메라 고정 + 오른손 드래그 회전 · 플로팅 조이스틱 · 거리 4.4m)` 구현. `main` `f8ad6ee`에서 분기해 PR #17을 열어 **2027-01-02 머지(`3ef0284`) · PR #16과 합본으로 라이브 배포 완료** — Worker Version ID **`1dc67bf0-ab42-4a0e-86fe-2393b8f44506`**. Antigravity PR #16(`feature/peabody-grand-atrium`, 이미 `main` `63c9bff`에 머지)의 `CAMERA_PRESETS` 좌표 · `dimensions.ts` · `furniture.ts` · `MOVEMENT_BOUNDS` 공식 · `READER_PLACEMENT`는 건드리지 않아 `git merge-tree` 기준 **충돌 없는 깨끗한 병합**이다. `ccrlcy/maru`·캐릭터 리깅 GLB·Mixamo 클립 무변경.

- **`ExploreController` (`src/game/movement.ts` · `src/scene/cameraRig.ts`)**: 걸을 때 `camYaw`가 캐릭터 yaw를 따라가던 자동 회전 되먹임 삭제 → 카메라 yaw/pitch는 **수동 드래그로만** 이동(마우스는 캔버스 전체, 터치는 오른쪽 절반 — 왼쪽 아래는 조이스틱 전용). 드래그 목표값으로 지수 감쇠(λ 14), `camPitch` 클램프 `[0.18, 0.72]`, 위치/타깃 추적 완화(`kp 3.0` · `kt 4.6`), `CAMERA_BOUNDS`(바닥 `y ≥ 0.55` 포함)는 매 프레임 유지. 프레이밍 `dist 4.4`(착석 `3.3`) · 기본 `pitch 0.31` · `side 0` · `fov 58` · `lookAhead 0.35`. 이동은 현재 `camYaw` 기준 카메라 상대. `exploreInfo()`에 `camPitch` 추가.
- **`VirtualJoystick` (`src/ui/joystick.ts` · `src/style.css`)**: `MAX_TRAVEL 50px` · 데드존 `0.12` · 104px 헤어라인 링 + 브래스 눈금 + 44px 에메랄드 썸. **왼쪽 아래 구역**(왼쪽 절반 · 위쪽 55% 아래)의 캔버스를 터치하면 링이 손가락으로 떠오르고(플로팅), 50px를 넘기면 앵커가 손가락을 따라 재중심화되어 방향 전환이 즉시 반응. `pointerId` 독립 추적 · `touch-action: none` · `setPointerCapture` · window 추적으로 멀티터치 안전, 해제/`blur`/HUD 숨김/`dispose`에서 리셋. `libraryEditor`·`buildingHud`·`sharedRoomBanner` dispose에서 리스너 정리.
- **3개 씬 통일 (`src/character/CharacterController.ts` · `PersonalLibraryScene.ts` · `SharedBuildingScene.ts` · `BuildingLayout.ts`)**: 개인 서재·공동 건물도 `camDistance 4.4`(착석 `3.3`) · `pitch 0.30` · `side 0` · 피치 클램프 `[0.18, 0.72]` · 드래그 감도 하향(`0.0042`/`0.003`) · 각도 감쇠(λ 14) · 카메라 추적 λ 7, 방 에디터 `OrbitControls rotateSpeed 0.45` · `dampingFactor 0.07`. 보행 중 카메라 자동 회전 없음. 좌석·책상·서가·문·전시물 레이캐스팅(짧은 탭 `≤8px`만 열림)·`M/F`·`MY LIBRARY`·`CREATOR STUDIO` 유지. 공동 건물 디버그 상태에 `camPitch`·`camDistance` 추가.
- **검증 (실제 실행 결과)**: `tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build` **0 errors** · `python3 scripts/verify_pr16_mobile_camera.py`(신규 Playwright · `/api/health` `db: unconfigured` 로컬 모드) **데스크톱 `1280×720` 51/51 PASS** + **모바일 `390×844` 42/42 PASS** — 보행 중 `camYaw` 변동 0 · 4.4m/중심 정렬 · 우측 드래그·피치/바닥 클램프 · 회전 후 이동 축 · 좌석/독서/일어서기 · `M/F` · `STUDIO`/`MY LIBRARY` · 방 전시 드래그 vs 탭 · 공동 건물 일관성 · 실제 터치(CDP) 플로팅 조이스틱(50px 초과 재중심화 · 즉시 반전 · 데드존 · 리셋) · 멀티터치 동시 조이스틱+카메라 · 콘솔/페이지/실패 요청/HTTP≥400 **0**. (샌드박스 SwiftShader는 1280×720에서 다수 프레임 후 WebGL 컨텍스트가 드랍될 수 있어 스크린샷은 라이브 컨텍스트 시점에 캡처 — 앱 오류 아님.)
- **스크린샷(육안 확인)**: `/workspace/browser/ra-pr16-peabody-desktop.png` · `/workspace/browser/ra-pr16-peabody-mobile.png` · `/workspace/browser/ra-pr16-room-mobile.png`
- **라이브 배포 (PR #17 머지 후 실행)**: `main` `3ef0284` 기준 `npm run build`(`tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build`) **0 errors** → **`reading-atlas` Worker만** `wrangler deploy` — Version ID **`1dc67bf0-ab42-4a0e-86fe-2393b8f44506`** (`https://reading-atlas.ccrlcy.workers.dev`, **PR #16 + PR #17 합본** · 신규 자산 3개 `/index.html`·`/assets/index-Bej3j39v.css`·`/assets/index-CcL5D40K.js` 업로드·나머지 255개 기존 자산 재사용 · 바인딩 `env.DB (reading-atlas-db)`·`env.ASSETS` 유지 · 다른 Worker·D1 미접촉) → **라이브 검증**: `GET /` **HTTP 200**, SHA-256 `95981bbf53d91b25321f79798e6c03000f66874ea7dd5b6e0a30c8c735bd07c4` = 로컬 `dist/index.html` **일치** · `GET /api/health` **HTTP 200** `{"ok":true,"db":"d1"}` · `assets/index-CcL5D40K.js` HTTP 200
- **PR**: https://github.com/ccrlcy/reading_atlas/pull/17 (머지 `3ef0284` · 완료 · 라이브 배포)

## 18. Exploration & Discovery (PR #18) · Personal Exhibition System (PR #19) — 머지·라이브 배포 (2027-01-02)

`main` **`ea706ad`** (`ea706ade1544a38b9016c71b44a8effb0c6ac37a`, PR #18 `0d8366ff24e37b63b03dc6806e88c45cc42ebd94` → PR #19 `ea706ad`) 기준으로 **`reading-atlas` Worker만** 라이브 배포했다. 다른 Worker(`maru`·`little-island` 등)·D1 마이그레이션·기존 사용자 데이터는 건드리지 않았다.

- **빌드**: Node `v22.19.0` · `npm ci` 0 vulnerabilities · `npm run build`(`tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `vite build`) **0 errors** — `dist/assets/index-BFJEqwNu.js`(1,222.76 kB · gzip 335.45 kB) · `dist/assets/index-Cu-0fo1Z.css`(155.84 kB · gzip 29.67 kB)
- **D1**: `0001`~`0005` 기존 적용 상태 유지(마이그레이션 재실행·DB 초기화·기존 행 변경 없음). `GET /api/exploration` 200 응답으로 `0004` 테이블(`exploration_state`·`exploration_discoveries`·`exploration_journal_entries`) 라이브 조회를 확인했고, `0005` `exhibition_metadata` 쓰기·조회를 라이브에서 확인했다.
- **배포**: Cloudflare 계정 `3591b830bebd5af75a4fff8805f03c0a`(`wrangler whoami` 확인) → `wrangler@4.177.0 deploy` → Worker **`reading-atlas`**, Version ID **`180c7456-34f3-4362-acd6-335a9d834bd6`**, `https://reading-atlas.ccrlcy.workers.dev` — 2027-01-02 14:22 KST (05:22 UTC). 새 정적 자산 3개(`/index.html`·`/assets/index-Cu-0fo1Z.css`·`/assets/index-BFJEqwNu.js`) 업로드, 기존 자산 255개 재사용. 바인딩 `env.DB (reading-atlas-db)` · `env.ASSETS` 유지.
- **라이브 확인**:
  - `GET /` **HTTP 200** — SHA-256 **`b441f750fb4487b5b51e683e0dc9a5794387380df19805a562274fbeff48f84f`** = 로컬 `dist/index.html` 일치 (배포 직후 첫 요청은 엣지 전파 중 직전 PR #17 `95981bbf…` 문서가 잠깐 반환됐고, 재요청에서 새 해시 확인) · `assets/index-BFJEqwNu.js` 200 · `assets/index-Cu-0fo1Z.css` 200
  - `GET /api/health` **HTTP 200** `{"ok":true,"db":"d1"}` · 토큰 없는 `/api/spaces`·`/api/creations`·`/api/exploration` → `401 missing_owner_token`
- **PR #19 라이브 스모크 (전시·권한·정리)**: 임시 토큰 A/B와 `smk…` 접두사 테스트 행으로 단일 패스 실행 후 전부 정리했다.
  - 공간 3개 `PRIVATE`/`VISITORS`/`PUBLIC` 저장 확인(`private`/`visitors`/`public`), 창작물 1개(v1·출처 1) 생성, 전시 3개(`private`·`visitors`·`public`) 생성 + `PUT /api/exhibitions/:id/transform`로 `displayKind=display_table`·`collectionTag=reading_log`·`privacy=visitors`·`offset{x:0.5,y:0.1,z:-0.25,rotY:0.7854}` 저장·재조회 확인
  - **PRIVATE**: 비공유 `PRIVATE` 공간 방문자 조회 `403 forbidden` · 비공개 전시는 방문자/공유 링크 방문자 단건 조회 `404` · `/api/share/:slug` 목록에서 제외 · 소유자만 `200`
  - **VISITORS**: 공유 링크(`?share=<slug>` · `/api/share/:slug`)로만 노출, 공유 파라미터 없는 방문자 목록에서는 제외(`PUBLIC`만 반환)
  - **PUBLIC**: 공유 링크와 공유 파라미터 없는 방문자 공개 목록(`public_only`) 모두에서 노출 (전역 공개 디렉터리 엔드포인트는 없고 공간별 방문자 목록·공유 링크가 공개 노출 경로)
  - **소유자 격리**: 비소유자 B의 `PUT /api/creations/:id` · `PUT /api/exhibitions/:id` · `PUT .../transform` · `DELETE /api/exhibitions/:id` · `PUT/DELETE /api/spaces/:id` · `POST /api/spaces/:id/exhibitions` · `DELETE /api/creations/:id` 모두 `403 forbidden`, 무토큰 쓰기 `401`. `PATCH` 전시 라우트는 미구현으로 `405 method_not_allowed`(무토큰 `401`) — 차단 확인 및 차단 후 데이터 무변경 확인
  - **owner_hash 비노출**: 캡처한 전체 응답(공유·방문자·소유자·오류 포함)에서 `owner_hash`/`ownerHash`/해시·토큰 값 0건, 공유 응답 작성자 표기는 `Reading Atlas 독자`
  - **전시 삭제 시 원본 보존**: `DELETE /api/exhibitions/:id` → `200 {creationPreserved:true}` → 원본 `GET /api/creations/:id` 200(제목·v1·출처 1 유지), `/versions` 1건 유지, 삭제 전시 `404`, 공유 링크 목록에서만 제거
  - **정리**: 테스트 전시 3개 · 창작물 1개(버전 1·출처 1) · 공간 3개 API 삭제(각 200) → 소유자 A 재조회 `spaces 0 · creations 0 · exhibitions 0`, 삭제 창작물 `404`, 삭제 공간 공유 슬러그 `404`. **잔여 테스트 행 0** (API 기준; 배포용 토큰은 D1 조회 권한 없음 `7403`이라 CLI 행 수 직접 조회는 미실행)
  - **PR #18**: `GET /api/exploration` 신규 토큰 A/B 각각 `200 {"ok":true,"state":null,"discoveries":[],"journal":[]}`, 무토큰 `401`, 잘못된 `kind`/`eventType`/`state` 요청 `400 invalid_kind`/`invalid_event_type`/`invalid_state`(쓰기 전 검증). **유효 쓰기 경로(`PUT /api/exploration`·`POST /discover`·`POST /journal`)는 라이브에서 실행하지 않았다** — 탐험 행은 삭제 API가 없고 배포용 토큰에 D1 권한이 없어 테스트 행을 지울 수 없기 때문(테스트 행 0 유지 목적). 라우트·인증·검증·`0004` 테이블 조회는 확인됨.
  - 스모크 결과 원문: `/workspace/tmp/ra18_smoke_results.json` (63/63 PASS) · 배포 로그 `/workspace/tmp/ra18_deploy.log`
- **PR**: https://github.com/ccrlcy/reading_atlas/pull/18 (머지 `0d8366f`) · https://github.com/ccrlcy/reading_atlas/pull/19 (머지 `ea706ad`)


---

## 19. 게임 스토리보드 및 첫 방문 오프닝 연출 명세 (2027-01-02)

전체 게임 경험과 첫 방문 연출을 별도 제작 문서로 구체화했다.

- **문서**: [`docs/GAME_STORYBOARD.md`](GAME_STORYBOARD.md)
- **게임 루프**: `EXPLORE → DISCOVER → READ → REFLECT → COLLECT → CREATE → CURATE`
- **스토리 구조**: PROLOGUE + CHAPTER 1~5 (첫 방문 → 발견 → 생각 기록 → 개인 공간 → 공동체 → 지식 세계)
- **오프닝**: 약 82초, 20컷. 카메라 구도/이동, 캐릭터·배경 동작, 화면 텍스트, 사운드, 전환 타이밍을 컷 단위로 정의.
- **첫 방문 튜토리얼**: 이동 → 서가 탐색 → 책 열기 → 문장 저장 → MY STUDY 확인 → 자유 탐험.
- **캐릭터 행동**: Idle/Walk/Sit/Read/Look Around/Wave/Nod 등 우선순위와 상태 전이를 명세. 현재 애니메이션 클립이 없는 상태와 정식 클립 구현을 명확히 구분.
- **연출 원칙**: 오프닝 건너뛰기, 재방문 자동 생략, 사운드·모션 감소 설정 존중, 모바일 안전 영역, 기존 Three.js 씬 재사용.
- **당시 구현 상태**: 기획·문서화 완료 시점의 기준. 컷씬 실제 구현은 §20을 참조하며, 전용 오디오·추가 캐릭터 애니메이션은 별도 개발 범위다.



## 20. Opening Cinematic 구현·QA (2027-01-02)

- 코드: `src/game/openingCinematic.ts`, `src/game/openingCinematic.css`, `src/scene/cameraRig.ts`, `src/scene/reader.ts`, `src/scene/PeabodyScene.ts`(stats `cameraFov`), `src/ui/bookReader.ts`, `src/main.ts`.
- 구현 이력: PR #22(스토리보드 문서)·PR #23(`feature/opening-cinematic`, 머지 `712fad1`)로 20컷/82초 실시간 카메라 시퀀스가 `main`에 들어왔다. 이후 QA·보완 PR **#24** (`fix/opening-cinematic-qa`, 커밋 `6d6975b`)에서 실제 브라우저 검증과 연출·레이아웃 보완을 수행했다 (**리뷰 대기, 머지·라이브 배포 안 함** — 라이브는 `712fad1` 기준 그대로).
- 타임라인: **20컷 / 82초**(4초×18 + 5초×2: 컷 12·19) 유지. 컷 전환 1.05초 ease-in-out 보간, 컷 18은 4초간 약 19° 오비트 드리프트 후 클로즈업 안착.
- 카메라 보완: 컷 01 하이 와이드(천창), 05 캐릭터 미디엄, 07 POV 클리핑 제거, 08 오버숄더, 09 책상 디테일, 10 우측 서가 숏, 12~15 캐릭터를 왼쪽 1/3로 재구도, 16 대각 하이 와이드, 18 오비트+클로즈업, 19 오버숄더 와이드, 20 게임 기본 카메라 매치 컷. 컷별 상세 표는 `docs/GAME_STORYBOARD.md` §14.2.
- 캐릭터: 기존 절차 호흡·sway·시선에 더해 `ReaderCharacter.setLookCue()` — `mixamorigHead` 본 회전 + 미세 `bodyYaw`로 컷 05·06·08·11~15·18의 고개 들기/숙이기/카메라 응시를 구현. 두 GLB는 `animations: []`라 Walk/Read/PickUp/Save 클립과 컷 08·19의 실제 걸음은 **미구현**이며, AnimationMixer에 클립이 붙으면 cue는 자동 비활성화된다.
- UI/레이아웃: 컷씬 동안 크롬·퀘스트 HUD·토스트·show-ui 숨김. 드로어(Book Reader 컷 12~14, MY STUDY 컷 15)와 캡션 충돌 해소 — 데스크톱(≥900px)은 캡션을 좌측 자유 영역으로, <900px는 시트를 캡션 밴드 위에서 종료하고 시트 헤더 우측 패딩으로 Skip 버튼과 분리, 컷씬 중 시트 닫기(×) 버튼 숨김. 모바일 가로 오버플로 0.
- 공유 링크: `?room=<slug>`에 더해 `?share=<slug>`도 별칭으로 인식해 공유 장면 진입 시 오프닝을 자동 생략.
- 검증 API: `window.__readingAtlas.openingCinematic.{play,skip,seek,state}`(`state()`에 `elapsed/totalDuration/cuts` 추가), `stats()`에 `cameraFov` 추가, `readerInfo().pose`에 cue 값 추가.
- 데이터 보호: 미리보기(`openPreviewAt`)는 `readBookIds`·문장·노트·독서시간을 남기지 않고, 오프닝은 퀘스트·발견·스탬프를 기록하지 않는다. Skip/Esc/자연 종료 후 카메라(FOV 포함)·캐릭터 위치/회전/look cue·열린 드로어·입력 복구 확인.
- Playwright 실브라우저 검증(SwiftShader, 로컬 `vite build` dist): 데스크톱 1280×720 · 모바일 390×844 터치 — 전 20컷 카메라/자막/레이아웃 **81/81 + 81/81 PASS**, 첫 방문 자동 재생, Skip 버튼, Esc(컷 15 MY STUDY 열림), 자연 종료(81.8초→종료 경로), 재방문, `?share=`/`?room=`, reduced-motion, 데이터 보호, 콘솔/페이지 오류 0, 회귀(WALK 이동, Book Reader, MY STUDY, ATLAS·40). 상세·한계: `docs/GAME_STORYBOARD.md` §14.4.
- 빌드/타입: `npx tsc --noEmit` · `tsc --noEmit -p tsconfig.worker.json` · `npm run build` 모두 오류 0 (Node v22.19.0).
- 미검증/한계: SwiftShader 약 1fps로 실시간 82초 자연 재생·전환 보간의 프레임 관찰은 못 하고 `seek`로 전 컷 구도·상태 + 81.8초→종료 경로만 실측했다. 실기기 GPU·iOS Safari/Android Chrome 미검증. 렌더 루프 `dt` 0.05초 상한으로 20fps 미만 기기에서는 재생 시간이 늘어날 수 있다. 컷씬 전용 오디오·클립 애니메이션 미구현.
- 상태: PR #24 (`fix/opening-cinematic-qa`, 커밋 `6d6975b`) 리뷰 대기. **머지·라이브 배포 안 함.**

## Exhibition Creation Phase 1 — Exhibition Core (`feature/exhibition-core`)

- **상태:** 구현 완료 · PR 검토 대기 (자동 병합/라이브 배포/원격 D1 적용 미실행)
- **기준 커밋:** `main` @ `13b5dfd` (PR #25 기획서 `docs/EXHIBITION_CREATION_SPEC.md` 포함)
- **신규 마이그레이션:** `migrations/0006_exhibition_core.sql` (`exhibition_venues`, `exhibition_projects`, `exhibition_project_collections`, `exhibition_project_items` 추가, 기존 `0001`~`0005` 무변경)
- **주요 기능:**
  - 전시 프로젝트 CRUD (기본 `PRIVATE` / `DRAFT`)
  - 공간 유형 2종 지원 (`PERSONAL_LIBRARY` 기존 공간 소유권 검증, `INDEPENDENT_VENUE` 독립 전시관)
  - 전시별 사용자 정의 컬렉션 CRUD 및 순서 변경(`reorder`), 삭제 시 항목 `미분류` 해제(원본 보존)
  - 원본 콘텐츠 참조 연결(`BOOK`, `QUOTE`, `WRITING`, `JOURNAL`, `OBJECT`), 비공개/초안 원본의 `PUBLIC` 전시 연결 서버 차단
  - `ExhibitionCorePanel` UI (`MY LIBRARY -> 전시 관리 -> 내 전시 프로젝트`)
- **검증:**
  - `npm run build`: **PASS**
  - 로컬 `node:sqlite` Worker API·보안·원본 보존·기존 Personal Exhibition 회귀 테스트: **PASS**
  - Playwright 데스크톱/모바일 브라우저 UI 테스트: **NOT TESTED**
  - 실제 iOS/Android 기기 테스트: **NOT TESTED**
- **Phase 2 대기:** 3D 자유 배치 편집기, 독립 전시관 3D 씬 네비게이션, 큐레이터 노트/동선

## Exhibition Creation Phase 2 — 3D Exhibition Builder (`feature/exhibition-builder-3d`)

- **상태:** 구현 완료 · PR 검토 대기 (자동 병합/라이브 배포/원격 D1 적용 미실행)
- **기준 커밋:** `main` @ `ba45dda`
- **신규 마이그레이션:** `migrations/0007_exhibition_builder_layouts.sql` (`exhibition_builder_layouts`, 기존 `0001`~`0006` 무변경)
- **주요 기능:**
  - `3D 전시실 열기` 진입 (`ExhibitionGalleryView` — `PERSONAL_LIBRARY` 및 `INDEPENDENT_VENUE` 갤러리 룸)
  - 기존 `ExhibitionObjects`(`bookshelf`/`frame`/`writing_frame`/`lectern`/`display_table`) 및 65본 `ReaderCharacter`(`readerRig`) 재사용
  - 제작 모드: 이동(X/Y/Z)·회전(Y)·크기(Scale `0.5~2.0`)·그리드 스냅(`0.25m`)·정렬(벽/중앙)·복제·삭제(배치만 제거, 원본 보존)·Undo/Redo(`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`)·D1 저장/불러오기
  - 관람 모드: 편집 툴바 숨김, 65본 캐릭터 이동(WASD/방향키/모바일 터치 D-pad), 전시물 클릭 열람
- **검증:**
  - `npm run build`: **PASS** (0 errors)
  - 로컬 `node:sqlite` 배치 CRUD·범위 클램프·Undo/Redo·소유권 `403`·비공개 필터·원본 보존 테스트: **PASS**
  - Playwright PC(1280×720) / 모바일(390×844) 캡처 검증: **NOT TESTED**
  - 실제 iOS/Android 기기 테스트: **NOT TESTED**
