package main

// 저장 — exe 옆 omr-practice-data 폴더 (OMR_DATA 로 바꿀 수 있다).
//
//	submissions.json   제출 목록 (예전 체험판 local-data/submissions.json 과 같은 형식 — 폴더째 옮겨 쓸 수 있다)
//	ink/<세트>/<학번>/<id>-front.png   잉크 그림 (선생님이 답안지 위에 겹쳐 본다)
//	sessions.json      들어온 학생·교사 토큰
//
// 모든 읽기·쓰기는 한 잠금 안에서 한다. 한 반 30명이 한꺼번에 내도 파일 하나 쓰는 정도라 충분하다.

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"sync"
)

type Submission struct {
	ID          string          `json:"id"`
	StudentID   string          `json:"studentId"`
	Name        string          `json:"name"`
	Cls         int             `json:"cls"`
	Number      int             `json:"number"`
	SetID       string          `json:"setId"`
	Attempt     int             `json:"attempt"`
	SubmittedAt string          `json:"submittedAt"`
	Right       *int            `json:"right"`
	Total       *int            `json:"total"`
	IssueCodes  []string        `json:"issueCodes"`
	Clean       bool            `json:"clean"`
	TeacherNote string          `json:"teacherNote"`
	Sheet       json.RawMessage `json:"sheet,omitempty"`
	Result      json.RawMessage `json:"result,omitempty"`
}

// summary — 목록에는 답안지·점검 결과를 빼고 보낸다
func (s Submission) summary() Submission {
	s.Sheet, s.Result = nil, nil
	return s
}

type Session struct {
	Role        string `json:"role"` // student | teacher
	DisplayName string `json:"displayName"`
	CreatedAt   string `json:"createdAt"`
}

type Store struct {
	dir string
	mu  sync.Mutex
	db  struct {
		NextID int          `json:"nextId"`
		Items  []Submission `json:"items"`
	}
	sessions struct {
		Tokens map[string]Session `json:"tokens"`
	}
}

func openStore(dir string) (*Store, error) {
	s := &Store{dir: dir}
	s.db.NextID = 1
	s.sessions.Tokens = map[string]Session{}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	if err := readJSON(filepath.Join(dir, "submissions.json"), &s.db); err != nil {
		return nil, err
	}
	if s.db.Items == nil {
		s.db.Items = []Submission{}
	}
	if err := readJSON(filepath.Join(dir, "sessions.json"), &s.sessions); err != nil {
		return nil, err
	}
	if s.sessions.Tokens == nil {
		s.sessions.Tokens = map[string]Session{}
	}
	return s, nil
}

func readJSON(file string, v any) error {
	b, err := os.ReadFile(file)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(b, v)
}

func writeAtomic(file string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return err
	}
	tmp := file + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, file)
}

func (s *Store) saveDB() error {
	b, _ := json.MarshalIndent(s.db, "", " ")
	return writeAtomic(filepath.Join(s.dir, "submissions.json"), append(b, '\n'))
}

func (s *Store) saveSessions() error {
	b, _ := json.MarshalIndent(s.sessions, "", " ")
	return writeAtomic(filepath.Join(s.dir, "sessions.json"), append(b, '\n'))
}

// ---------- 로그인 ----------

func (s *Store) newSession(sess Session) (string, error) {
	buf := make([]byte, 18)
	_, _ = rand.Read(buf)
	token := base64.RawURLEncoding.EncodeToString(buf)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sessions.Tokens[token] = sess
	return token, s.saveSessions()
}

func (s *Store) session(token string) (Session, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	sess, ok := s.sessions.Tokens[token]
	return sess, ok
}

func (s *Store) endSession(token string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.sessions.Tokens[token]; ok {
		delete(s.sessions.Tokens, token)
		_ = s.saveSessions()
	}
}

// ---------- 제출 ----------

// addSubmission — 몇 번째 제출인지 세고 저장한 뒤 잉크 그림을 쓴다.
func (s *Store) addSubmission(sub Submission, front, back []byte) (Submission, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	attempt := 0
	for _, it := range s.db.Items {
		if it.SetID == sub.SetID && it.StudentID == sub.StudentID && it.Attempt > attempt {
			attempt = it.Attempt
		}
	}
	sub.Attempt = attempt + 1
	sub.ID = strconv.Itoa(s.db.NextID)
	s.db.NextID++
	s.db.Items = append(s.db.Items, sub)
	if err := s.saveDB(); err != nil {
		return sub, err
	}
	for side, png := range map[string][]byte{"front": front, "back": back} {
		if err := writeAtomic(s.inkPath(sub, side), png); err != nil {
			return sub, err
		}
	}
	return sub, nil
}

func (s *Store) inkPath(sub Submission, side string) string {
	return filepath.Join(s.dir, "ink", sub.SetID, sub.StudentID, sub.ID+"-"+side+".png")
}

// list — keep 이 true 인 제출의 요약
func (s *Store) list(keep func(Submission) bool) []Submission {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := []Submission{}
	for _, it := range s.db.Items {
		if keep(it) {
			out = append(out, it.summary())
		}
	}
	return out
}

func (s *Store) get(id string) (Submission, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, it := range s.db.Items {
		if it.ID == id {
			return it, true
		}
	}
	return Submission{}, false
}

func (s *Store) setTeacherNote(id, note string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.db.Items {
		if s.db.Items[i].ID == id {
			s.db.Items[i].TeacherNote = note
			return s.saveDB() == nil
		}
	}
	return false
}

func (s *Store) ink(sub Submission, side string) ([]byte, error) {
	return os.ReadFile(s.inkPath(sub, side))
}
