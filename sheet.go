package main

// 답안지 설정 — 학교 이름 · 우리 학교 OMR 앞·뒤 그림 · 좌표 파일.
// 저장 폴더(omr-practice-data/sheet)에 두고, 없으면 exe 에 든 기본 답안지(학교 이름 없음)를 쓴다.
//
//	sheet/settings.json   {"school": "○○중학교"}
//	sheet/front · back    교사가 올린 그림 (JPG·PNG 그대로)
//	sheet/layout.json     좌표 파일 (src/shared/src/layout.ts SheetLayout 과 같은 꼴)
//
// 화면은 시작할 때 GET /api/local/sheet 로 받아 configureLayout() 한다. 서버 점검(check.go)은 좌표를 쓰지 않는다.

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"unicode/utf8"
)

const maxSheetImage = 15_000_000

type Sheet struct {
	dir string
	web fs.FS // 기본 답안지 (assets/web/omr/front.jpg …)
	mu  sync.Mutex
}

func newSheet(dataDir string, web fs.FS) *Sheet {
	return &Sheet{dir: filepath.Join(dataDir, "sheet"), web: web}
}

func (s *Sheet) path(name string) string { return filepath.Join(s.dir, name) }

func exists(p string) (os.FileInfo, bool) {
	st, err := os.Stat(p)
	return st, err == nil && st.Mode().IsRegular()
}

func (s *Sheet) school() string {
	var v struct {
		School string `json:"school"`
	}
	_ = readJSON(s.path("settings.json"), &v)
	return v.School
}

// info — 화면이 시작할 때 받는 것. 그림 주소에 수정 시각을 붙여 바뀌면 새로 받게 한다.
func (s *Sheet) info() map[string]any {
	s.mu.Lock()
	defer s.mu.Unlock()
	url := func(side string) (string, bool) {
		if st, ok := exists(s.path(side)); ok {
			return fmt.Sprintf("/omr/%s.jpg?v=%d", side, st.ModTime().UnixMilli()), true
		}
		return "/omr/" + side + ".jpg", false
	}
	front, customFront := url("front")
	back, customBack := url("back")
	var layout json.RawMessage
	_, customLayout := exists(s.path("layout.json"))
	if customLayout {
		if b, err := os.ReadFile(s.path("layout.json")); err == nil && validLayout(b) == nil {
			layout = b
		}
	}
	return map[string]any{
		"school": s.school(), "front": front, "back": back, "layout": layout,
		"custom": map[string]bool{"front": customFront, "back": customBack, "layout": customLayout},
	}
}

// serveImage — 교사가 올린 그림이 있으면 그것, 없으면 기본 답안지
func (s *Sheet) serveImage(w http.ResponseWriter, side string) {
	s.mu.Lock()
	b, err := os.ReadFile(s.path(side))
	s.mu.Unlock()
	if err != nil {
		b, err = fs.ReadFile(s.web, "omr/"+side+".jpg")
		if err != nil {
			http.NotFound(w, nil)
			return
		}
	}
	w.Header().Set("Content-Type", imageType(b))
	w.Header().Set("Cache-Control", "no-cache")
	_, _ = w.Write(b)
}

func imageType(b []byte) string {
	switch {
	case bytes.HasPrefix(b, []byte{0xFF, 0xD8, 0xFF}):
		return "image/jpeg"
	case bytes.HasPrefix(b, []byte("\x89PNG")):
		return "image/png"
	}
	return ""
}

func (s *Sheet) write(name string, data []byte) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return writeAtomic(s.path(name), data)
}

func (s *Sheet) remove(name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.Remove(s.path(name)); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}

// ---------- 좌표 파일 검사 (layout.ts layoutProblem 과 같은 기준) ----------

type box []float64

func (b box) ok() bool { return len(b) == 4 }

type sheetLayout struct {
	Base   struct{ Width, Height float64 } `json:"base"`
	Image  struct{ Width, Height float64 } `json:"image"`
	School box                             `json:"school"`
	Bubble struct{ W, H float64 }          `json:"bubble"`
	Choice struct {
		RowY0   float64   `json:"rowY0"`
		RowStep float64   `json:"rowStep"`
		Left    []float64 `json:"left"`
		Right   []float64 `json:"right"`
	} `json:"choice"`
	ID struct {
		DigitY0   float64 `json:"digitY0"`
		DigitStep float64 `json:"digitStep"`
		Columns   []struct {
			Key    string  `json:"key"`
			X      float64 `json:"x"`
			Digits []int   `json:"digits"`
			Box    box     `json:"box"`
		} `json:"columns"`
	} `json:"id"`
	Header []struct {
		Key  string `json:"key"`
		Rect box    `json:"rect"`
	} `json:"header"`
	Essay []struct {
		No    int    `json:"no"`
		Side  string `json:"side"`
		Rect  box    `json:"rect"`
		Frame box    `json:"frame"` // 없어도 됨 (없으면 rect)
	} `json:"essay"`
	TeacherOnly []struct {
		Side  string `json:"side"`
		Label string `json:"label"`
		Rect  box    `json:"rect"`
	} `json:"teacherOnly"`
	TimingMarks   box `json:"timingMarks"`
	IdentityBlock box `json:"identityBlock"`
	Zoom          struct {
		Header     box `json:"header"`
		ID         box `json:"id"`
		EssayFront box `json:"essayFront"`
		Choice     []struct {
			From int `json:"from"`
			Rect box `json:"rect"`
		} `json:"choice"`
	} `json:"zoom"`
}

func validLayout(b []byte) error {
	var l sheetLayout
	if err := json.Unmarshal(b, &l); err != nil {
		return fmt.Errorf("JSON 이 올바르지 않습니다")
	}
	switch {
	case l.Base.Width <= 0 || l.Base.Height <= 0 || l.Image.Width <= 0 || l.Image.Height <= 0:
		return fmt.Errorf("base·image 크기가 없습니다")
	case l.Bubble.W <= 0 || l.Bubble.H <= 0:
		return fmt.Errorf("bubble(마킹 칸 크기)이 없습니다")
	case len(l.Choice.Left) != 5 || len(l.Choice.Right) != 5 || l.Choice.RowStep <= 0:
		return fmt.Errorf("choice 는 left·right 에 보기 5개씩이어야 합니다")
	case len(l.ID.Columns) != len(idKeys) || l.ID.DigitStep <= 0:
		return fmt.Errorf("id.columns 는 5열이어야 합니다")
	case len(l.Header) != len(headerKeys) || len(l.Essay) != essayCount:
		return fmt.Errorf("header 7칸·essay 7칸이어야 합니다")
	case !l.TimingMarks.ok() || !l.IdentityBlock.ok() || (l.School != nil && !l.School.ok()):
		return fmt.Errorf("timingMarks·identityBlock·school 은 [x1, y1, x2, y2] 이어야 합니다")
	case !l.Zoom.Header.ok() || !l.Zoom.ID.ok() || !l.Zoom.EssayFront.ok():
		return fmt.Errorf("zoom 이 올바르지 않습니다")
	}
	for i, c := range l.ID.Columns {
		if c.Key != idKeys[i] || !c.Box.ok() || len(c.Digits) == 0 {
			return fmt.Errorf("id.columns 는 %s 차례여야 합니다", strings.Join(idKeys, "·"))
		}
	}
	keys := map[string]bool{}
	for _, h := range l.Header {
		if !h.Rect.ok() {
			return fmt.Errorf("header %s 칸이 올바르지 않습니다", h.Key)
		}
		keys[h.Key] = true
	}
	for _, k := range headerKeys {
		if !keys[k] {
			return fmt.Errorf("header 에 %s 칸이 없습니다", k)
		}
	}
	nos := map[int]bool{}
	for _, e := range l.Essay {
		if (e.Side != "front" && e.Side != "back") || !e.Rect.ok() || (e.Frame != nil && !e.Frame.ok()) {
			return fmt.Errorf("essay %d번 칸이 올바르지 않습니다", e.No)
		}
		nos[e.No] = true
	}
	for no := 1; no <= essayCount; no++ {
		if !nos[no] {
			return fmt.Errorf("essay 에 %d번 칸이 없습니다", no)
		}
	}
	for _, t := range l.TeacherOnly {
		if (t.Side != "front" && t.Side != "back") || !t.Rect.ok() {
			return fmt.Errorf("teacherOnly 가 올바르지 않습니다")
		}
	}
	for _, c := range l.Zoom.Choice {
		if c.From < 1 || !c.Rect.ok() {
			return fmt.Errorf("zoom.choice 가 올바르지 않습니다")
		}
	}
	return nil
}

// ---------- 주소 ----------

func (a *App) sheetRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/local/sheet", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, a.sheet.info())
	})
	mux.HandleFunc("GET /omr/{file}", func(w http.ResponseWriter, r *http.Request) {
		switch r.PathValue("file") {
		case "front.jpg":
			a.sheet.serveImage(w, "front")
		case "back.jpg":
			a.sheet.serveImage(w, "back")
		default:
			http.NotFound(w, r)
		}
	})

	mux.HandleFunc("PUT /api/local/sheet", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		var body struct {
			School string `json:"school"`
		}
		if err := readBody(r, &body); err != nil {
			return err
		}
		school := strings.TrimSpace(body.School)
		if utf8.RuneCountInString(school) > 30 {
			return badRequest("학교 이름은 30자까지예요.")
		}
		b, _ := json.MarshalIndent(map[string]string{"school": school}, "", " ")
		if err := a.sheet.write("settings.json", append(b, '\n')); err != nil {
			return err
		}
		logf("답안지 설정: 학교 이름 %q", school)
		w.WriteHeader(204)
		return nil
	}))

	mux.HandleFunc("PUT /api/local/sheet/{part}", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		part := r.PathValue("part")
		if part != "front" && part != "back" && part != "layout" {
			return fail(404, "not_found", "없는 주소입니다.")
		}
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxSheetImage))
		if err != nil {
			return fail(413, "too_large", "그림이 너무 큽니다. (15MB 까지)")
		}
		name := part
		if part == "layout" {
			if err := validLayout(b); err != nil {
				return badRequest("좌표 파일을 쓸 수 없어요: " + err.Error())
			}
			name = "layout.json"
		} else if imageType(b) == "" {
			return badRequest("JPG 나 PNG 그림만 올릴 수 있어요.")
		}
		if err := a.sheet.write(name, b); err != nil {
			return err
		}
		logf("답안지 설정: %s 바꿈 (%d바이트)", part, len(b))
		w.WriteHeader(204)
		return nil
	}))

	mux.HandleFunc("DELETE /api/local/sheet/{part}", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		name := map[string]string{"front": "front", "back": "back", "layout": "layout.json"}[r.PathValue("part")]
		if name == "" {
			return fail(404, "not_found", "없는 주소입니다.")
		}
		if err := a.sheet.remove(name); err != nil {
			return err
		}
		logf("답안지 설정: %s 기본으로", r.PathValue("part"))
		w.WriteHeader(204)
		return nil
	}))
}
