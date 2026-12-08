package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

const (
	studentAddr = "192.168.0.31:50000" // 같은 와이파이의 학생 태블릿
	serverAddr  = "127.0.0.1:50000"    // 서버를 켠 교사 PC
)

func testServer(t *testing.T) (*http.ServeMux, *Store) {
	t.Helper()
	sets, err := loadSets(os.DirFS("assets"))
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	store, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	web := fstest.MapFS{
		"index.html": {Data: []byte("<!doctype html>app")}, "assets/a.js": {Data: []byte("1")},
		"omr/front.jpg": {Data: []byte("ÿØÿ default-front")}, "omr/back.jpg": {Data: []byte("ÿØÿ default-back")},
	}
	app := &App{store: store, sets: sets, sheet: newSheet(dir, web), info: func() map[string]any { return map[string]any{"local": true} }}
	return buildMux(app, web, "http://192.168.0.10:8110"), store
}

func call(t *testing.T, mux *http.ServeMux, method, url, from, token string, body any) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	var reader *bytes.Reader
	if raw, ok := body.([]byte); ok {
		reader = bytes.NewReader(raw)
	} else if body != nil {
		b, _ := json.Marshal(body)
		reader = bytes.NewReader(b)
	} else {
		reader = bytes.NewReader(nil)
	}
	req := httptest.NewRequest(method, url, reader)
	req.RemoteAddr = from
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	return rec, out
}

func join(t *testing.T, mux *http.ServeMux, from string, body map[string]string) string {
	t.Helper()
	rec, out := call(t, mux, "POST", "/api/local/join", from, "", body)
	if rec.Code != 200 {
		t.Fatalf("join %v: %d %s", body, rec.Code, rec.Body)
	}
	return out["token"].(string)
}

var png = base64.StdEncoding.EncodeToString([]byte("\x89PNG\r\n\x1a\nfake"))

// 1학년 4반 7번이 1단계를 바르게 쓴 답안지
func goodSheet(answers []int) map[string]any {
	header := map[string]bool{}
	for _, k := range headerKeys {
		header[k] = true
	}
	boxes := map[string]bool{}
	for _, k := range idKeys {
		boxes[k] = true
	}
	choices := make([][]int, choiceCount)
	faint := make([][]int, choiceCount)
	for i := range choices {
		choices[i], faint[i] = []int{}, []int{}
		if i < len(answers) {
			choices[i] = []int{answers[i]}
		}
	}
	return map[string]any{
		"header": header, "idBoxes": boxes,
		"idMarks":      map[string][]int{"grade": {1}, "clsTens": {0}, "clsOnes": {4}, "numTens": {0}, "numOnes": {7}},
		"idFaint":      map[string][]int{"grade": {}, "clsTens": {}, "clsOnes": {}, "numTens": {}, "numOnes": {}},
		"choices":      choices,
		"choicesFaint": faint,
		"essayLines":   []int{0, 0, 0, 0, 0, 0, 0},
		"strayInk":     []string{},
		"corrections":  0,
	}
}

func TestClassroomFlow(t *testing.T) {
	mux, _ := testServer(t)
	sets, _ := loadSets(os.DirFS("assets"))
	step1 := sets[0]

	// 화면 · 교사 화면은 이 PC 에서만
	if rec, _ := call(t, mux, "GET", "/", studentAddr, "", nil); rec.Code != 200 || !strings.Contains(rec.Body.String(), "app") {
		t.Fatalf("index: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/assets/a.js", studentAddr, "", nil); !strings.HasPrefix(rec.Header().Get("Content-Type"), "text/javascript") {
		t.Fatalf("js content type: %q", rec.Header().Get("Content-Type"))
	}
	if rec, _ := call(t, mux, "GET", "/host", studentAddr, "", nil); rec.Code != 403 {
		t.Fatalf("학생 기기 /host: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/host", serverAddr, "", nil); rec.Code != 200 {
		t.Fatalf("교사 PC /host: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/api/nope", studentAddr, "", nil); rec.Code != 404 {
		t.Fatalf("없는 API: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/api/local/qr.png", studentAddr, "", nil); rec.Code != 200 || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("qr: %d", rec.Code)
	}

	// 들어오기
	if rec, out := call(t, mux, "POST", "/api/local/join", studentAddr, "", map[string]string{"role": "teacher", "name": "김"}); rec.Code != 403 {
		t.Fatalf("학생 기기에서 교사로: %d %v", rec.Code, out)
	}
	if rec, out := call(t, mux, "POST", "/api/local/join", studentAddr, "", map[string]string{"role": "student", "studentId": "10007", "name": "가"}); rec.Code != 400 || out["message"] == "" {
		t.Fatalf("0반 학번: %d", rec.Code)
	}
	student := join(t, mux, studentAddr, map[string]string{"role": "student", "studentId": "10407", "name": "홍 길동"})
	teacher := join(t, mux, serverAddr, map[string]string{"role": "teacher", "name": "선생님"})

	_, me := call(t, mux, "GET", "/api/me", studentAddr, student, nil)
	if me["displayName"] != "10407홍길동" || me["studentId"] != "10407" || me["role"] != "student" {
		t.Fatalf("me: %v", me)
	}
	_, tme := call(t, mux, "GET", "/api/me", serverAddr, teacher, nil)
	if tme["displayName"] != "선생님" || tme["studentId"] != nil {
		t.Fatalf("teacher me: %v", tme)
	}

	// 문항에는 정답이 없다
	rec, _ := call(t, mux, "GET", "/api/sets", studentAddr, student, nil)
	if strings.Contains(rec.Body.String(), `"answers"`) || strings.Contains(rec.Body.String(), `"key"`) {
		t.Fatal("학생에게 정답이 갔다")
	}

	// 제출 두 번 → 2번째
	submit := map[string]any{"setId": step1.Set.ID, "sheet": goodSheet(step1.Key), "ink": map[string]string{"front": png, "back": png}}
	for attempt := 1; attempt <= 2; attempt++ {
		rec, out := call(t, mux, "POST", "/api/my-submissions", studentAddr, student, submit)
		if rec.Code != 201 || out["attempt"] != float64(attempt) {
			t.Fatalf("submit %d: %d %s", attempt, rec.Code, rec.Body)
		}
		issues := out["result"].(map[string]any)["issues"].([]any)
		if code := issues[len(issues)-1].(map[string]any)["code"]; code != "all_clear" {
			t.Fatalf("바르게 쓴 답안지인데 %v", issues)
		}
	}
	bad := map[string]any{"setId": step1.Set.ID, "sheet": map[string]any{"header": map[string]bool{}}, "ink": map[string]string{"front": png, "back": png}}
	if rec, _ := call(t, mux, "POST", "/api/my-submissions", studentAddr, student, bad); rec.Code != 400 {
		t.Fatalf("잘못된 답안지: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "POST", "/api/my-submissions", serverAddr, teacher, submit); rec.Code != 400 {
		t.Fatalf("교사 제출: %d", rec.Code)
	}

	_, mine := call(t, mux, "GET", "/api/my-submissions/"+step1.Set.ID, studentAddr, student, nil)
	if list := mine["submissions"].([]any); len(list) != 2 || list[0].(map[string]any)["clean"] != true {
		t.Fatalf("my submissions: %v", mine)
	}

	// 교사 API — 학생 토큰, 학생 기기 모두 막힌다
	if rec, _ := call(t, mux, "GET", "/api/submissions?setId="+step1.Set.ID, serverAddr, student, nil); rec.Code != 403 {
		t.Fatalf("학생 토큰으로 교사 API: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/api/submissions?setId="+step1.Set.ID, studentAddr, teacher, nil); rec.Code != 403 {
		t.Fatalf("학생 기기에서 교사 토큰: %d", rec.Code)
	}
	_, all := call(t, mux, "GET", "/api/submissions?setId="+step1.Set.ID, serverAddr, teacher, nil)
	first := all["submissions"].([]any)[0].(map[string]any)
	id := first["id"].(string)
	if first["name"] != "홍길동" || first["cls"] != float64(4) || first["sheet"] != nil {
		t.Fatalf("교사 목록: %v", first)
	}
	_, detail := call(t, mux, "GET", "/api/submissions/"+id, serverAddr, teacher, nil)
	if detail["sheet"] == nil || detail["result"] == nil {
		t.Fatalf("detail: %v", detail)
	}
	if rec, _ := call(t, mux, "GET", "/api/submissions/"+id+"/ink/front", serverAddr, teacher, nil); rec.Code != 200 || !bytes.HasPrefix(rec.Body.Bytes(), []byte("\x89PNG")) {
		t.Fatalf("ink: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "PATCH", "/api/submissions/"+id+"/review", serverAddr, teacher, map[string]string{"teacherNote": " 잘했어요 "}); rec.Code != 204 {
		t.Fatalf("review: %d", rec.Code)
	}
	_, mine = call(t, mux, "GET", "/api/my-submissions/"+step1.Set.ID, studentAddr, student, nil)
	if note := mine["submissions"].([]any)[0].(map[string]any)["teacherNote"]; note != "잘했어요" {
		t.Fatalf("학생이 본 한마디: %v", note)
	}

	// 엑셀
	if rec, _ := call(t, mux, "GET", "/api/local/results.csv", studentAddr, "", nil); rec.Code != 403 {
		t.Fatalf("학생 기기 CSV: %d", rec.Code)
	}
	rec, _ = call(t, mux, "GET", "/api/local/results.csv", serverAddr, "", nil)
	csv := rec.Body.String()
	if !strings.HasPrefix(csv, "\xef\xbb\xbf학번") || !strings.Contains(csv, "10407,4,7,홍길동,1,") || !strings.Contains(csv, "잘했어요") {
		t.Fatalf("csv:\n%s", csv)
	}

	// 나가면 토큰이 없어진다
	call(t, mux, "POST", "/api/local/leave", studentAddr, student, nil)
	if rec, _ := call(t, mux, "GET", "/api/me", studentAddr, student, nil); rec.Code != 401 {
		t.Fatalf("나간 뒤: %d", rec.Code)
	}
}

// 예전 체험판(Node) local-data 폴더를 그대로 열 수 있다
func TestOpensOldNodeData(t *testing.T) {
	dir := t.TempDir()
	old := `{"nextId": 3, "items": [{"studentId":"10401","name":"가","cls":4,"number":1,"setId":"x","attempt":1,"submittedAt":"2026-12-02T05:00:00.000Z","right":null,"total":null,"issueCodes":[],"clean":true,"teacherNote":"","sheet":{"a":1},"result":{"issues":[]},"id":"2"}]}`
	_ = os.WriteFile(dir+"/submissions.json", []byte(old), 0o644)
	_ = os.WriteFile(dir+"/sessions.json", []byte(`{"pin":"0762","tokens":{"tok":{"role":"student","displayName":"10401가","createdAt":"x"}}}`), 0o644)
	s, err := openStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	if sub, ok := s.get("2"); !ok || string(sub.Sheet) != `{"a":1}` {
		t.Fatalf("old submission: %+v", sub)
	}
	if _, ok := s.session("tok"); !ok {
		t.Fatal("old session")
	}
	saved, _ := s.addSubmission(Submission{StudentID: "10401", SetID: "x"}, []byte("a"), []byte("b"))
	if saved.ID != "3" || saved.Attempt != 2 {
		t.Fatalf("next: %+v", saved)
	}
}
