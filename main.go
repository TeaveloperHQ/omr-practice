// omr-practice — 같은 교내망의 태블릿이 QR 로 접속해 OMR 답안지 쓰기를 연습하는 교실용 서버.
//
// 교사 PC 에서 이 한 개 exe 를 더블클릭하면:
//
//	① LAN IP 를 찾고 0.0.0.0 에 바인딩한다(학생이 붙을 수 있게).
//	② 브라우저로 교사 화면(/host)을 연다 — 접속 QR · 단계별 제출 · 자주 나온 실수 · 잉크 겹쳐 보기 · 엑셀.
//	③ 학생은 QR 을 찍어 / 로 들어와 학번·이름을 넣고 펜으로 답안지를 쓴다.
//
// 화면은 src/tab(React)을 빌드해 assets/web 에 넣고, 문항·정답은 assets/sets.json — 둘 다 //go:embed 로 exe 에 박힌다.
// 구조는 형제 프로젝트 vector-soccer·science-debate 와 같다(LAN 바인딩 · QR · localOnly 교사 화면 · exe 옆 저장 폴더).
//
// 빌드: ./build.sh   (Windows exe 하나 — dist/omr-practice.exe)
package main

import (
	"embed"
	"fmt"
	"html"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"

	qrcode "github.com/skip2/go-qrcode"
)

//go:embed assets
var assetsFS embed.FS

const (
	preferredPort = 8110 // classroom-quiz 8080 · vector-soccer 8090 · science-debate 8100 과 함께 켜도 겹치지 않게
	portTries     = 12
)

func main() {
	setupLogging()

	assets, _ := fs.Sub(assetsFS, "assets")
	sets, err := loadSets(assets)
	if err != nil {
		log.Fatalf("연습 문항을 읽지 못했습니다: %v", err)
	}
	web, _ := fs.Sub(assets, "web")
	if _, err := fs.Stat(web, "index.html"); err != nil {
		log.Printf("! 화면 파일이 없습니다 — build.sh 로 빌드한 exe 를 쓰세요.")
	}

	dataDir := os.Getenv("OMR_DATA")
	if dataDir == "" {
		dataDir = filepath.Join(exeDir(), "omr-practice-data")
	}
	store, err := openStore(dataDir)
	if err != nil {
		log.Fatalf("저장 폴더(%s)를 열지 못했습니다: %v", dataDir, err)
	}

	primaryIP, candidates := detectLANIP()
	if h := os.Getenv("OMR_HOST"); h != "" {
		primaryIP = h // 유선·무선이 둘 다 붙어 자동 탐지가 틀릴 때
	}
	start, tries := preferredPort, portTries
	if p, err := strconv.Atoi(os.Getenv("OMR_PORT")); err == nil && p > 0 {
		start, tries = p, 1
	}
	ln, port, err := listenLAN(start, tries)
	if err != nil {
		log.Fatalf("포트 열기 실패: %v", err)
	}
	defer ln.Close()

	joinURL := fmt.Sprintf("http://%s:%d", primaryIP, port)
	media := networkMedia(primaryIP)
	app := &App{
		store: store,
		sets:  sets,
		sheet: newSheet(dataDir, web),
		info: func() map[string]any {
			return map[string]any{
				"local": true, "joinUrl": joinURL, "media": media, "candidates": candidates,
				"teacherRemote": false, "pin": nil,
			}
		},
	}

	mux := buildMux(app, web, joinURL)

	hostURL := fmt.Sprintf("http://127.0.0.1:%d/host", port)
	mediaText := map[string]string{"wireless": "무선(와이파이)", "wired": "유선(랜선)"}[media]
	if mediaText == "" {
		mediaText = "알 수 없음"
	}
	fmt.Printf(`
  ┌──────────────────────────────────────────────┐
    OMR 답안지 쓰기 연습
  └──────────────────────────────────────────────┘
    학생 접속 주소   %s   (연결: %s)
    교사 화면        %s   (이 PC 에서만)
    저장 폴더        %s

    끄려면 이 창을 닫으세요.

`, joinURL, mediaText, hostURL, dataDir)
	log.Printf("시작 — 학생 %s · 교사 %s · 저장 %s", joinURL, hostURL, dataDir)
	if len(candidates) > 1 {
		log.Printf("LAN 주소 후보 %v (QR 로 안 들어와지면 OMR_HOST 로 다른 주소를 지정)", candidates)
	}
	if media == "wired" {
		log.Printf("! 유선(랜선) 주소입니다. 학생 태블릿이 쓰는 와이파이와 다른 망이면 접속이 안 될 수 있어요.")
	}

	if os.Getenv("OMR_NO_BROWSER") == "" {
		go openBrowser(hostURL)
	}
	if err := (&http.Server{Handler: mux}).Serve(ln); err != nil {
		log.Printf("서버 종료: %v", err)
	}
}

// buildMux — 주소별 처리. 화면은 web(빌드한 src/tab), API 는 app.routes.
func buildMux(app *App, web fs.FS, joinURL string) *http.ServeMux {
	mux := http.NewServeMux()
	app.routes(mux)
	app.sheetRoutes(mux)
	mux.HandleFunc("/api/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 404, map[string]string{"error": "not_found", "message": "없는 주소입니다."})
	})

	qrPNG := func(size int) ([]byte, error) { return qrcode.Encode(joinURL, qrcode.Medium, size) }
	mux.HandleFunc("GET /api/local/qr.png", func(w http.ResponseWriter, r *http.Request) {
		size := 320
		if n, err := strconv.Atoi(r.URL.Query().Get("size")); err == nil && n >= 128 && n <= 1280 {
			size = n
		}
		png, err := qrPNG(size)
		if err != nil {
			http.Error(w, "qr error", 500)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(png)
	})
	// 프로젝터용 큰 QR — 학생이 보는 화면이라 이름·기록은 넣지 않는다
	mux.HandleFunc("GET /qr", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprintf(w, qrPage, html.EscapeString(joinURL))
	})

	serveIndex := func(w http.ResponseWriter) {
		b, err := fs.ReadFile(web, "index.html")
		if err != nil {
			http.Error(w, "화면 파일이 없습니다. build.sh 로 다시 빌드하세요.", 404)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		_, _ = w.Write(b)
	}
	// 교사 화면 — 이 PC 에서만. 화면이 /host 를 보고 교사로 바로 들어간다.
	mux.HandleFunc("GET /host", func(w http.ResponseWriter, r *http.Request) {
		if !isLoopback(r) {
			http.Error(w, "교사 화면은 서버를 켠 선생님 PC 에서만 열 수 있습니다.", http.StatusForbidden)
			return
		}
		serveIndex(w)
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name == "" || path.Ext(name) == "" {
			serveIndex(w) // 화면 안의 주소(/, /demo …)
			return
		}
		b, err := fs.ReadFile(web, name)
		if err != nil {
			http.NotFound(w, r)
			return
		}
		if t := contentTypes[path.Ext(name)]; t != "" {
			w.Header().Set("Content-Type", t)
		}
		if strings.HasPrefix(name, "assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable") // Vite 가 이름에 해시를 붙인다
		} else {
			w.Header().Set("Cache-Control", "no-cache")
		}
		_, _ = w.Write(b)
	})

	return mux
}

const qrPage = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OMR 답안지 쓰기 연습 — 접속</title>
<style>
  html,body{margin:0;height:100%%;background:#fff;color:#1f2937;font-family:"Segoe UI","Malgun Gothic",sans-serif}
  main{height:100%%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2.5vh;text-align:center}
  h1{margin:0;font-size:clamp(28px,5vh,60px)}
  img{width:min(62vh,80vw);height:min(62vh,80vw);image-rendering:pixelated}
  .url{font:700 clamp(26px,5vh,58px)/1.1 Consolas,monospace;color:#4f46e5}
  p{margin:0;font-size:clamp(16px,2.6vh,30px);color:#4b5563}
</style></head><body><main>
  <h1>OMR 답안지 쓰기 연습</h1>
  <img src="/api/local/qr.png?size=900" alt="접속 QR">
  <div class="url">%s</div>
  <p>태블릿 카메라로 QR을 찍거나 주소를 입력하세요 · 학번 5자리와 이름으로 들어가요</p>
</main></body></html>`

// contentTypes — 윈도우 레지스트리 값(mime.TypeByExtension)은 PC 마다 달라 .js 가 text/plain 이 되기도 한다
var contentTypes = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml",
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon",
	".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".wasm": "application/wasm", ".map": "application/json",
}

// listenLAN 은 0.0.0.0(전체 인터페이스)에 바인딩한다 — 학생이 LAN 으로 붙으려면 필수.
func listenLAN(start, tries int) (net.Listener, int, error) {
	var lastErr error
	for p := start; p < start+tries; p++ {
		ln, err := net.Listen("tcp", "0.0.0.0:"+strconv.Itoa(p))
		if err == nil {
			return ln, p, nil
		}
		lastErr = err
	}
	return nil, 0, lastErr
}

// detectLANIP 은 사설망 IPv4 를 골라 반환한다(우선순위 192.168 > 10 > 172.16-31). 가상 어댑터는 건너뛴다.
func detectLANIP() (string, []string) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return "127.0.0.1", []string{"127.0.0.1"}
	}
	virtual := []string{"vEthernet", "WSL", "Hyper-V", "VirtualBox", "VMware", "Tailscale", "ZeroTier", "Docker"}
	var cands []string
	for _, ifc := range ifaces {
		if ifc.Flags&net.FlagUp == 0 || ifc.Flags&net.FlagLoopback != 0 {
			continue
		}
		if slicesContainsFold(virtual, ifc.Name) {
			continue
		}
		addrs, err := ifc.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			ipNet, ok := a.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipNet.IP.To4()
			if ip == nil || !ip.IsPrivate() {
				continue
			}
			cands = append(cands, ip.String())
		}
	}
	if len(cands) == 0 {
		return "127.0.0.1", []string{"127.0.0.1"}
	}
	return pickPrimary(cands), cands
}

func slicesContainsFold(words []string, name string) bool {
	lower := strings.ToLower(name)
	for _, w := range words {
		if strings.Contains(lower, strings.ToLower(w)) {
			return true
		}
	}
	return false
}

func pickPrimary(cands []string) string {
	rank := func(ip string) int {
		switch {
		case strings.HasPrefix(ip, "192.168."):
			return 0
		case strings.HasPrefix(ip, "10."):
			return 1
		default:
			return 2
		}
	}
	best := cands[0]
	for _, c := range cands[1:] {
		if rank(c) < rank(best) {
			best = c
		}
	}
	return best
}

// openBrowser — 쓰던 브라우저 창에 탭을 끼워 넣지 않게 Edge 새 창으로 (없으면 기본 브라우저)
func openBrowser(url string) {
	var err error
	switch runtime.GOOS {
	case "windows":
		if err = exec.Command("cmd", "/c", "start", "", "msedge", "--new-window", url).Run(); err != nil {
			err = exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
		}
	case "darwin":
		err = exec.Command("open", url).Start()
	default:
		err = exec.Command("xdg-open", url).Start()
	}
	if err != nil {
		log.Printf("브라우저 자동 열기 실패(직접 %s 를 여세요): %v", url, err)
	}
}

// setupLogging 은 exe 옆에 omr-practice.log 를 남긴다 + 콘솔에도 출력.
func setupLogging() {
	log.SetFlags(log.LstdFlags)
	f, err := os.OpenFile(filepath.Join(exeDir(), "omr-practice.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return
	}
	log.SetOutput(io.MultiWriter(os.Stderr, f))
}

func logf(format string, args ...any) { log.Printf(format, args...) }

func exeDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	return filepath.Dir(exe)
}
