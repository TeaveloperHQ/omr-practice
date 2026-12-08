package main

// 연습 세트 — assets/sets.json (원본: src/api/src/practice/sets.ts, scripts/export-lan.ts 가 뽑는다).
// 학생 화면에는 set 만 보내고 정답(key)은 서버에만 둔다.

import (
	"encoding/json"
	"fmt"
	"io/fs"
)

type EssayQuestion struct {
	No    int `json:"no"`
	Items int `json:"items"`
	Parts []struct {
		Label string `json:"label"`
	} `json:"parts"`
	OtherBox *struct {
		No  int    `json:"no"`
		How string `json:"how"`
	} `json:"otherBox"`
}

// PracticeSet — 점검에 필요한 것만 읽는다. 화면에는 Raw 를 그대로 보낸다.
type PracticeSet struct {
	ID      string            `json:"id"`
	Step    int               `json:"step"`
	Title   string            `json:"title"`
	Choices []json.RawMessage `json:"choices"`
	Essays  []EssayQuestion   `json:"essays"`
	Raw     json.RawMessage   `json:"-"`
}

type setEntry struct {
	Set PracticeSet
	Key []int
}

func loadSets(assets fs.FS) ([]setEntry, error) {
	b, err := fs.ReadFile(assets, "sets.json")
	if err != nil {
		return nil, err
	}
	var raw []struct {
		Set json.RawMessage `json:"set"`
		Key struct {
			SetID   string `json:"setId"`
			Answers []int  `json:"answers"`
		} `json:"key"`
	}
	if err := json.Unmarshal(b, &raw); err != nil {
		return nil, fmt.Errorf("sets.json: %w", err)
	}
	out := make([]setEntry, 0, len(raw))
	for _, r := range raw {
		var s PracticeSet
		if err := json.Unmarshal(r.Set, &s); err != nil {
			return nil, fmt.Errorf("sets.json: %w", err)
		}
		if r.Key.SetID != s.ID {
			return nil, fmt.Errorf("sets.json: %s 의 정답 짝이 맞지 않습니다", s.ID)
		}
		s.Raw = r.Set
		out = append(out, setEntry{s, r.Key.Answers})
	}
	return out, nil
}

func findSet(sets []setEntry, id string) *setEntry {
	for i := range sets {
		if sets[i].Set.ID == id {
			return &sets[i]
		}
	}
	return nil
}
