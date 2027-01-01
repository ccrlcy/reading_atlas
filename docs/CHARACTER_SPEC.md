# Reading Atlas — 3D 캐릭터 모델링 · 리깅 · 애니메이션 명세 (Phase 2)

> 작성일: 2026-12-31  
> 기준 원화: [`concepts/character-male-turnaround.jpg`](concepts/character-male-turnaround.jpg) · [`concepts/character-female-turnaround.jpg`](concepts/character-female-turnaround.jpg)  
> 연동 기획: [`LIBRARY_WORLD_GAME_DESIGN.md`](LIBRARY_WORLD_GAME_DESIGN.md)

---

## 1. 체형 & 비율 규격 (기준 1.68 m / 4.5등신)

- **전체 높이**: 남 `1.70 m` / 여 `1.64 m` (도서관 의자 좌석 높이 `0.45 m`, 열람 책상 상판 `0.75 m` 기준 정합!)
- **머리 비율**: `4.5등신` (머리 높이 ≈ `0.36~0.38 m` — 성인 친화적 · 과도한 치비 배제)
- **어깨/체형**: 부드러운 곡선, 과장된 근육·과장된 허리선 배제, 양손은 5손가락 분리(책 넘기기·머그컵·펜 소품 정합)
- **얼굴/눈**: 자연스러운 소형 아몬드 눈(만화형 대형 눈 금지), 표정 모프타깃(Blendshapes) 최소 6종
  - `blink_L`, `blink_R` · `smile_soft` · `read_focus` · `brow_gentle_up` · `mouth_neutral_open`

---

## 2. 재질 & 텍스처 예산 (모바일 60fps 기준)

| 부위 | 대표 색상 (확정) | 텍스처/재질 (PBR Roughness/Normal) |
| --- | --- | --- |
| 외투 (울 코트 / 카디건) | 라이트 오트밀 베이지 `#D9D0C3` | 매트 울 직조 (`roughness 0.88`, `metalness 0.0`) |
| 이너 (케이블 니트) | 웜 아이보리 `#EFECE4` | 케이블 니트 노멀맵 (`roughness 0.92`) |
| 머플러 | 뮤트 세이지 그린 `#8FA193` | 성긴 니트 울 (`roughness 0.95`) |
| 하의 | 라이트 카키-토프 `#B4A99A` / 크림 베이지 `#DFD8C8` | 코튼 트윌 (`roughness 0.86`) |
| 가죽 사첼 / 로퍼 | 허니-탄 코냑 `#A36B3B` | 세미-매트 가죽 (`roughness 0.55`) |
| 안경테 | 브러시드 브래스 `#B88A44` | 금속 (`roughness 0.30`, `metalness 0.92`) |
| 피부 | 웜 포슬린 `#F2D5C2` | 매트 소프트 (`roughness 0.72`, `sheen` 은은하게) |
| 헤어 | 라이트/체스트넛 브라운 `#7A5A43` | 이방성 느낌 카드/스컬프트 메쉬 (`roughness 0.58`) |

- **폴리곤 예산**: 캐릭터당 **12,000 ~ 18,000 tris** (LOD1: `5,000 tris`)
- **포맷**: **GLB** (Draco 압축 + 1024² WebP 텍스처, 캐릭터당 목표 **≤ 1.5 MB**)
- **드로우콜**: 파츠별 머티리얼 병합 **≤ 6 draw calls** (피부/헤어/의상아틀라스/가죽/금속안경/책소품)

---

## 3. 스켈레톤(리깅) 표준 — `Mixamo` 호환 휴머노이드

- 루트본 `Root` → `Hips` → `Spine` → `Chest` → `Neck` → `Head`
- 양팔: `Shoulder` → `UpperArm` → `LowerArm` → `Hand` (+ `Thumb`, `Index`, `Middle` 리드 본)
- 양다리: `UpperLeg` → `LowerLeg` → `Foot` → `ToeBase`
- **소품 소켓(Attachment Sockets)**:
  - `socket_book_R` / `socket_book_L` (책 들기 · 펼치기)
  - `socket_satchel` (어깨-허리 대각 크로스)
  - `socket_glasses` (눈앞 브리지)
  - `socket_mug_R` (차 마시기, Phase 2.5)
- **의상 보조 본(Optional Spring Bone)**: `Scarf_End_L/R`, `Coat_Hem_L/R/Back` (걷거나 회전할 때 부드러운 흔들림)

---

## 4. 상태 기반 애니메이션 (State Machine)

| 우선순위 | 상태 (`State`) | 클립 길이 | 루프 | 연결 트리거 / 공간 상호작용 |
| --- | --- | --- | --- | --- |
| **P0** | `Idle_Stand` | 6.0s | O | 기본 호흡 · 미세 체중 이동 · 자동 눈 깜빡임 |
| **P0** | `Walk` | 1.1s | O | 도서관 내부 느린 걸음(`1.15 m/s`) |
| **P0** | `Turn_L / Turn_R` | 0.6s | X | 제자리 부드러운 방향 전환 |
| **P0** | `Sit_Enter / Exit` | 1.2s | X | 의자·벤치 소켓 스냅(`seat_y = 0.45 m`) |
| **P0** | `Idle_Sit` | 5.0s | O | 편안히 앉아 호흡 · 시선 이동 |
| **P0** | `Read_Open` | 8.0s | O | 책상 위/손 안 양장본 응시 + 고개 미세 움직임 |
| **P0** | `Read_PageTurn` | 1.4s | X | 독서 뷰어 페이지 넘김과 **실시간 동기화** |
| **P1** | `Wave` / `Bow` / `Nod` | 1.8s | X | 비언어적 교류 버튼 / 근접 방문자 인사 |
| **P1** | `LookUp_Atrium` | 3.5s | X | 피바디 천창 감상 시선 |
| **P1** | `Hold_Book_Walk` | 1.1s | O | 서가에서 책 꺼낸 뒤 책상으로 이동 |
| **P2** | `Write_Journal` | 6.0s | O | 여백 노트/기록장 작성 모션 |

---

## 5. 상호작용 오브젝트 공통 규격 (`Anchor Socket`)

모든 도서관(피바디·래드클리프·아고라 등)에서 같은 캐릭터 코드가 그대로 작동하도록 오브젝트 앵커를 규격화합니다.

```ts
export interface InteractableAnchor {
  id: string;
  kind: 'seat' | 'bookshelf' | 'reading_spot' | 'window_view' | 'portal';
  position: [number, number, number]; // world meters
  yaw: number;                        // facing angle in radians
  seatHeight?: number;                // default 0.45m
  deskHeight?: number;                // default 0.75m
}
```

---

## 6. 다음 실행 경로 (제작 방식)
1. **경로 A (무료/빠름 · 프로토타입)**: Ready Player Me / VRoid / CC0 휴머노이드 베이스 + 오트밀/세이지 텍스처 리컬러 + Mixamo P0 모션 → `assets/models/reader_{male,female}.glb`
2. **경로 B (고퀄리티 · 원화 일치)**: [`concepts/`](concepts/) 3면 시트를 기반으로 Blender(또는 Meshy/Tripo 무료→수동 리토포)에서 1:1 제작 → 리깅 → P0 클립 베이크

---

## 7. v4 구현 노트 (2027-01-01 · PR #14 `feature/character-v4-rigged`)

- **실제 투입 GLB**: `public/models/reader_male.glb`(1.70 m · 51,974 tris · 66 joints = Mixamo `mixamorig:*` 65 + `neutral_bone` · 2.88 MB) · `public/models/reader_female.glb`(1.62 m · 51,996 tris · 65 `mixamorig:*` joints · 3.60 MB). 둘 다 3×1536² WebP PBR, `JOINTS_0`/`WEIGHTS_0`/`TEXCOORD_0` 보존.
- **제작 파이프라인**: Tripo HD H3.5 → 리토폴로지(80,000 tris) → Mixamo 인간형 자동 리깅 → glTF-Transform(`resize 1536` → `webp q82` → `simplify 0.65`). 위 §2 폴리곤 예산(12~18k)보다 높은 ~52k tris를 유지해 얼굴·스킨 품질을 우선했고, 대신 1536 WebP로 텍스처를 경량화했다.
- **아바타**: `localStorage['reading_atlas_avatar_v1']`(`male` | `female`)로 남·여를 전환하며, 오버레이 우하단 `M / F` 토글이 저장·전파한다. 피바디 아트리움·개인 방·공동 건물 모두 같은 `ReaderCharacter`를 사용한다.
- **다음 단계**: Mixamo 모션 클립을 GLB에 포함해 `ReaderCharacter.attachAnimationMixer()`로 `Idle_Stand / Walk / Idle_Sit / Read_Open`을 연결하면 절차적 근사를 대체한다.
