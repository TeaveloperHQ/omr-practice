package main

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestDefaultLayoutValid(t *testing.T) {
	b, err := os.ReadFile("testdata/default-layout.json")
	if err != nil {
		t.Fatal(err)
	}
	if err := validLayout(b); err != nil {
		t.Fatalf("기본 좌표가 Go 검사를 통과하지 못함: %v", err)
	}
	var l map[string]any
	_ = json.Unmarshal(b, &l)
	l["essay"] = l["essay"].([]any)[:6]
	broken, _ := json.Marshal(l)
	if validLayout(broken) == nil {
		t.Fatal("논술 칸이 6개인 좌표를 받아들임")
	}
	if validLayout([]byte("{")) == nil {
		t.Fatal("깨진 JSON 을 받아들임")
	}
}

func TestSheetSettings(t *testing.T) {
	mux, _ := testServer(t)
	student := join(t, mux, studentAddr, map[string]string{"role": "student", "studentId": "10407", "name": "가"})
	teacher := join(t, mux, serverAddr, map[string]string{"role": "teacher", "name": "선생님"})

	// 처음: 기본 답안지, 학교 이름 없음
	rec, info := call(t, mux, "GET", "/api/local/sheet", studentAddr, "", nil)
	if rec.Code != 200 || info["school"] != "" || info["front"] != "/omr/front.jpg" || info["layout"] != nil {
		t.Fatalf("처음 설정: %d %v", rec.Code, info)
	}
	if rec, _ := call(t, mux, "GET", "/omr/front.jpg", studentAddr, "", nil); !strings.Contains(rec.Body.String(), "default-front") {
		t.Fatalf("기본 앞면이 아님: %q", rec.Body)
	}

	// 학생·다른 PC 는 못 바꾼다
	if rec, _ := call(t, mux, "PUT", "/api/local/sheet", studentAddr, student, map[string]string{"school": "가"}); rec.Code != 403 {
		t.Fatalf("학생이 학교 이름을 바꿈: %d", rec.Code)
	}

	// 교사: 학교 이름 · 앞면 그림 · 좌표
	if rec, out := call(t, mux, "PUT", "/api/local/sheet", serverAddr, teacher, map[string]string{"school": " 새빛중학교 "}); rec.Code != 204 {
		t.Fatalf("학교 이름: %d %v", rec.Code, out)
	}
	if rec, _ := call(t, mux, "PUT", "/api/local/sheet", serverAddr, teacher, map[string]string{"school": strings.Repeat("가", 31)}); rec.Code != 400 {
		t.Fatalf("긴 학교 이름: %d", rec.Code)
	}
	png := []byte("\x89PNG\r\n\x1a\n our-front")
	if rec, out := call(t, mux, "PUT", "/api/local/sheet/front", serverAddr, teacher, png); rec.Code != 204 {
		t.Fatalf("앞면 올리기: %d %v", rec.Code, out)
	}
	if rec, _ := call(t, mux, "PUT", "/api/local/sheet/back", serverAddr, teacher, []byte("not an image")); rec.Code != 400 {
		t.Fatalf("그림 아닌 것: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "PUT", "/api/local/sheet/layout", serverAddr, teacher, []byte(`{"base":{}}`)); rec.Code != 400 {
		t.Fatalf("틀린 좌표: %d", rec.Code)
	}
	layout, _ := os.ReadFile("testdata/default-layout.json")
	if rec, out := call(t, mux, "PUT", "/api/local/sheet/layout", serverAddr, teacher, layout); rec.Code != 204 {
		t.Fatalf("좌표 올리기: %d %v", rec.Code, out)
	}

	_, info = call(t, mux, "GET", "/api/local/sheet", studentAddr, "", nil)
	custom := info["custom"].(map[string]any)
	if info["school"] != "새빛중학교" || !strings.HasPrefix(info["front"].(string), "/omr/front.jpg?v=") || info["back"] != "/omr/back.jpg" ||
		custom["front"] != true || custom["back"] != false || custom["layout"] != true || info["layout"] == nil {
		t.Fatalf("바꾼 뒤 설정: %v", info)
	}
	rec, _ = call(t, mux, "GET", "/omr/front.jpg?v=1", studentAddr, "", nil)
	if !strings.Contains(rec.Body.String(), "our-front") || rec.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("올린 앞면이 아님: %q %s", rec.Body, rec.Header().Get("Content-Type"))
	}

	// 기본으로
	if rec, _ := call(t, mux, "DELETE", "/api/local/sheet/front", serverAddr, teacher, nil); rec.Code != 204 {
		t.Fatalf("앞면 지우기: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "DELETE", "/api/local/sheet/layout", serverAddr, teacher, nil); rec.Code != 204 {
		t.Fatalf("좌표 지우기: %d", rec.Code)
	}
	if rec, _ := call(t, mux, "GET", "/omr/front.jpg", studentAddr, "", nil); !strings.Contains(rec.Body.String(), "default-front") {
		t.Fatalf("기본 앞면으로 돌아가지 않음: %q", rec.Body)
	}
	_, info = call(t, mux, "GET", "/api/local/sheet", studentAddr, "", nil)
	if info["layout"] != nil || info["school"] != "새빛중학교" {
		t.Fatalf("지운 뒤 설정: %v", info)
	}
}
