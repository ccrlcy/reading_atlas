# Reading Atlas — 세계 도서관 · 철학 광장 아카이브

고대부터 현대까지 세계 유명 도서관과 철학 광장·카페 **40곳**의 건축 레퍼런스 아카이브입니다. 장소마다 소개·건축 포인트, 3D 모델링 스펙(실루엣·프롭·분위기·동선·스케일), Wikimedia Commons에서 수집한 자유 라이선스 도판을 담았습니다. Reading Atlas의 Phase 0(건축 레퍼런스 수집) 원천 데이터입니다.

| 항목 | 내용 |
| --- | --- |
| 장소 | **40곳** — 고대 4 · 중세·바로크 11 · 근대·현대 20 · 철학 광장·카페 5 |
| 도판 | **105장** (JPEG) — 외관 41 · 내부 47 · 도면 17 |
| 도면(평면·단면·입면) 보유 | **17곳** |
| 외관 도판 보유 | **38곳** (외관 사진 없이 내부 도판만 있는 곳 2곳) |
| 3D 모델링 스펙 | 40곳 전체 — `game` 블록 (`sil`·`props`·`mood`·`flow`·`scale`) |
| 데이터 용량 | **9.8 MB** (9,796,607 bytes) — `libraries.json` 139,631 bytes + `assets/` 105장 9.7 MB |

> 원본: 미니앱 《세계 도서관 · 철학 광장》의 `site-data`(장소 40곳)와 `imgdata`(80파일 제한 때문에 HTML 안에 base64로 심어 둔 도판 25장)를 추출·정리했습니다. 미니앱 `index.html` 원본은 저장소에 넣지 않았습니다.

## 파일 구성

- `libraries.json` — 장소 40곳의 메타데이터 · 3D 모델링 스펙 · 도판 목록 (UTF-8, 2칸 들여쓰기)
- `assets/` — 도판 이미지 105장. 파일명 규칙 `{slot}-{장소 id}.jpg` (예: `exterior-celsus.jpg`, `interior2-peabody.jpg`, `drawing-escorial.jpg`)
- `README.md` — 이 문서

`libraries.json`의 이미지 경로(`file`, `thumb`)는 저장소 루트 기준 상대경로 `data/assets/<파일명>`입니다.

## `libraries.json` 구조

최상위 키: `schema` · `title` · `generated` · `source` · `pathBase` · `sitesOrder` · `counts` · `categories` · `categoryOrder` · `slotLabels` · `licenseNotice` · `sites`.

`sites[]` 40개는 **시대 순(고대 → 중세·바로크 → 근대·현대 → 철학 광장·카페) → 건립 연도(`ynum`) → 이름** 순으로 정렬되어 있습니다.

### 장소 항목 (`sites[]`)

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `id` | string | 슬러그 식별자 (예: `celsus`, `peabody`) |
| `cat` · `catLabel` | string | 시대·분류 키와 한글 라벨 |
| `name` · `en` | string | 한글 이름 · 영문 이름 |
| `city` · `country` | string | 위치 |
| `year` | string | 연도 표기 (원문 그대로) |
| `ynum` | number | 정렬용 대표 연도 (기원전은 음수) |
| `arch` | string | 건축가 · 건립자 |
| `people` | string | 관련 인물 (없으면 `""`) |
| `intro` | string | 소개 문장 |
| `points` | string[] | 건축·공간 핵심 포인트 4~5개 |
| `game` | object | 3D 모델링 스펙 — `sil`(실루엣·재질), `props`(프롭 배열), `mood`(조명·분위기), `flow`(동선), `scale`(규모) |
| `note` | string | 도면·외관 도판 확보 사정 메모 (없으면 `""`) |
| `official` | object \| null | 공식 페이지 `{ "label", "url" }` |
| `plateCount` | number | 도판 수 |
| `hasDrawing` | boolean | 도면(`slot == "drawing"`) 보유 — 미니앱의 '단면·입면·도면 보유' 필터와 같은 기준 |
| `hasExterior` · `hasInterior` | boolean | 외관(`exterior*`) · 내부(`interior*`) 도판 보유 |
| `thumb` | string | 카드 대표 도판 경로 |
| `views` | object[] | 도판 목록 (아래) |

### 도판 항목 (`views[]`)

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `slot` | string | `exterior` · `exterior2` · `interior` · `interior2` · `interior3` · `drawing` |
| `label` | string | 도판 설명 (예: `전경 · 외관`, `도면 · 평면`) |
| `file` | string | 저장소 루트 기준 경로 `data/assets/<파일명>` |
| `w` · `h` | number | 이미지 픽셀 크기 (실제 파일 크기와 일치) |
| `author` | string | 원저작자 표기 (원문 그대로) |
| `lic` | string | 라이선스 표기 (예: `CC BY-SA 4.0`, `Public domain`, `CC0`) |
| `page` | string | 원본 Wikimedia Commons 문서 URL |
| `thumb` | boolean | 대표 도판 여부 (장소당 1장) |

## 40곳 목록

| # | 시대 | 이름 | 영문 | 위치 | 연도 | 도판 | 도면 |
| ---: | --- | --- | --- | --- | --- | ---: | :---: |
| 1 | 고대 | 페르가몬 도서관 | Library of Pergamum | 페르가몬 (베르가마), 튀르키예 | 기원전 3–2세기 | 3 | ✓ |
| 2 | 고대 | 빌라 데이 파피리 | Villa of the Papyri | 헤르쿨라네움, 이탈리아 | 기원전 1세기 – 서기 79년 | 2 | ✓ |
| 3 | 고대 | 켈수스 도서관 | Library of Celsus | 에페소스, 튀르키예 | 114–135년 | 2 | ✓ |
| 4 | 고대 | 하드리아누스 도서관 | Library of Hadrian | 아테네, 그리스 | 132년 | 3 | ✓ |
| 5 | 중세·바로크 | 장크트 갈렌 수도원 도서관 | Abbey Library of Saint Gall | 장크트 갈렌, 스위스 | 도면 820년경 · 도서관 홀 1758–1767년 | 3 | ✓ |
| 6 | 중세·바로크 | 알 카라위인 도서관 | Al-Qarawiyyin Library (Khizanat al-Qarawiyyin) | 페즈, 모로코 | 1359년 창건 · 2016년 복원 개관 | 3 | — |
| 7 | 중세·바로크 | 라우렌치아나 도서관 | Biblioteca Medicea Laurenziana | 피렌체, 이탈리아 | 1524–1571년 | 3 | ✓ |
| 8 | 중세·바로크 | 마르치아나 도서관 | Biblioteca Marciana (Libreria Sansoviniana) | 베니스, 이탈리아 | 1537–1588년 | 3 | ✓ |
| 9 | 중세·바로크 | 엘 에스코리알 왕립 도서관 | Real Biblioteca del Monasterio de San Lorenzo de El Escorial | 산 로렌초 데 엘 에스코리알, 스페인 | 수도원 1563–1584년 · 서고 프레스코 1586–1595년 | 3 | ✓† |
| 10 | 중세·바로크 | 바티칸 사도 도서관 · 살로네 시스티노 | Vatican Apostolic Library — Salone Sistino | 바티칸 | 도서관 창설 1475년 · 살로네 시스티노 1587–1589년 | 3 | ✓† |
| 11 | 중세·바로크 | 스트라호프 수도원 도서관 | Strahov Monastery Library | 프라하, 체코 | 1671–1679년 · 1779–1785년 | 3 | — |
| 12 | 중세·바로크 | 트리니티 칼리지 롱 룸 | Long Room, Old Library, Trinity College Dublin | 더블린, 아일랜드 | 1712–1732년 (1853년 갤러리 증축) | 2 | — |
| 13 | 중세·바로크 | 오스트리아 국립도서관 프룬크잘 | Prunksaal (State Hall, Austrian National Library) | 빈, 오스트리아 | 1723–1726년 | 3 | — |
| 14 | 중세·바로크 | 래드클리프 카메라 | Radcliffe Camera (Bodleian Libraries) | 옥스퍼드, 영국 | 1737–1749년 | 3 | ✓ |
| 15 | 중세·바로크 | 아드몬트 수도원 도서관 | Admont Abbey Library (Stiftsbibliothek Admont) | 아드몬트, 오스트리아 | 1074년 수도원 창건 · 도서관 홀 1776년 완공 | 3 | — |
| 16 | 근대·현대 | 생트 주느비에브 도서관 | Bibliothèque Sainte-Geneviève | 파리, 프랑스 | 1843–1851년 | 3 | ✓ |
| 17 | 근대·현대 | 조지 피바디 도서관 | George Peabody Library | 볼티모어, 미국 | 1878년 | 3 | — |
| 18 | 근대·현대 | 리우 왕립 포르투갈 열람실 | Real Gabinete Português de Leitura | 리우데자네이루, 브라질 | 1880–1887년 | 3 | — |
| 19 | 근대·현대 | 보스턴 공립도서관 맥킴 빌딩 | Boston Public Library, McKim Building | 보스턴, 미국 | 1888–1895년 | 3 | ✓ |
| 20 | 근대·현대 | 미국 의회도서관 제퍼슨 빌딩 | Library of Congress, Thomas Jefferson Building | 워싱턴 D.C., 미국 | 1890–1897년 | 3 | ✓ |
| 21 | 근대·현대 | 뉴욕 공립도서관 | New York Public Library (Stephen A. Schwarzman Building) | 뉴욕, 미국 | 1895–1911년 | 2 | — |
| 22 | 근대·현대 | BnF 프랑수아 미테랑 도서관 | Bibliothèque nationale de France – Site François-Mitterrand | 파리, 프랑스 | 1995년 | 3 | ✓ |
| 23 | 근대·현대 | 델프트 공대 도서관 | TU Delft Library | 델프트, 네덜란드 | 1997년 (1998년 1월 개관) | 3 | ✓ |
| 24 | 근대·현대 | 영국 국립도서관 | British Library (St Pancras) | 런던, 영국 | 1998년 | 3 | ✓ |
| 25 | 근대·현대 | 블랙 다이아몬드 (덴마크 왕립도서관) | The Black Diamond — Royal Danish Library | 코펜하겐, 덴마크 | 1999년 | 3 | — |
| 26 | 근대·현대 | 신 알렉산드리아 도서관 | Bibliotheca Alexandrina | 알렉산드리아, 이집트 | 2002년 | 3 | — |
| 27 | 근대·현대 | 시애틀 중앙도서관 | Seattle Central Library | 시애틀, 미국 | 2004년 | 2 | — |
| 28 | 근대·현대 | 베를린 필롤로기셰 도서관 (베를린 브레인) | Philological Library, Freie Universität Berlin (Berlin Brain) | 베를린, 독일 | 2005년 | 3 | — |
| 29 | 근대·현대 | 바스콘셀로스 도서관 | Biblioteca Vasconcelos | 멕시코시티, 멕시코 | 2006년 | 3 | — |
| 30 | 근대·현대 | 슈투트가르트 시립도서관 | Stadtbibliothek am Mailänder Platz | 슈투트가르트, 독일 | 2011년 | 2 | — |
| 31 | 근대·현대 | 서울도서관 | Seoul Metropolitan Library | 서울, 대한민국 | 1926년 건립 · 2012년 개관 | 2 | — |
| 32 | 근대·현대 | 국립세종도서관 | National Library of Korea, Sejong | 세종, 대한민국 | 2013년 | 3 | — |
| 33 | 근대·현대 | 카타르 국립도서관 | Qatar National Library | 도하, 카타르 | 2017년 개관 · 2018년 정식 개관 | 3 | — |
| 34 | 근대·현대 | 톈진 빈하이 도서관 | Tianjin Binhai Library | 톈진, 중국 | 2017년 | 2 | — |
| 35 | 근대·현대 | 헬싱키 오디 | Helsinki Central Library Oodi | 헬싱키, 핀란드 | 2018년 | 2 | — |
| 36 | 철학 광장·카페 | 아테네 고대 아고라 | Ancient Agora of Athens | 아테네, 그리스 | 기원전 6세기– | 2 | ✓ |
| 37 | 철학 광장·카페 | 카페 프로코프 | Café Procope | 파리, 프랑스 | 1686년 | 2 | — |
| 38 | 철학 광장·카페 | 빈 카페 첸트랄 | Café Central (Wien) | 빈, 오스트리아 | 1876년 | 2 | — |
| 39 | 철학 광장·카페 | 레 두 마고 | Les Deux Magots | 파리, 프랑스 | 1885년 (카페) | 2 | — |
| 40 | 철학 광장·카페 | 카페 드 플로르 | Café de Flore | 파리, 프랑스 | 1887년 | 1 | — |

✓† = 자유 라이선스 도면이 없어 **대체 도면**을 수록한 곳: 엘 에스코리알 왕립 도서관, 바티칸 사도 도서관 · 살로네 시스티노. 아래 '도면·도판 특이사항' 참고.

## 도면·도판 특이사항

원본 데이터의 `note` 필드에 기록된 내용을 그대로 정리했습니다. 별도 메모가 없는 15곳은 외관·도면이 모두 확보되어 `note`가 비어 있습니다.

### 외관 사진 없음 — 2곳 (내부 도판만 수록)

- **카타르 국립도서관** (내부 3장) — 자유 라이선스 외관 사진을 확보하지 못해 내부 3컷만 수록했습니다. 외관은 흰색 '접힌 종이' 지붕의 대형 매스(추정).
- **톈진 빈하이 도서관** (내부 2장) — 자유 라이선스 외관 사진을 확보하지 못해 내부 2컷만 수록했습니다. 외관은 은빛 곡면 패널의 구형 매스(추정).

### 대체 도면 수록 — 2곳

- **엘 에스코리알 왕립 도서관** — 도서관 전용 평면도는 자유 라이선스로 없어, 1667년 블라우 지도첩의 수도원 전체 평면도로 대체했습니다.
- **바티칸 사도 도서관 · 살로네 시스티노** — 살로네 시스티노 자체의 자유 라이선스 평면도가 없어, 15세기 식스투스 4세 바티칸 도서관 방들의 평면도로 대체했습니다.

### 도면 미보유 — 23곳

이 중 21곳은 자유 라이선스 도면이 없거나(근대 이전 도서관), 건축가 도면이 저작권으로 공개되지 않거나(현대 도서관), 실내 도면이 공개되지 않아(철학 카페) 전경·내부 사진으로 대체했습니다. 나머지 2곳(외관 사진이 없는 곳)은 위 항목에 적었습니다. 사이트별 사유는 `libraries.json`의 `note`에 그대로 들어 있습니다.

| 사유 (원본 `note`) | 장소 |
| --- | --- |
| 현대 건축가의 도면은 저작권으로 공개되지 않아 전경·내부 사진으로 대체했습니다. | 블랙 다이아몬드 (덴마크 왕립도서관), 신 알렉산드리아 도서관, 시애틀 중앙도서관, 베를린 필롤로기셰 도서관 (베를린 브레인), 바스콘셀로스 도서관, 슈투트가르트 시립도서관, 헬싱키 오디 |
| 자유 라이선스 도면이 공개되어 있지 않아 전경·내부 사진으로 대체했습니다. | 알 카라위인 도서관, 조지 피바디 도서관, 리우 왕립 포르투갈 열람실, 서울도서관, 국립세종도서관 |
| 자유 라이선스 도면·단면이 공개되어 있지 않아 전경·내부 사진으로 대체했습니다. | 스트라호프 수도원 도서관, 트리니티 칼리지 롱 룸, 오스트리아 국립도서관 프룬크잘, 아드몬트 수도원 도서관 |
| 카페 도면은 공개되지 않아 전경·내부 사진으로 대체했습니다. | 카페 프로코프, 빈 카페 첸트랄, 레 두 마고 |
| 의회도서관처럼 자유 라이선스 도면·단면이 공개되어 있지 않아 전경·내부 사진으로 대체했습니다. | 뉴욕 공립도서관 |
| 카페 실내 도면은 공개되지 않아 전경 사진만 수록했습니다. | 카페 드 플로르 |

### 내부 도판 없음 — 4곳

외관(과 도면)만 수록된 곳: 빌라 데이 파피리, 켈수스 도서관, 아테네 고대 아고라, 카페 드 플로르.

### 원본 슬롯과 라벨이 다른 도판 — 1장

원본 데이터에서 `slot`과 `label`이 어긋난 도판입니다. 값을 고치지 않고 원본 그대로 보존했습니다(`hasExterior`·`hasInterior` 플래그도 원본 `slot` 기준).

| 장소 | 파일 | `slot` | `label` | 비고 |
| --- | --- | --- | --- | --- |
| 오스트리아 국립도서관 프룬크잘 | `exterior-prunksaal.jpg` | `exterior` | 내부 · 돔 천장화 | 그림은 실제로 내부 돔 천장화이고, 원본 라벨도 `내부 · 돔 천장화`다. 외관 사진은 `exterior2-prunksaal.jpg`(전경 · 요제프스플라츠)에 따로 있다. |

## 라이선스 및 출처

도판 105장은 모두 **Wikimedia Commons**에서 수집했습니다. 도판마다 원저작자(`author`) · 라이선스(`lic`) · 원본 문서 URL(`page`)을 원본 표기 그대로 `libraries.json`의 `views[]`에 보존했고, 장소의 공식 페이지는 `official`에 있습니다. 라이선스별 집계는 다음과 같습니다.

| 라이선스 (`lic`) | 도판 수 | 조건 |
| --- | ---: | --- |
| CC BY-SA 4.0 | 51 | 저작자 표시 · 동일조건변경허락(SA) |
| Public domain | 17 | 퍼블릭 도메인 |
| CC BY-SA 3.0 | 11 | 저작자 표시 · 동일조건변경허락(SA) |
| CC BY 2.0 | 8 | 저작자 표시 |
| CC BY-SA 2.0 | 7 | 저작자 표시 · 동일조건변경허락(SA) |
| CC0 | 7 | 퍼블릭 도메인 기증 (조건 없음) |
| CC BY 4.0 | 4 | 저작자 표시 |
| **합계** | **105** | |

- **CC BY / CC BY-SA** 도판은 재사용할 때 저작자 · 라이선스 · 원본 링크를 밝히고 변경한 경우 변경 사실을 적어야 합니다. CC BY-SA는 2차 저작물에도 같은 라이선스를 적용해야 합니다.
- **Public domain · CC0** 도판은 조건 없이 쓸 수 있지만, 출처를 함께 기록해 두는 편이 좋습니다.
- 이 아카이브는 Reading Atlas 프로젝트의 내부 레퍼런스(Phase 0 조사 자료)이며, 각 도판의 권리는 원저작자에게 있습니다.

## 부록 — 도판별 출처 (105장)

| 장소 | 도판 | 파일 | 저작자 | 라이선스 | 원본 |
| --- | --- | --- | --- | --- | --- |
| 페르가몬 도서관 | 전경 · 아크로폴리스 | `exterior-pergamum.jpg` | ykeiko | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:The_Acropolis_of_Pergamum_(Pergamon)_-_panoramio.jpg) |
| 페르가몬 도서관 | 내부 · 도서관 홀 유적 | `interior-pergamum.jpg` | Mark Landon | CC BY 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Pergamon_Sanctuary_of_Athena_NE_room_behind_N_stoa.jpg) |
| 페르가몬 도서관 | 도면 · 평면과 단면 | `drawing-pergamum.jpg` | Richard Bohn | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Plan_and_section_of_the_stoa_and_library_in_the_Sanctuary_of_Athena_at_Pergamon_(AvP_II_pl_XXXIII).png) |
| 빌라 데이 파피리 | 복원 모형 | `exterior-papyri.jpg` | Anonymous | Public domain | [원본](https://commons.wikimedia.org/wiki/File:0079_Villa_de_los_Papiros_01.jpg) |
| 빌라 데이 파피리 | 도면 · 18세기 평면 | `drawing-papyri.jpg` | Weber | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Maison_des_Papyrus.jpg) |
| 켈수스 도서관 | 전경 · 외관 | `exterior-celsus.jpg` | Controdolled | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Celsus_K%C3%BCt%C3%BCphanesi_2026-08-15_18.21.36_1792149527.jpg) |
| 켈수스 도서관 | 도면 · 평면 | `drawing-celsus.jpg` | Unknown author | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Grundriss_der_bibliothek_von_ephesos.jpg) |
| 하드리아누스 도서관 | 전경 · 외관 | `exterior-hadrian.jpg` | George E. Koronaios | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Athens,_on_September_18,_2022.jpg) |
| 하드리아누스 도서관 | 내부 · 콜로네이드 유적 | `interior-hadrian.jpg` | Palickap | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Athens,_Library_of_Hadrian.jpg) |
| 하드리아누스 도서관 | 도면 · 평면 | `drawing-hadrian.jpg` | Unknown author | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Plan_of_the_Stoa_of_Hadrian,_at_Athens.jpg) |
| 장크트 갈렌 수도원 도서관 | 전경 · 수도원 항공뷰 | `exterior-stgall.jpg` | Hansueli Krapf | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Aerial_View_of_the_Monastry_of_Sankt_Gallen_14.02.2008_14-48-17.JPG) |
| 장크트 갈렌 수도원 도서관 | 내부 · 바로크 도서관 홀 | `interior-stgall.jpg` | Roy Egloff | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:CH.SG.St-Gallen_2023-11-15_Abbey-Library-of-Saint-Gall_3728_4x3-R_11K.jpg) |
| 장크트 갈렌 수도원 도서관 | 도면 · 수도원 이상 평면도 | `drawing-stgall.jpg` | Brian0918 (English Wikipedia) | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Ground_plan_for_Abbey_of_St_Gall.png) |
| 알 카라위인 도서관 | 전경 · 셰파린 광장의 도서관 문 | `exterior-qarawiyyin.jpg` | Robert Prazeres | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Qarawiyyin_library_gate_on_Place_Seffarine_02.jpg) |
| 알 카라위인 도서관 | 내부 · 열람실 | `interior-qarawiyyin.jpg` | Maureen from Buffalo, USA | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Qarawiyine_library_reading_room_(589089843).jpg) |
| 알 카라위인 도서관 | 내부 · 샹들리에와 열람홀 | `interior2-qarawiyyin.jpg` | إيان | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:%D8%AC%D8%A7%D9%85%D8%B9%D8%A9_%D8%A7%D9%84%D9%82%D8%B1%D9%88%D9%8A%D9%8A%D9%86.jpeg) |
| 라우렌치아나 도서관 | 전경 · 산 로렌초 성당 복합체 | `exterior-laurentian.jpg` | Richardfabi (Wikimedia Commons) | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Medicibib.jpg) |
| 라우렌치아나 도서관 | 내부 · 미켈란젤로 열람실 | `interior-laurentian.jpg` | sailko | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioteca_laurenziana,_sala_lettura_04_cropped.jpg) |
| 라우렌치아나 도서관 | 도면 · 베스티볼과 계단 | `drawing-laurentian.jpg` | Michelangelo | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Laurentian_library_plan.jpg) |
| 마르치아나 도서관 | 전경 · 산 마르코 광장 입면 | `exterior-marciana.jpg` | Wolfgang Moroder | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Libreria_Marciana_Venezia_sera.jpg) |
| 마르치아나 도서관 | 내부 · 산소비니아 열람실 | `interior-marciana.jpg` | Didier Descouens | Public domain | [원본](https://commons.wikimedia.org/wiki/File:(Venice)_Biblioteca_Nazionale_Marciana_-_Interior.jpg) |
| 마르치아나 도서관 | 도면 · 평면 | `drawing-marciana.jpg` | Venicescapes | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioteca_Marciana-construction_plan.jpg) |
| 엘 에스코리알 왕립 도서관 | 전경 · 수도원 서쪽 입면 | `exterior-escorial.jpg` | FrDr | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:El_Escorial_116.jpg) |
| 엘 에스코리알 왕립 도서관 | 내부 · 프레스코 배럴 볼트 대홀 | `interior-escorial.jpg` | Diego Delso | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Real_Monasterio_de_San_Lorenzo_de_El_Escorial,_Madrid,_Espa%C3%B1a,_2025-12-30,_DD_16-18_HDR.jpg) |
| 엘 에스코리알 왕립 도서관 | 도면 · 수도원 전체 평면도 (블라우, 1667) | `drawing-escorial.jpg` | Joan Blaeu | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Planta_Primera_Y_General_De_Todo_El_Edificio_De_S_Loren%C3%A7o_El_Real_-_Atlas_Maior,_vol_10,_map_3_-_Joan_Blaeu,_1667_-_BL_114.h(star).10.(3).jpg) |
| 바티칸 사도 도서관 · 살로네 시스티노 | 전경 · 벨베데레 궁정과 도서관 동 | `exterior-vatican.jpg` | Jean-Pol GRANDMONT | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:0_Cour_du_Belv%C3%A9d%C3%A8re_-_Palais_du_Vatican.JPG) |
| 바티칸 사도 도서관 · 살로네 시스티노 | 내부 · 살로네 시스티노 두 랑 홀 | `interior-vatican.jpg` | Michal Osmenda from Brussels, Belgium | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:The_Sistine_Hall_of_the_Vatican_Library_(2994335291).jpg) |
| 바티칸 사도 도서관 · 살로네 시스티노 | 도면 · 식스투스 4세 도서관 평면 (15세기) | `drawing-vatican.jpg` | E. Wilson (Cambridge) | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Ground-plan_of_the_rooms_in_the_Vatican_Palace_fitted_up_for_library-purposes_by_Sixtus_IV.jpg) |
| 스트라호프 수도원 도서관 | 전경 · 페트르진 언덕에서 | `exterior-strahov.jpg` | Dobroš | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Strahovsk%C3%BD_kl%C3%A1%C5%A1ter_-_pohled_z_Pet%C5%99%C3%ADnsk%C3%A9_rozhledny.jpg) |
| 스트라호프 수도원 도서관 | 전경 · 수도원 성당 | `exterior2-strahov.jpg` | Nan Palmero from San Antonio, TX, USA | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Strahov_Monastery_5-2017.jpg) |
| 스트라호프 수도원 도서관 | 내부 · 철학의 홀 | `interior-strahov.jpg` | Nan Palmero from San Antonio, TX, USA | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Strahov_Monastery_Library_(34800862940).jpg) |
| 트리니티 칼리지 롱 룸 | 전경 · 구 도서관 건물 | `exterior-longroom.jpg` | Patrick Theiner | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Trinity_college_library.jpg) |
| 트리니티 칼리지 롱 룸 | 내부 · 롱 룸 | `interior-longroom.jpg` | Diliff | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Long_Room_Interior,_Trinity_College_Dublin,_Ireland_-_Diliff.jpg) |
| 오스트리아 국립도서관 프룬크잘 | 내부 · 돔 천장화 | `exterior-prunksaal.jpg` | Simon Legner (User:simon04) | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Nationalbibliothek_(DSC02673).jpg) |
| 오스트리아 국립도서관 프룬크잘 | 전경 · 요제프스플라츠 | `exterior2-prunksaal.jpg` | Montanabw | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Austrian_National_Library_2018.jpg) |
| 오스트리아 국립도서관 프룬크잘 | 내부 · 프룬크잘 대성당 홀 | `interior-prunksaal.jpg` | Bahnfrend | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:State_Hall_of_the_Austrian_National_Library,_2019_(14).jpg) |
| 래드클리프 카메라 | 전경 · 래드클리프 광장과 원형 입면 | `exterior-radcliffe.jpg` | Txllxt TxllxT | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Oxford_-_Radcliffe_Square_-_View_SW_on_the_Radcliffe_Camera_1737-48_by_James_Gibbs_-_In_the_back_University_Church_of_St_Mary_the_Virgin_%26_Brasenose_College.jpg) |
| 래드클리프 카메라 | 내부 · 어퍼 카메라 열람실 갤러리 | `interior-radcliffe.jpg` | Stickinho | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Radcliffe2ndlevel.jpg) |
| 래드클리프 카메라 | 도면 · 원형 열람실 좌석 배치도 (1814) | `drawing-radcliffe.jpg` | Wellcome Collection | CC BY 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Radcliffe_Camera,_Oxford;_design_plan_for_the_seating_arrang_Wellcome_V0014207.jpg) |
| 아드몬트 수도원 도서관 | 전경 · 엔스강변 수도원 항공뷰 | `exterior-admont.jpg` | C.Stadler/Bwag | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Admont_-_Benediktinerstift.JPG) |
| 아드몬트 수도원 도서관 | 내부 · 7개 돔의 대홀 | `interior-admont.jpg` | Henry Kellner | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Stift_Admont_3310_Planar_6.jpg) |
| 아드몬트 수도원 도서관 | 내부 · 흰 서가와 금빛 장식 | `interior2-admont.jpg` | Rollroboter | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Admont_Bibliothek.jpg) |
| 생트 주느비에브 도서관 | 전경 · 판테온 광장 입면 | `exterior-saintegenevieve.jpg` | iMahesh | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioth%C3%A8que_Sainte-Genevi%C3%A8ve_-_Facade_view_from_Place_du_Panth%C3%A9on_with_pedestrians.jpg) |
| 생트 주느비에브 도서관 | 내부 · 라브루스트 열람실 | `interior-saintegenevieve.jpg` | User:Piyanist | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioth%C3%A8que_Sainte-Genevi%C3%A8ve_by_Piyanist_-_Wikimania_2026_Tour_Event_(6).jpg) |
| 생트 주느비에브 도서관 | 도면 · 지상층 평면 | `drawing-saintegenevieve.jpg` | Wikimedia Commons 기여자 | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Bibliothek_Sainte-Genevi%C3%A8ve_ground_floor_plan.jpg) |
| 조지 피바디 도서관 | 전경 · 마운트 버넌 플레이스 입면 | `exterior-peabody.jpg` | Daderot | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Peabody_Institute,_Mount_Vernon_Place,_Baltimore,_MD.jpg) |
| 조지 피바디 도서관 | 내부 · 5단 주철 발코니 아트리움 | `interior-peabody.jpg` | Patrick Gillespie | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:George_Peabody_Library_-_23977620954.jpg) |
| 조지 피바디 도서관 | 내부 · 체커보드 대리석 홀 | `interior2-peabody.jpg` | Carol M. Highsmith | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:The_George_Peabody_Library_in_Baltimore.jpg) |
| 리우 왕립 포르투갈 열람실 | 전경 · 카몽이스 거리 정면 | `exterior-gabinete.jpg` | Odair bernardo | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Real_Gabinete_Portugu%C3%AAs_de_Leitura_Rio_de_Janeiro.jpg) |
| 리우 왕립 포르투갈 열람실 | 내부 · 3단 목조 갤러리 열람실 | `interior-gabinete.jpg` | PedroTorres2002 | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Interior_do_Real_Gabinete_Portugu%C3%AAs_de_Leitura.jpg) |
| 리우 왕립 포르투갈 열람실 | 내부 · 채광창과 천장 갤러리 | `interior2-gabinete.jpg` | Nicolly Alves de Barros | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Real_Gabinete_Portugu%C3%AAs_Interior.jpg) |
| 보스턴 공립도서관 맥킴 빌딩 | 전경 · 맥킴 빌딩 | `exterior-boston.jpg` | Bmzuckerman | CC BY 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Renaissance_Revival_-_Boston,_MA_-_Boston_Public_Library_(1).jpg) |
| 보스턴 공립도서관 맥킴 빌딩 | 내부 · 열람실 | `interior-boston.jpg` | liz west from Boxborough, MA | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:2012_BostonPublicLibrary_USA_6883458285.jpg) |
| 보스턴 공립도서관 맥킴 빌딩 | 도면 · 평면 | `drawing-boston.jpg` | Wikimedia Commons 기여자 | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Boston_Public_Library_Plan.jpg) |
| 미국 의회도서관 제퍼슨 빌딩 | 전경 · 제퍼슨 빌딩 | `exterior-loc.jpg` | Library of Congress Life | CC0 | [원본](https://commons.wikimedia.org/wiki/File:The_Jefferson_Building_at_sunset,_July_18,_2024.jpg) |
| 미국 의회도서관 제퍼슨 빌딩 | 내부 · 메인 리딩룸 | `interior-loc.jpg` | Carol M. Highsmith | Public domain | [원본](https://commons.wikimedia.org/wiki/File:LOC_Main_Reading_Room_Highsmith.jpg) |
| 미국 의회도서관 제퍼슨 빌딩 | 도면 · 지상층 평면 | `drawing-loc.jpg` | Beaver, Leon, architect | Public domain | [원본](https://commons.wikimedia.org/wiki/File:Library_of_Congress,_Washington,_D.C._Ground_floor_plan_LCCN2002709208.jpg) |
| 뉴욕 공립도서관 | 전경 · 5번가 정면 | `exterior-nypl.jpg` | bryansjs | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Facade_of_the_New_York_Public_Library_Main_Branch.jpg) |
| 뉴욕 공립도서관 | 내부 · 로즈 메인 리딩룸 | `interior-nypl.jpg` | Nan Palmero from San Antonio, TX, USA | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:New_York_Public_Library_Rose_Reading_Room_(40430028925).jpg) |
| BnF 프랑수아 미테랑 도서관 | 전경 · 네 개의 유리 탑 | `exterior-bnf.jpg` | Arthur Weidmann | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioth%C3%A8que_Mitterrand_Mai_2022.jpg) |
| BnF 프랑수아 미테랑 도서관 | 내부 · 에스플라나드 홀 | `interior-bnf.jpg` | Paulparis2010 | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:BNF_FM_Hall_Est.jpg) |
| BnF 프랑수아 미테랑 도서관 | 도면 · 상층·하층 평면 | `drawing-bnf.jpg` | Paris 16 | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Plan_de_la_Biblioth%C3%A8que_Fran%C3%A7ois-Mitterrand,_Haut-de-jardin_et_Rez-de-jardin.svg) |
| 델프트 공대 도서관 | 전경 · 잔디 지붕과 콘 | `exterior-delft.jpg` | Choinowski | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:TU_Delft_Universiteitsbibliotheek.jpg) |
| 델프트 공대 도서관 | 내부 · 콘 아래 열람실 | `interior-delft.jpg` | Mecanoo | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Library_Delft_4.jpg) |
| 델프트 공대 도서관 | 도면 · 지상층(벨에타주) 평면 | `drawing-delft.jpg` | Mecanoo | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Library_Delft_11.jpg) |
| 영국 국립도서관 | 전경 · 세인트 판크라스 | `exterior-british.jpg` | Mike Peel (mikepeel.net) | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:British_Library_and_St_Pancras,_London.jpg) |
| 영국 국립도서관 | 내부 · 엔트런스 홀 | `interior-british.jpg` | Txllxt TxllxT | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:London_-_Euston_Road_-_British_Library_1997_by_Colin_St_John_Wilson_-_View_South_into_the_Entrance_Hall_02.jpg) |
| 영국 국립도서관 | 도면 · 지상층 평면 | `drawing-british.jpg` | Rock drum | Public domain | [원본](https://commons.wikimedia.org/wiki/File:British_Library_-_Ground_floor.png) |
| 블랙 다이아몬드 (덴마크 왕립도서관) | 전경 · 항구 쪽 검은 큐브 | `exterior-blackdiamond.jpg` | kallerna | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:The_Black_Diamond_Copenhagen_4.jpg) |
| 블랙 다이아몬드 (덴마크 왕립도서관) | 내부 · 물가 열람실 | `interior-blackdiamond.jpg` | Alberto-g-rovi | CC BY 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioteca_Real_Danesa_07.jpg) |
| 블랙 다이아몬드 (덴마크 왕립도서관) | 내부 · 유리 아트리움과 계단 | `interior2-blackdiamond.jpg` | FrDr | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Den_Sorte_Diamant_2014_atrium_2.jpg) |
| 신 알렉산드리아 도서관 | 전경 · 기울어진 원반 지붕 | `exterior-alexandrina.jpg` | Amel Esmail | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Bibliotheca_Alexandria_and_the_sky.jpg) |
| 신 알렉산드리아 도서관 | 내부 · 계단식 열람실 | `interior-alexandrina.jpg` | Argenberg | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Inside_Bibliotheca_Alexandrina_(2007-05-027).jpg) |
| 신 알렉산드리아 도서관 | 내부 · 7단 테라스와 천창 | `interior2-alexandrina.jpg` | Pfctdayelise | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Bibliotheca_Alexandrina_interior_-_2008-07-17.JPG) |
| 시애틀 중앙도서관 | 전경 · 글래스 아트리움 | `exterior-seattle.jpg` | Ɱ | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Seattle_Central_Library_02.jpg) |
| 시애틀 중앙도서관 | 내부 · 북스파이럴 | `interior-seattle.jpg` | brewbooks from near Seattle, USA | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Bookshelves_-_Seattle_Central_Library_-_Flickr_-_brewbooks.jpg) |
| 베를린 필롤로기셰 도서관 (베를린 브레인) | 전경 · 유리 돔 외피 | `exterior-philological.jpg` | Rino Porrovecchio from Palermo, Italy | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Berlin_brain-5_(2364651017).jpg) |
| 베를린 필롤로기셰 도서관 (베를린 브레인) | 내부 · 곡면 열람 데크 | `interior-philological.jpg` | Gunnar Klack | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:2009-Philologische-Bibliothek-FU-Berlin-04.jpg) |
| 베를린 필롤로기셰 도서관 (베를린 브레인) | 내부 · 중앙 홀과 계단 | `interior2-philological.jpg` | Rino Porrovecchio from Palermo, Italy | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Berlin_brain-11_(2365545062).jpg) |
| 바스콘셀로스 도서관 | 전경 · 부에나비스타 입면 | `exterior-vasconcelos.jpg` | ProtoplasmaKid | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Fachada_de_la_Biblioteca_Vasconcelos_Buenavista_Ciudad_de_M%C3%A9xico.jpg) |
| 바스콘셀로스 도서관 | 내부 · 매달린 서가 탑 | `interior-vasconcelos.jpg` | Diego Delso | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioteca_Vasconcelos,_Ciudad_de_M%C3%A9xico,_M%C3%A9xico,_2015-07-20,_DD_16-18_HDR.JPG) |
| 바스콘셀로스 도서관 | 내부 · 유리 홀과 열람 데크 | `interior2-vasconcelos.jpg` | Diego Delso | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Biblioteca_Vasconcelos,_Ciudad_de_M%C3%A9xico,_M%C3%A9xico,_2015-07-20,_DD_04-06_HDR.JPG) |
| 슈투트가르트 시립도서관 | 전경 · 흰색 큐브 | `exterior-stuttgart.jpg` | Cmsfreiberufler | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Stadtbibliothek_Stuttgart_au%C3%9Fensicht.JPG) |
| 슈투트가르트 시립도서관 | 내부 · 아트리움 | `interior-stuttgart.jpg` | Pablodbds | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Innen_Stadtbibliothek_Stuttgart_02.jpg) |
| 서울도서관 | 전경 · 구 시청사 | `exterior-seoul.jpg` | Ahmed | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Seoul_Metropolitan_Library_20191221_02.jpg) |
| 서울도서관 | 내부 · 서가 홀 | `interior-seoul.jpg` | Jocelyndurrey | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:%EC%84%9C%EC%9A%B8_%EB%8F%84%EC%84%9C%EA%B4%80_%EB%82%B4%EB%B6%80.jpg) |
| 국립세종도서관 | 전경 · 동쪽 입면과 곡선 지붕 | `exterior-sejong.jpg` | Minseong Kim | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Sejong_National_Library_east.jpg) |
| 국립세종도서관 | 전경 · 서쪽 입면 | `exterior2-sejong.jpg` | Minseong Kim | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Sejong_National_Library.jpg) |
| 국립세종도서관 | 내부 · 메인 홀 | `interior-sejong.jpg` | Minseong Kim | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Sejong_National_Library(Main_Hall).jpg) |
| 카타르 국립도서관 | 내부 · 계단식 서가의 계곡 | `interior-qatar.jpg` | Mohammed Abdul Mutallib | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Qatar_National_Library-03.jpg) |
| 카타르 국립도서관 | 내부 · 대리석 열람 데크 | `interior2-qatar.jpg` | En Merker | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Qatar_National_Library.jpg) |
| 카타르 국립도서관 | 내부 · 흰 기둥과 서가 벽 | `interior3-qatar.jpg` | Maryamal-khalifa | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:QNL.jpg) |
| 톈진 빈하이 도서관 | 내부 · 아이(Aye) 구체 | `interior-tianjin.jpg` | H2v5o68z | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Tianjin_Binhai_Library_1.jpg) |
| 톈진 빈하이 도서관 | 내부 · 계단식 서가 | `interior2-tianjin.jpg` | Suginami | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Tianjin-BinhaiXinqu_Library.jpg) |
| 헬싱키 오디 | 전경 · 목조 파사드 | `exterior-oodi.jpg` | Leonhard Lenz | CC0 | [원본](https://commons.wikimedia.org/wiki/File:Helsingin_keskustakirjasto_Oodi_2022-09-16_08.jpg) |
| 헬싱키 오디 | 내부 · 나선 계단 | `interior-oodi.jpg` | Helen Ilus | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:The_double_spiral_staircase_in_Helsinki_Central_Library_Oodi.jpg) |
| 아테네 고대 아고라 | 전경 · 아고라 유적 | `exterior-agora.jpg` | Joyofmuseums | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Ancient_Agora_of_Athens_-_Joy_of_Museum.jpg) |
| 아테네 고대 아고라 | 도면 · 고전기 배치도 | `drawing-agora.jpg` | Tomisti | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Plan_Agora_of_Athens_Classical_colored.svg) |
| 카페 프로코프 | 전경 · 입구 | `exterior-procope.jpg` | Flickr: Jez | CC BY 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Le_Procope_founded_1686.jpg) |
| 카페 프로코프 | 내부 | `interior-procope.jpg` | Chris Robinson | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Le_Procope_18th_century_style.jpg) |
| 빈 카페 첸트랄 | 전경 · 팔라이스 페르슈텔 | `exterior-central.jpg` | Clayton Tang | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Cafe_Central_in_Vienna_exterior.JPG) |
| 빈 카페 첸트랄 | 내부 · 금고 천장 홀 | `interior-central.jpg` | Johann Werfring | CC BY-SA 3.0 | [원본](https://commons.wikimedia.org/wiki/File:Cafe_Central_innen.jpg) |
| 레 두 마고 | 전경 · 광장 쪽 테라스 | `exterior-deuxmagots.jpg` | Celette | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Les_Deux_Magots,_6_place_Saint-Germain-des-Pr%C3%A9s,_Paris_6e.jpg) |
| 레 두 마고 | 내부 | `interior-deuxmagots.jpg` | ayustety | CC BY-SA 2.0 | [원본](https://commons.wikimedia.org/wiki/File:Les_deux_magots_-_Int%C3%A9rieur.jpg) |
| 카페 드 플로르 | 전경 · 생제르맹 데 프레 | `exterior-flore.jpg` | Celette | CC BY-SA 4.0 | [원본](https://commons.wikimedia.org/wiki/File:Caf%C3%A9_de_Flore,_172_boulevard_Saint-Germain,_Paris_6e.jpg) |
