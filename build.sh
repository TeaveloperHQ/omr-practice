#!/usr/bin/env bash
# 교사 배포용 Windows exe 빌드 — dist/omr-practice.exe 하나만 나눠 주면 된다.
#
#   ./build.sh                              # dist/omr-practice.exe (콘솔 창 = 실행 중 표시, 닫으면 종료)
#   ./build.sh dist/omr-practice.exe gui    # 콘솔 창 없이(-H windowsgui)
#
# ① 화면(src/tab)·문항(src/practice) 빌드 → assets/web, assets/sets.json, testdata/check-golden.json
#    (npm 이 필요한 단계. 결과는 저장소에 커밋해 둔다 — teaveloper 포털은 go build 만 하므로)
# ② go test — Go 로 옮긴 점검(check.go)이 TS 원본(check.ts)과 같은지, API 흐름
# ③ go build — CGO 불필요, 리눅스에서도 크로스컴파일. branding 아이콘은 rsrc_windows_amd64.syso 로 자동 링크
set -euo pipefail
cd "$(dirname "$0")"

OUT="${1:-dist/omr-practice.exe}"
MODE="${2:-console}"

if [ "${SKIP_WEB:-}" = "" ]; then
  npm run assets
fi

go vet .
go test .

LDFLAGS="-s -w"
if [ "$MODE" = "gui" ]; then
  LDFLAGS="-H windowsgui -s -w"
fi
mkdir -p "$(dirname "$OUT")"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "$LDFLAGS" -o "$OUT" .

echo "built: $OUT ($(du -h "$OUT" | cut -f1))  mode=$MODE"
