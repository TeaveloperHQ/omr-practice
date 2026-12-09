# omr-practice (OMR 답안지 쓰기 연습)

중학교 1학년이 첫 지필평가 전에 **태블릿에서 펜(스타일러스)으로** 학교 OMR 답안지 쓰는 법을 연습하는 교실용 서버.
같은 교내망에 붙은 학생들이 **QR로 접속**하고, 화면에 실제 OMR 답안지(앞·뒤 스캔)가 그대로 보여 그 위에 직접 칠하고 쓴다.
교사 PC에서 **exe 한 개를 더블클릭**하면 끝. 학생은 **앱 설치 없이 브라우저**로 들어온다.

📖 **선생님용 사용법은 [사용 설명서(MANUAL.md)](MANUAL.md)** 를 보세요. 이 README 는 만드는 사람을 위한 설명입니다.

구조는 형제 프로젝트 [vector-soccer](https://github.com/TeaveloperHQ/vector-soccer) · [science-debate](https://github.com/TeaveloperHQ/science-debate)와 같다
(LAN 바인딩 · QR · `localOnly` 교사 화면 · exe 옆 저장 폴더 · 콘솔 창 = 실행 중).
Teams 탭으로 쓰는 판은 **`teams` 브랜치**에 있다(Entra SSO · SharePoint · Azure Functions).

## 연습 단계 (`src/practice/src/sets.ts`)

| 단계 | 익히는 것 |
|---|---|
| 1 | 바르게 마킹하기 — 꽉 채우기, 학년·반·번호(한 자리면 십의 자리 0) |
| 2 | 밀려 쓰지 않기 — 5문제마다 번호 맞추기 |
| 3 | 논술형 답란 — 번호가 같은 칸에, 점수 칸은 비우기 |
| 4 | 소문항 표기 — `1-1.`, `1-2.` 쓰고 줄 나누기 (학교 출제 기준) |
| 5 | '○가지만' — `∘` 붙여 한 줄에 하나씩, 그 개수만 |
| 6 | 답 고치기 — 수정테이프·두 줄, 서논술형 이어 쓰기·옮겨 쓰기 |
| 7 | 실전 모의 — 선택형 22 + 논술형 2 (출제원안지 양식과 같은 양) |

앞 단계를 실수 없이 통과해야 다음 단계가 열린다. **실제 시험 문항·교과 내용은 넣지 않는다** — 문항은 OMR 쓰는 법을 익히려고 새로 만든 생활 상식이고, 형식만 학교 출제원안지 양식을 따른다.

## 어떻게 점검하나

- 펜 잉크는 투명 층(캔버스)에 그려지고, 제출하면 **판독기처럼 칸마다 잉크가 덮인 비율**을 잰다
  (60% 이상 = 칠함, 15~60% = 덜 칠함). 좌표는 `src/shared/src/layout.ts`. 판독(`ink.ts`)은 브라우저에서 한다.
- 손글씨 내용(이름·숫자·논술)은 읽지 않는다 — 썼는지, 논술형은 **몇 줄인지**만 본다.
- 논술형은 **인쇄된 테두리(`essay[].frame`) 밖으로 넘어간 글씨**도 찾는다 — 잉크를 이어진 덩어리로 나눠 덩어리마다 주인 칸을 정하고,
  테두리 밖으로 5px(잉크 층) 넘게 나간 픽셀이 20개 이상이면 `essay_overflow`(안내만). 선에 살짝 닿은 획은 봐준다.
  원칙: 답이 길거나 실수로 양식을 바꿔 써도 되지만 **답의 번호와 답이 맞게 이어지도록 표시**한다 — 그 표시는 기계가 못 읽으므로 통과를 막지 않고 확인하라고만 한다.
  내용은 교사 화면에서 잉크 그림을 답안지 위에 겹쳐 보고 학생에게 한마디 남긴다.
- 서버는 판독 결과를 받아 정답과 맞춰 **실수 점검**(`check.go`)을 한다. 정답은 서버(exe)에만 있다.

## 교사 화면 (`/host`, 교사 PC에서만 열림)

- **단계 통과 현황** 탭(`CampaignProgress.tsx`): 단계별 제출 목록 7개를 불러와 화면에서 학생별 통과를 계산한다(`src/shared/src/progress.ts`, 서버 API 따로 없음 — Teams 판과 같은 파일).

- 접속 QR · **QR 크게 띄우기**(`/qr`, 프로젝터용) · **엑셀(CSV) 내려받기** · 유선(랜선) 연결 경고
- 단계별 제출 현황 · 자주 나온 실수 · 잉크 겹쳐 보기 · 학생에게 한마디
- 제출·잉크는 exe 옆 `omr-practice-data/` 에 저장. 학생 이름·잉크는 PC 밖으로 보내지 않는다.

## 빌드 / 실행

```bash
npm install
./build.sh                         # = npm run exe → dist/omr-practice.exe (약 9MB)
./build.sh dist/omr-practice.exe gui   # 콘솔 없이(-H windowsgui)
SKIP_WEB=1 ./build.sh              # 화면·문항은 그대로 두고 Go 만 다시
go test .                          # 점검이 TS 와 같은지 · API 흐름
npm test                           # 잉크 판독·점검 (TS)
OMR_NO_BROWSER=1 OMR_DATA=/tmp/omr go run .   # 개발 실행
npm run dev:tab                    # 화면 개발(Vite, 53100) — /api 는 8110 의 서버로. 서버 없이 화면만: /demo
```

**teaveloper 포털 빌드**: 포털은 저장소를 받아 `go build .` 만 한다(`.teacherapp.yml`). 그래서 npm 으로 만드는
`assets/web`(화면)·`assets/sets.json`(문항·정답)·`testdata/check-golden.json` 은 **커밋해 둔다** — 소스를 고쳤으면 `./build.sh` 후 함께 커밋.

기본 포트는 **8110**(classroom-quiz 8080 · vector-soccer 8090 · science-debate 8100 과 함께 켜도 겹치지 않게), 쓰이면 다음 포트로.
환경 변수: `OMR_PORT` · `OMR_HOST`(QR 주소 고정) · `OMR_DATA`(저장 폴더) · `OMR_NO_BROWSER`.

## 한 곳만 고치면 되는 것 / 두 곳을 고쳐야 하는 것

| 무엇 | 원본 | exe 쪽 |
|---|---|---|
| 문항·정답·안내 카드 | `src/practice/src/sets.ts` | `assets/sets.json` — build.sh 가 다시 뽑는다 |
| 화면 | `src/tab` (React + Fluent UI) | `assets/web` — build.sh 가 다시 빌드 |
| **실수 점검** | `src/shared/src/check.ts` (체험 화면용) | **`check.go` 도 같이 고친다.** TS 결과 231건(`testdata/check-golden.json`)과 한 글자까지 같은지 `go test` 가 본다 |
| 제출 검증 | — | `api.go validateSheet` |
| 답안지 좌표 형식 | `src/shared/src/layout.ts` (`SheetLayout` · `layoutProblem`) | **`sheet.go validLayout` 도 같이.** 기본 좌표(`testdata/default-layout.json`)가 Go 검사를 통과하는지 `go test` 가 본다 |

## 답안지 설정 (학교마다 다른 OMR)

기본 답안지(`src/tab/public/omr/front.jpg · back.jpg`)는 학교 이름을 지운 것이다. 교사 화면 > 답안지 설정에서
학교 이름 · 앞/뒷면 그림 · 좌표 JSON 을 바꾸면 `<data>/sheet/` 에 저장되고, 화면은 시작할 때
`GET /api/local/sheet` 를 받아 `configureLayout()` 한 뒤 App 을 불러온다(`main.tsx`). 좌표는 칸 판독(ink.ts)과
확대 구역(regions.ts)에만 쓰이고, 서버 점검(check.go)은 좌표와 무관하다.

## 파일

| 파일 | 역할 |
|---|---|
| main.go | LAN IP 탐지 · `0.0.0.0` 바인딩 · 라우팅(`buildMux`) · QR · 브라우저 자동 열기 · 로그 |
| api.go | 입장(학생 학번·이름 / 교사 loopback) · 제출(검증 → 점검 → 저장) · 교사 API · CSV |
| check.go | 실수 점검 (check.ts 를 옮긴 것) |
| sheet.go | 답안지 설정: 학교 이름 · 그림 · 좌표 저장, `/omr/front.jpg` 를 올린 그림으로 바꿔 줌 |
| sets.go · store.go | 문항 읽기 · submissions.json / sessions.json / 잉크 PNG |
| netmedia*.go | 학생 접속 주소가 무선/유선인지 판별(형제 프로젝트와 같음) |
| assets/ | exe 에 박히는 화면(web/)과 문항(sets.json) — 빌드 산출물 |
| src/shared | 화면·점검 공용: 답안지 좌표(layout) · 잉크 판독(ink) · 점검(check) · 형식(types) |
| src/practice | 문항·정답(sets.ts) · 판독·점검 시험 |
| src/tab | 화면: 입장 · 단계 목록 · 안내 카드 · 시험지 + 펜 답안지 · 결과 · 교사 현황 |
| scripts/export-assets.ts | sets.json · check-golden.json · default-layout.json 뽑기 |
| branding/ | 아이콘 원본(SVG)·생성기·PNG·ico (아래 "아이콘") |
| rsrc_windows_amd64.syso | exe 아이콘 리소스(윈도우 빌드 시 자동 링크) |

### API

| 주소 | 누가 | 내용 |
|---|---|---|
| `GET /api/local/info` · `POST /api/local/join · leave` · `GET /api/local/qr.png` | | 입장. 교사 join 은 loopback 만 |
| `GET /api/me · /api/sets` · `POST /api/my-submissions` · `GET /api/my-submissions/{setId}` | 학생 | 토큰(`Authorization: Bearer`) |
| `GET /api/local/sheet` · `GET /omr/{front|back}.jpg` | 누구나 | 답안지 설정(학교 이름 · 그림 주소 · 좌표) |
| `PUT /api/local/sheet` · `PUT·DELETE /api/local/sheet/{front|back|layout}` | 교사 PC 만 | 학교 이름 · 그림(JPG/PNG, 15MB) · 좌표 JSON 바꾸기 / 기본으로 |
| `GET /api/submissions?setId=` · `/api/submissions/{id}` · `/ink/{front|back}` · `PATCH …/review` · `GET /api/local/results.csv` | 교사 PC 만 | |

## 아이콘

`branding/` — teaveloper 공용 규격(1024 캔버스 · 800 라운드 사각형 rx 184 · 공식 그라데이션 · 흰 죽방).
죽방 옆 OMR 답안지 — 위는 선택형 마킹 칸, 아래는 서술형 답란. 작은 크기(16·32·48px)는 답안지만 굵게 남긴 `icon-small.svg`.

```bash
cd branding && python gen.py         # icon.svg / icon-small.svg 다시 만들기
python raster.py                     # PNG(1024·512·256) · app.ico — Edge/Chrome 헤드리스 + Pillow (ImageMagick 불필요)
python syso.py                       # ../rsrc_windows_amd64.syso — exe 아이콘 (rsrc 도구 없이, 리소스만 담은 COFF)
cp icon-small.svg ../src/tab/public/favicon.svg && cp icon.svg ../src/tab/public/icon.svg   # 파비콘 · 입장 화면 로고
```

## 라이선스

MIT — [LICENSE](LICENSE) 참고.
