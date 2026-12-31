# Reading Atlas — 그래픽 파이프라인 · 신규 UI 컬러 · 개발 스펙

> 작성일: 2026-12-31  
> 원칙: **기존 프로젝트(마루 등)의 코드·색상·UI 토큰을 일절 참조·재사용하지 않고**, 2026년 외부 고퀄리티 3D 웹·에디토리얼 디자인 사례만으로 독립 설계한다.

---

## 1. 참고한 외부 사례 (2026년 조사)

### 3D 웹 그래픽 / 조명 파이프라인
- **Three.js WebGPU Sunlit Hall** (`threejs.org/examples/webgpu_demo_hall.html`) — 볼류메트릭 태양광, 베이크드 라이트 프로브, 평면 반사
- **wende/turbine-hall** (`github.com/wende/turbine-hall`) — 1024² 베이크드 간접광(WebP), Three Good Godrays, 256방향 AO, 하프플로트 HDR·ACES 톤매핑
- **isaddiq/PortfolioMuseum** (`github.com/isaddiq/PortfolioMuseum`) — Poly Haven CC0 스캔 PBR(헤링본·석회암·플라스터), 오쿨루스 빛기둥, 평면 반사 바닥
- **Eric Rhea Light Lab** (`ericrhea.com/toolslab/lightlab`) — 실제 색온도(Kelvin) 기반 프랙티컬 조명(2700K 스탠드 vs 6500K 자연광), 벽 간접 바운스
- **Codrops Blender → Three.js Museum** — Blender 베이크 + 파워오브투(1024/2048) 텍스처 + 낮은 드로우콜

### 에디토리얼 UI / 컬러 시스템
- **Stripe Press** — 1px 헤어라인, 무그림자, 각진 모서리, 세리프 중심 출판물 조판
- **Literal** — 따뜻한 모노크롬 캔버스 위 단일 딥 그린 포인트
- **Readwise** — 인쇄 먹색과 형광펜 하이라이터 계층
- **The Noguchi Museum** — 흑백 대비와 사진·공간을 주인공으로 두는 비대칭 전시 레이아웃

---

## 2. 그래픽 핵심 파이프라인 (성능 & 퀄리티 동시 확보)

1. **베이크드 간접광(Lightmap) + AO (필수)**
   - 실시간 포인트 라이트를 남발하지 않는다.
   - Blender Cycles 또는 Lightmapper로 `1024²~2048²` 간접광·Ambient Occlusion 맵(WebP/EXR→HDR)을 구워 정적 건축물에 적용한다.
2. **볼류메트릭 빛기둥(Godrays) + 부유 먼지**
   - 높은 창문·천창(Oculus)·아치 사이로 떨어지는 태양광 기둥을 깊이 기반/그라데이션 셰이더로 얹고 느린 먼지 입자로 공기감을 살린다.
3. **실사 스캔 PBR 재질 (Poly Haven CC0)**
   - 헤링본 원목, 트래버틴 대리석, 석회벽, 브러시드 황동, 가죽/린넨 장정을 **실제 미터 단위 UV**로 매핑한다(Albedo + Roughness + Normal).
4. **영화 세트식 색온도 대비**
   - 창밖 자연광(`6500K` 차가운 백색/하늘색) ↔ 책상 뱅커 램프(`2700K` 호박색)로 공간 깊이를 만든다.
5. **카메라 후처리 & 품질 티어**
   - `ACESFilmicToneMapping` + 하이라이트 전용 `Bloom`(전구·촛불·창빛에만 반응).
   - **High (데스크톱)**: 대리석/원목 바닥 평면 반사(Fresnel), 고해상도 라이트맵.
   - **Standard (모바일)**: 평면 반사 비활성, 라이트맵 + 베이크드 AO + Godrays 유지로 60fps 목표.

---

## 3. 신규 UI 컬러 & 타이포그래피 시스템

기존의 베이지·한지·다크 네이비·파스텔 카드 계열을 완전히 배제하고, **고전 도서관 뱅커 램프와 트래버틴 석재**에서 추출한 출판·뮤지엄 팔레트를 사용한다.

| 역할 | 라이트 (주간 열람실) | 다크 (야간 서재) | 용도 |
| --- | --- | --- | --- |
| **Canvas** | `#F5F3EE` (Travertine Paper) | `#1A191B` (Espresso Obsidian) | 전체 배경 |
| **Surface** | `#FFFFFF` (Gallery Sheet) | `#252226` (Ink Plum) | 패널·도판·책상 모달 |
| **Primary Ink** | `#1F1D1A` (Printed Carbon) | `#EFECE6` (Warm Vellum) | 제목·본문 |
| **Muted Ink** | `#6E6A63` (Limestone Gray) | `#9D978E` (Aged Brass Gray) | 메타·연대·도판 번호 |
| **Hairline Rule** | `#DEDBD4` | `#3A353B` | `1px` 구분선 (그림자 없음) |
| **Primary Accent** | **`#1E4D3B` (Library Emerald)** | **`#2E6F56` (Emerald Lit)** | 핵심 CTA·활성 탭·책갈피 |
| **Secondary Accent** | **`#B88A44` (Brushed Brass)** | **`#D1A963` (Foil Gold)** | 도판 번호·활성 테두리·하이라이트 |

- **도형 규칙**: 그림자(drop-shadow) 제거 · `border-radius: 0~2px`(각진 도판집 느낌) · 1px 헤어라인 프레임
- **서체**:
  - 디스플레이/제목: `Newsreader` (EN) + `Hahmlet` (KO)
  - 본문/UI: `Inter` (EN) + `Pretendard` (KO)
  - 도판 번호/좌표/연대: `IBM Plex Mono` (예: `PL.04 · 1749 · OXFORD`)

---

## 4. 단계별 개발 로드맵

### Phase 0 — 독립 저장소 정리 (완료)
- `docs/maru/` 제거로 타 프로젝트와 완전 분리
- 본 스펙 문서(`docs/GRAPHICS_AND_UI_SPEC.md`) 반영

### Phase 1 — 비주얼 버티컬 슬라이스 (가장 중요한 1개 공간!)
- 목표: **"와, 이게 웹 브라우저 그래픽이야?"** 수준을 **딱 1개 공간**에서 먼저 증명.
- 후보 공간:
  1. **래드클리프 카메라 (옥스퍼드)** — 원형 돔 + 천창 빛기둥 + 2층 발코니 + 실측 도면 보유
  2. **조지 피바디 도서관 (볼티모어)** — 5층 주철 아트리움 + 흑백 대리석 바닥 반사("책의 대성당")
  3. **아테네 고대 아고라** — 야외 태양광·열주·그림자 대비 극대화
- 산출물: Three.js WebGL2/WebGPU 1공간 + Poly Haven PBR + 베이크드 라이트맵 + Godrays + 신규 에디토리얼 UI 오버레이(데스크톱/모바일 검증).

### Phase 2 — 걷기·책 펼치기·사색 루프
- 1인칭/3인칭 이동 + 좌석 앉기 + **3D 양장본 펼치기**(Project Gutenberg / Standard Ebooks 퍼블릭 도메인 원문) + 집중 타이머 + 공간 앰비언트 오디오(Web Audio).

### Phase 3 — 다중 시대 포털 & 여백 노트
- 2~3번째 대표 공간 추가(고대 ↔ 바로크 ↔ 현대 아틀라스 전환).
- 채팅 없는 익명 **한 줄 여백 노트** (공감·도배 방지·모더레이션 포함).
