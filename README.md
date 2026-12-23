# 어셈블리나우 · 2028 총선 상황판

> **저작권 및 무단도용 금지 고지**  
> **© 2026 고현석. All rights reserved. (원작자: 고현석)**  
> 본 저장소 및 웹사이트의 기획·구성·디자인·데이터 가공 및 분석 산출물·소스코드 일체에 대한 저작권은 원작자 고현석에게 있습니다(공공·오픈소스 원자료 제외).  
> 원작자의 사전 서면 동의 없는 무단 복제·배포·전송·크롤링·2차 가공 및 도용을 엄격히 금지하며, 위반 시 저작권법 등 관련 법령에 따라 민·형사상 법적 조치를 취할 수 있습니다.

2028년 4월 12일 총선까지 남은 날, 예상 의석, 승부처, 일정을 한 화면에서 보고, 지역구 254곳의 판세와 의원을 지도에서 찾아보는 사이트.

| 메뉴 | 내용 |
|---|---|
| **상황판** (첫 화면) | 남은 날 · 두 기준 예상 의석 · 의석 추이 · 승부처 10곳 · 일정 · 4·7 강릉 보궐 · 선거구 개편 · 관심 지역구 · 바뀐 것 |
| **판세** | 지역구별 민주 계열 승리 확률. 전국 분위기를 밀어 보고, 단일화·권역 조정도 해 볼 수 있음. 1쪽 브리핑(A4 인쇄)·공유 카드 |
| **흐름** | 2020~2026 선거 6번을 같은 방식으로 다시 더한 6년 변화 |
| **의원** | 254개 지역구와 비례대표 46명. 사진·당선 횟수·위원회·대표발의 법안·연락처·SNS·당선 선거 결과 |
| **선거구** | 인구 2:1 기준에 넘치거나 모자라 다음 총선 전에 바뀔 수 있는 곳 |

검색 칸에서 동네 이름(성수동), 지역구, 의원·지역위원장 이름을 모두 찾을 수 있다.

## 판세 계산

- **지역구 성향** = 최근 세 선거(2024 총선 · 2025 대선 · 2026 지방선거 광역비례)의 투표구·읍면동 결과를 22대 지역구로 다시 더해, 전국 평균과 얼마나 다른지 잰 값
- **예상 격차** = 지역구 성향 + 전국 분위기 → 승리 확률 → 우세 · 경합우세 · 경합 · 경합열세 · 열세
- **지난 선거 기준**은 전국 분위기로 최근 세 선거 평균을, **요즘 여론 기준**은 선관위에 등록된 최근 2주 전국 조사 평균에 과거 선거 오차를 보정한 값을 쓴다
- 예상 의석은 모의선거 2,000번의 평균과 범위. 후보 개인 요인은 들어가지 않는다
- 계산식은 `web/model.js` 한 곳에만 있고 사이트·브리핑·추이 계산이 같이 쓴다

## 데이터 갱신

**매일 아침 6시 10분에 자동으로** 여론조사·예상 의석·예비후보를 새로 받아 바뀐 것이 있을 때만 올린다(`.github/workflows/update.yml`).
숫자가 이상하면 올리지 않고 직전 자료로 되돌린 뒤 GitHub 에서 메일로 알린다(`scripts/check_data.py`).

의원 정보는 국회 서버가 해외 접속을 막아 자동으로 받지 못한다. 탈당·보궐선거 뒤에는 내 컴퓨터에서 아래를 실행한다.

```bash
./update.sh          # 의원 명단·사진·법안·지역위원장 기사까지 새로 받아 web/data/ 갱신 (15분 안팎)
git add web/data && git commit -m "의원 정보 갱신" && git push   # 올리면 자동 배포
```

`수집 299명 / 국회 299명 OK` 처럼 국회 전체 인원과 같으면 정상. 다르면 저장하지 않고 멈춘다.
열린국회정보 인증키가 있으면 `ASSEMBLY_KEY=키 ./update.sh` (더 빠름).

## 지역위원장 바뀌었을 때

`git pull` 로 자동 갱신분을 먼저 받고, `data/chairs_manual.json` 에서 그 지역구 이름·상태를 고친 뒤 `python3 scripts/fetch_news.py --names` (이름·직책만 반영).
리스크 기사까지 새로 모으려면 `python3 scripts/fetch_news.py --since 2026-10-01` (10분 정도).

## 내 컴퓨터에서 보기

```bash
cd web && python3 -m http.server 8765   # http://localhost:8765
```

## 구조

| 경로 | 내용 |
|---|---|
| `web/` | 웹페이지 (GitHub Pages 로 배포되는 폴더) |
| `web/model.js` | 판세 계산식(한 곳) |
| `web/app.js` · `style.css` | 지도와 정보 창 |
| `web/board.js` · `board.css` | 상황판·보궐 화면·공유 카드, 메뉴와 휴대폰 배치 |
| `web/brief.html` · `brief.js` | 지역구 1쪽 브리핑(A4) |
| `web/data/` | 지도용 데이터 (`update.sh` 가 생성) |
| `scripts/fetch_members.py` | 열린국회정보에서 현재 의원 명단·사진 수집 |
| `scripts/fetch_sns.py` | 열린국회정보 '국회의원 SNS정보' 수집 → `data/sns_raw.json` |
| `scripts/build_results.py` | 선관위 개표결과(`raw/nec_*_raw.json`)를 지역구별로 정리 → `web/data/results.json` |
| `scripts/build_outlook.py` | 판세: 2024 총선·2025 대선·2026 지선을 지역구로 재합산 → `web/data/outlook.json` |
| `scripts/fetch_polls.py` | 선관위 등록 전국 여론조사 → `poll.json` · `polls.json` (자동) |
| `scripts/build_timeline.js` | 주별 예상 의석 추이 → `timeline.json` (자동) |
| `scripts/fetch_candidates.py` | 선관위 예비후보 명부 → `candidates.json` (자동) |
| `scripts/build_changes.py` | 상황판 '바뀐 것' → `changes.json` (자동) |
| `scripts/check_data.py` | 올리기 전 자료 점검, 이상하면 되돌림 (자동) |
| `scripts/build_board.py` | 상황판 간단 지도 · 선거구 인구 기준 · 동네 이름 검색 · 강릉 보궐 자료 |
| `scripts/backtest*.py` · `accuracy.py` | 과거 총선에 같은 계산을 대입한 검증 |
| `scripts/build_primary.py` | 2024 민주당 후보군(나무위키 저장본 `raw/namu/`) → `data/primary_2024.json` |
| `data/chairs_manual.json` | **민주당 현역이 없는 101곳의 지역위원장** — 사람이 확인해 고치는 파일(이름·위원장/직무대행/확인필요·메모) |
| `scripts/fetch_news.py` | 지역위원장 기사 수집(네이버→구글 뉴스) + 리스크 표시 → `web/data/chairs.json` |
| `scripts/fetch_bills.py` | 의원별 대표발의 법안 수 → `web/data/bills.json` |
| `scripts/build_data.py` | 선거구 경계·육각형 배치·의원 정보를 지역구 이름으로 연결 |
| `raw/` | 원본 선거구 경계·육각형 배치 (23대 선거구가 확정되면 이 파일만 교체) |

## 출처

- 의원 정보: [국회 열린국회정보](https://open.assembly.go.kr) (현재 국회의원 인적사항)
- 선거 결과: [중앙선거관리위원회 선거통계시스템](https://info.nec.go.kr) 개표현황과 예비후보자 명부
- 여론조사: [중앙선거여론조사심의위원회](https://www.nesdc.go.kr)
- 인구: 행정안전부 주민등록 인구
- 국회의사당 사진: 대한민국국회 (공공누리 제1유형, 위키미디어 공용)
- 22대 선거구 경계: 오마이뉴스 (MIT, `raw/district_22_geojson.LICENSE`)
- 독도 해안선: © OpenStreetMap contributors (ODbL), `raw/dokdo_osm.geojson` — 원본 경계에 독도가 없어 추가
- 육각형 배치: [polis-korea](https://github.com/YangSeungWon/polis-korea) (MIT)
- 지도: [MapLibre GL JS](https://maplibre.org) · 글꼴: 마루부리(MaruBuri, 네이버), IBM Plex Sans KR

지역구 경계는 22대 총선(2024) 기준입니다. 국회 자료의 '전남광주통합특별시' 지역구는 기존 광주·전남 선거구에 맞춰 표시합니다.
