package main

// API — 화면(src/tab, React)이 Teams 판과 같은 주소로 부른다. 로그인만 다르다:
//   학생: 학번 5자리 + 이름 → 토큰.   교사: 이 PC(localhost)에서만 (빨대 축구 /host 와 같은 localOnly).

import (
	"bytes"
	"cmp"
	"encoding/base64"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	localTeamID = "00000000-0000-0000-0000-000000000000"
	maxBody     = 12_000_000
	maxInkBytes = 3_000_000
	choiceCount = 40
	essayCount  = 7
)

type App struct {
	store *Store
	sets  []setEntry
	info  func() map[string]any
	sheet *Sheet
}

type httpError struct {
	status int
	code   string
	msg    string
}

func (e *httpError) Error() string { return e.msg }

func fail(status int, code, msg string) error { return &httpError{status, code, msg} }

func badRequest(msg string) error { return fail(400, "invalid_request", msg) }

// handle — 오류를 {error, message} JSON 으로 (화면의 errorMessage 가 message 를 보여 준다)
func handle(fn func(w http.ResponseWriter, r *http.Request) error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := fn(w, r); err != nil {
			var he *httpError
			if !errors.As(err, &he) {
				logf("오류 %s %s: %v", r.Method, r.URL.Path, err)
				he = &httpError{500, "internal", "서버 오류가 발생했습니다."}
			}
			writeJSON(w, he.status, map[string]string{"error": he.code, "message": he.msg})
		}
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func readBody(r *http.Request, v any) error {
	r.Body = http.MaxBytesReader(nil, r.Body, maxBody)
	if err := json.NewDecoder(r.Body).Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			return fail(413, "too_large", "보낸 내용이 너무 큽니다.")
		}
		return badRequest("요청 내용이 올바르지 않습니다.")
	}
	return nil
}

func isLoopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func bearer(r *http.Request) string {
	h := r.Header.Get("Authorization")
	if len(h) > 7 && strings.EqualFold(h[:7], "bearer ") {
		return h[7:]
	}
	return ""
}

func (a *App) session(r *http.Request) (Session, error) {
	if s, ok := a.store.session(bearer(r)); ok {
		return s, nil
	}
	return Session{}, fail(401, "unauthorized", "다시 들어와 주세요.")
}

// teacher — 교사 화면은 서버를 켠 PC 에서만 (학생도 같은 와이파이에서 서버에 닿으므로)
func (a *App) teacher(r *http.Request) error {
	s, err := a.session(r)
	if err != nil {
		return err
	}
	if !isLoopback(r) {
		return fail(403, "forbidden", "교사 화면은 서버를 켠 선생님 PC에서만 열립니다.")
	}
	if s.Role != "teacher" {
		return fail(403, "forbidden", "이 기능을 사용할 권한이 없습니다.")
	}
	return nil
}

var studentIDPattern = regexp.MustCompile(`^\d{5}$`)
var spaces = regexp.MustCompile(`\s+`)

func (a *App) routes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/local/info", func(w http.ResponseWriter, r *http.Request) {
		info := a.info()
		info["onServer"] = isLoopback(r)
		writeJSON(w, 200, info)
	})

	mux.HandleFunc("POST /api/local/join", handle(func(w http.ResponseWriter, r *http.Request) error {
		var body struct {
			Role      string `json:"role"`
			StudentID string `json:"studentId"`
			Name      string `json:"name"`
		}
		if err := readBody(r, &body); err != nil {
			return err
		}
		name := strings.TrimSpace(body.Name)
		now := time.Now().UTC().Format("2006-01-02T15:04:05.000Z")
		var sess Session
		switch body.Role {
		case "student":
			if !studentIDPattern.MatchString(body.StudentID) {
				return badRequest("학번은 5자리 숫자예요. (예: 10401 = 1학년 4반 1번)")
			}
			if id := identityFromStudentID(body.StudentID); id.Grade < 1 || id.Cls < 1 || id.Number < 1 {
				return badRequest("학번은 학년 1자리 · 반 2자리 · 번호 2자리예요. (예: 10401)")
			}
			if name == "" {
				return badRequest("이름을 써 주세요.")
			}
			if utf8.RuneCountInString(name) > 20 {
				return badRequest("이름이 너무 깁니다.")
			}
			sess = Session{"student", body.StudentID + spaces.ReplaceAllString(name, ""), now}
		case "teacher":
			if !isLoopback(r) {
				return fail(403, "teacher_local_only", "교사 화면은 서버를 켠 선생님 PC에서만 열립니다.")
			}
			if name == "" || utf8.RuneCountInString(name) > 20 {
				name = "선생님"
			}
			if !strings.HasSuffix(name, "선생님") {
				name += " 선생님"
			}
			sess = Session{"teacher", name, now}
		default:
			return badRequest("입력을 확인해 주세요.")
		}
		token, err := a.store.newSession(sess)
		if err != nil {
			return err
		}
		writeJSON(w, 200, map[string]string{"token": token})
		return nil
	}))

	mux.HandleFunc("POST /api/local/leave", func(w http.ResponseWriter, r *http.Request) {
		a.store.endSession(bearer(r))
		w.WriteHeader(204)
	})

	mux.HandleFunc("GET /api/me", handle(func(w http.ResponseWriter, r *http.Request) error {
		s, err := a.session(r)
		if err != nil {
			return err
		}
		var studentID any
		if s.Role == "student" && len(s.DisplayName) >= 5 {
			studentID = s.DisplayName[:5]
		}
		writeJSON(w, 200, map[string]any{"role": s.Role, "displayName": s.DisplayName, "teamId": localTeamID, "studentId": studentID})
		return nil
	}))

	mux.HandleFunc("GET /api/sets", handle(func(w http.ResponseWriter, r *http.Request) error {
		if _, err := a.session(r); err != nil {
			return err
		}
		list := make([]json.RawMessage, len(a.sets))
		for i, e := range a.sets {
			list[i] = e.Set.Raw
		}
		writeJSON(w, 200, map[string]any{"sets": list})
		return nil
	}))

	mux.HandleFunc("POST /api/my-submissions", handle(a.submit))

	mux.HandleFunc("GET /api/my-submissions/{setId}", handle(func(w http.ResponseWriter, r *http.Request) error {
		s, err := a.session(r)
		if err != nil {
			return err
		}
		setID := r.PathValue("setId")
		if findSet(a.sets, setID) == nil {
			return fail(404, "not_found", "연습 세트을(를) 찾을 수 없습니다.")
		}
		id := studentIDOf(s)
		list := a.store.list(func(x Submission) bool { return x.SetID == setID && x.StudentID == id })
		slices.SortStableFunc(list, func(x, y Submission) int { return x.Attempt - y.Attempt })
		writeJSON(w, 200, map[string]any{"submissions": list})
		return nil
	}))

	mux.HandleFunc("GET /api/submissions", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		setID := r.URL.Query().Get("setId")
		if findSet(a.sets, setID) == nil {
			return fail(404, "not_found", "연습 세트을(를) 찾을 수 없습니다.")
		}
		list := a.store.list(func(x Submission) bool { return x.SetID == setID })
		slices.SortStableFunc(list, func(x, y Submission) int {
			return cmp.Or(x.Cls-y.Cls, x.Number-y.Number, x.Attempt-y.Attempt)
		})
		writeJSON(w, 200, map[string]any{"submissions": list})
		return nil
	}))

	mux.HandleFunc("GET /api/submissions/{id}", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		sub, ok := a.store.get(r.PathValue("id"))
		if !ok {
			return fail(404, "not_found", "제출을(를) 찾을 수 없습니다.")
		}
		writeJSON(w, 200, map[string]any{"summary": sub.summary(), "sheet": sub.Sheet, "result": sub.Result})
		return nil
	}))

	mux.HandleFunc("GET /api/submissions/{id}/ink/{side}", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		side := r.PathValue("side")
		sub, ok := a.store.get(r.PathValue("id"))
		if !ok || (side != "front" && side != "back") {
			return fail(404, "not_found", "제출을(를) 찾을 수 없습니다.")
		}
		png, err := a.store.ink(sub, side)
		if err != nil {
			return fail(404, "not_found", "답안지 그림을(를) 찾을 수 없습니다.")
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("Cache-Control", "private, max-age=600")
		_, _ = w.Write(png)
		return nil
	}))

	mux.HandleFunc("PATCH /api/submissions/{id}/review", handle(func(w http.ResponseWriter, r *http.Request) error {
		if err := a.teacher(r); err != nil {
			return err
		}
		var body struct {
			TeacherNote *string `json:"teacherNote"`
		}
		if err := readBody(r, &body); err != nil {
			return err
		}
		if body.TeacherNote == nil || utf8.RuneCountInString(*body.TeacherNote) > 500 {
			return badRequest("한마디는 500자까지예요.")
		}
		if !a.store.setTeacherNote(r.PathValue("id"), strings.TrimSpace(*body.TeacherNote)) {
			return fail(404, "not_found", "제출을(를) 찾을 수 없습니다.")
		}
		w.WriteHeader(204)
		return nil
	}))

	mux.HandleFunc("GET /api/local/results.csv", handle(func(w http.ResponseWriter, r *http.Request) error {
		if !isLoopback(r) {
			return fail(403, "forbidden", "교사 화면은 서버를 켠 선생님 PC에서만 열립니다.")
		}
		name := "OMR연습-" + time.Now().Format("2006-01-02") + ".csv"
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+urlPathEscape(name))
		_, _ = w.Write(a.resultsCSV())
		return nil
	}))
}

func studentIDOf(s Session) string {
	if s.Role == "student" && len(s.DisplayName) >= 5 {
		return s.DisplayName[:5]
	}
	return ""
}

// ---------- 제출 ----------

var headerKeys = []string{"semester", "round", "grade", "cls", "number", "name", "subject"}
var idKeys = []string{"grade", "clsTens", "clsOnes", "numTens", "numOnes"}

// validateSheet — src/api/src/http/schemas.ts submitSchema 와 같은 검사
func validateSheet(s *SheetAnswers) error {
	bad := badRequest("답안지 내용이 올바르지 않습니다.")
	if len(s.Header) != len(headerKeys) || len(s.IDBoxes) != len(idKeys) || len(s.IDMarks) != len(idKeys) || len(s.IDFaint) != len(idKeys) {
		return bad
	}
	for _, k := range headerKeys {
		if _, ok := s.Header[k]; !ok {
			return bad
		}
	}
	inRange := func(list []int, lo, hi, maxLen int) bool {
		if list == nil || len(list) > maxLen {
			return false
		}
		for _, v := range list {
			if v < lo || v > hi {
				return false
			}
		}
		return true
	}
	for _, k := range idKeys {
		_, box := s.IDBoxes[k]
		if !box || !inRange(s.IDMarks[k], 0, 9, 10) || !inRange(s.IDFaint[k], 0, 9, 10) {
			return bad
		}
	}
	if len(s.Choices) != choiceCount || len(s.ChoicesFaint) != choiceCount || len(s.EssayLines) != essayCount {
		return bad
	}
	for i := range choiceCount {
		if !inRange(s.Choices[i], 1, 5, 5) || !inRange(s.ChoicesFaint[i], 1, 5, 5) {
			return bad
		}
	}
	if !inRange(s.EssayLines, 0, 100, essayCount) || s.StrayInk == nil || len(s.StrayInk) > 20 || len(s.Doodle) > 2 {
		return bad
	}
	for _, spot := range s.StrayInk {
		if utf8.RuneCountInString(spot) > 40 {
			return bad
		}
	}
	for _, side := range s.Doodle {
		if side != "front" && side != "back" {
			return bad
		}
	}
	if len(s.EssayOverflow) > essayCount {
		return bad
	}
	for _, no := range s.EssayOverflow {
		if no < 1 || no > essayCount {
			return bad
		}
	}
	if s.Corrections < 0 || s.Corrections > 1000 {
		return bad
	}
	return nil
}

func decodePNG(b64 string) ([]byte, error) {
	b, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(b) > maxInkBytes || !bytes.HasPrefix(b, []byte{0x89, 'P', 'N', 'G'}) {
		return nil, fail(400, "invalid_ink", "답안지 그림이 올바르지 않습니다.")
	}
	return b, nil
}

func (a *App) submit(w http.ResponseWriter, r *http.Request) error {
	s, err := a.session(r)
	if err != nil {
		return err
	}
	studentID := studentIDOf(s)
	identity := identityFromStudentID(studentID)
	if identity == nil {
		return fail(400, "no_student_id", "학생으로 들어와야 답안지를 낼 수 있어요.")
	}
	var body struct {
		SetID string        `json:"setId"`
		Sheet *SheetAnswers `json:"sheet"`
		Ink   struct {
			Front string `json:"front"`
			Back  string `json:"back"`
		} `json:"ink"`
	}
	if err := readBody(r, &body); err != nil {
		return err
	}
	if body.Sheet == nil {
		return badRequest("답안지 내용이 올바르지 않습니다.")
	}
	if err := validateSheet(body.Sheet); err != nil {
		return err
	}
	entry := findSet(a.sets, body.SetID)
	if entry == nil {
		return fail(404, "not_found", "연습 세트을(를) 찾을 수 없습니다.")
	}
	front, err := decodePNG(body.Ink.Front)
	if err != nil {
		return err
	}
	back, err := decodePNG(body.Ink.Back)
	if err != nil {
		return err
	}

	result := checkSheet(&entry.Set, body.Sheet, identity, entry.Key)
	codes := []string{}
	clean := true
	for _, is := range result.Issues {
		if is.Severity != "info" {
			clean = false
			if !slices.Contains(codes, is.Code) {
				codes = append(codes, is.Code)
			}
		}
	}
	sheetJSON, _ := json.Marshal(body.Sheet)
	resultJSON, _ := json.Marshal(result)
	sub := Submission{
		StudentID:   studentID,
		Name:        strings.TrimSpace(s.DisplayName[5:]),
		Cls:         identity.Cls,
		Number:      identity.Number,
		SetID:       entry.Set.ID,
		SubmittedAt: time.Now().UTC().Format("2006-01-02T15:04:05.000Z"),
		IssueCodes:  codes,
		Clean:       clean,
		Sheet:       sheetJSON,
		Result:      resultJSON,
	}
	if result.Score != nil {
		sub.Right, sub.Total = &result.Score.Right, &result.Score.Total
	}
	saved, err := a.store.addSubmission(sub, front, back)
	if err != nil {
		return err
	}
	logf("제출 %s %s · %s %d번째 · %s", studentID, sub.Name, entry.Set.Title, saved.Attempt, map[bool]string{true: "실수 없음", false: strings.Join(codes, ",")}[clean])
	writeJSON(w, 201, map[string]any{"attempt": saved.Attempt, "result": result})
	return nil
}

// ---------- 엑셀(CSV) ----------

func (a *App) resultsCSV() []byte {
	title := map[string]string{}
	step := map[string]int{}
	for _, e := range a.sets {
		title[e.Set.ID], step[e.Set.ID] = e.Set.Title, e.Set.Step
	}
	list := a.store.list(func(Submission) bool { return true })
	slices.SortStableFunc(list, func(x, y Submission) int {
		return cmp.Or(x.Cls-y.Cls, x.Number-y.Number, step[x.SetID]-step[y.SetID], x.Attempt-y.Attempt)
	})
	var buf bytes.Buffer
	buf.Write([]byte{0xEF, 0xBB, 0xBF}) // UTF-8 BOM — 엑셀이 한글을 깨뜨리지 않게
	cw := csv.NewWriter(&buf)
	_ = cw.Write([]string{"학번", "반", "번호", "이름", "단계", "연습", "몇 번째", "제출 시각", "맞은 수", "문항 수", "실수 없음", "실수", "선생님 한마디"})
	num := func(p *int) string {
		if p == nil {
			return ""
		}
		return strconv.Itoa(*p)
	}
	for _, s := range list {
		labels := make([]string, len(s.IssueCodes))
		for i, c := range s.IssueCodes {
			labels[i] = cmp.Or(issueLabels[c], c)
		}
		at := s.SubmittedAt
		if t, err := time.Parse(time.RFC3339, s.SubmittedAt); err == nil {
			at = t.Local().Format("2006-01-02 15:04")
		}
		clean := ""
		if s.Clean {
			clean = "O"
		}
		_ = cw.Write([]string{
			s.StudentID, strconv.Itoa(s.Cls), strconv.Itoa(s.Number), s.Name,
			fmt.Sprint(step[s.SetID]), cmp.Or(title[s.SetID], s.SetID), strconv.Itoa(s.Attempt), at,
			num(s.Right), num(s.Total), clean, strings.Join(labels, ", "), s.TeacherNote,
		})
	}
	cw.Flush()
	return buf.Bytes()
}

func urlPathEscape(s string) string {
	const hexd = "0123456789ABCDEF"
	out := make([]byte, 0, len(s)*3)
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '.' || c == '_' {
			out = append(out, c)
		} else {
			out = append(out, '%', hexd[c>>4], hexd[c&15])
		}
	}
	return string(out)
}
