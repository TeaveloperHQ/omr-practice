package main

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

// TS checkSheet(src/shared/src/check.ts) 결과와 Go checkSheet 결과가 한 글자까지 같은지.
// testdata/check-golden.json 은 build.sh(scripts/export-lan.ts)가 만든다.
func TestCheckMatchesTypeScript(t *testing.T) {
	sets, err := loadSets(os.DirFS("assets"))
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile("testdata/check-golden.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		SetID    string          `json:"setId"`
		Identity *Identity       `json:"identity"`
		Sheet    SheetAnswers    `json:"sheet"`
		Key      []int           `json:"key"`
		Expected json.RawMessage `json:"expected"`
	}
	if err := json.Unmarshal(b, &cases); err != nil {
		t.Fatal(err)
	}
	if len(cases) < 100 {
		t.Fatalf("비교할 답안지가 너무 적다: %d", len(cases))
	}
	for i, c := range cases {
		entry := findSet(sets, c.SetID)
		if entry == nil {
			t.Fatalf("case %d: 없는 세트 %s", i, c.SetID)
		}
		got, _ := json.Marshal(checkSheet(&entry.Set, &c.Sheet, c.Identity, c.Key))
		var a, e any
		_ = json.Unmarshal(got, &a)
		_ = json.Unmarshal(c.Expected, &e)
		if !reflect.DeepEqual(a, e) {
			t.Fatalf("case %d (%s) 다름\n  go: %s\n  ts: %s", i, c.SetID, got, c.Expected)
		}
	}
}

func TestIdentity(t *testing.T) {
	if id := identityFromStudentID("10407"); id == nil || *id != (Identity{1, 4, 7}) {
		t.Fatalf("got %+v", id)
	}
	for _, bad := range []string{"1040", "1040a", "104077", ""} {
		if identityFromStudentID(bad) != nil {
			t.Fatalf("%q 은 학번이 아니다", bad)
		}
	}
}
