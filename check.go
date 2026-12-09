package main

// 답안지 실수 점검 — src/shared/src/check.ts 를 그대로 옮긴 것.
// ⚠ check.ts 를 고치면 여기도 똑같이 고친다. build.sh 가 TS 결과(testdata/check-golden.json)를 새로 뽑고
//   go test 가 한 글자까지 같은지 비교한다.

import (
	"fmt"
	"slices"
	"strings"
)

type Identity struct {
	Grade  int `json:"grade"`
	Cls    int `json:"cls"`
	Number int `json:"number"`
}

// identityFromStudentID — `10401` → 1학년 4반 1번
func identityFromStudentID(id string) *Identity {
	if len(id) != 5 || strings.Trim(id, "0123456789") != "" {
		return nil
	}
	n := func(s string) int {
		v := 0
		for _, c := range s {
			v = v*10 + int(c-'0')
		}
		return v
	}
	return &Identity{Grade: n(id[:1]), Cls: n(id[1:3]), Number: n(id[3:])}
}

type SheetAnswers struct {
	Header       map[string]bool  `json:"header"`
	IDBoxes      map[string]bool  `json:"idBoxes"`
	IDMarks      map[string][]int `json:"idMarks"`
	IDFaint      map[string][]int `json:"idFaint"`
	Choices      [][]int          `json:"choices"`
	ChoicesFaint [][]int          `json:"choicesFaint"`
	EssayLines   []int            `json:"essayLines"`
	StrayInk     []string         `json:"strayInk"`
	Doodle       []string         `json:"doodle,omitempty"`
	// 답이 테두리 밖으로 넘어간 논술형 칸 번호 (예전 제출에는 없다)
	EssayOverflow []int `json:"essayOverflow,omitempty"`
	Corrections   int   `json:"corrections"`
}

type Issue struct {
	Code     string `json:"code"`
	Severity string `json:"severity"`
	Message  string `json:"message"`
	Where    string `json:"where,omitempty"`
}

type Score struct {
	Right int `json:"right"`
	Total int `json:"total"`
}

type QuestionResult struct {
	No     int   `json:"no"`
	Marked []int `json:"marked"`
	Answer *int  `json:"answer"`
	Right  *bool `json:"right"`
}

type CheckResult struct {
	Issues    []Issue          `json:"issues"`
	Score     *Score           `json:"score"`
	Questions []QuestionResult `json:"questions"`
}

var headerLayout = []struct{ key, label string }{
	{"semester", "학기"}, {"round", "차"}, {"grade", "학년"}, {"cls", "반"}, {"number", "번"}, {"name", "성명"}, {"subject", "과목명"},
}

var idLayout = []struct{ key, label string }{
	{"grade", "학년"}, {"clsTens", "반(십의 자리)"}, {"clsOnes", "반(일의 자리)"}, {"numTens", "번호(십의 자리)"}, {"numOnes", "번호(일의 자리)"},
}

// issueLabels — 실수 코드 → 교사 화면·엑셀에 쓰는 짧은 이름 (check.ts ISSUE_LABELS)
var issueLabels = map[string]string{
	"header_blank":    "인적 사항 빈칸",
	"id_box_blank":    "학번 네모 칸 안 씀",
	"id_mark_missing": "학번 마킹 빠짐",
	"id_tens_zero":    "십의 자리 0 안 칠함",
	"id_mark_double":  "학번 두 개 마킹",
	"id_mark_faint":   "학번 덜 칠함",
	"id_mark_wrong":   "학번 잘못 마킹",
	"choice_blank":    "선택형 안 칠함",
	"choice_faint":    "선택형 덜 칠함",
	"choice_double":   "선택형 두 개 마킹",
	"choice_extra":    "없는 번호에 마킹",
	"choice_shifted":  "밀려 쓰기",
	"essay_blank":     "논술형 빈칸",
	"essay_wrong_box": "논술형 다른 칸에 씀",
	"essay_extra":     "문제 없는 칸에 씀",
	"essay_parts":     "소문항 표기",
	"essay_items":     "가짓수 표기",
	"essay_other_box": "다른 칸에 이어/옮겨 쓰기",
	"essay_overflow":  "논술형 칸 넘어감",
	"stray_ink":       "선생님 칸에 씀",
	"doodle":          "답안지에 낙서",
	"correction_used": "수정테이프 사용",
	"all_clear":       "실수 없음",
}

func columnDigit(key string, id *Identity) (int, bool) {
	if id == nil {
		return 0, false
	}
	switch key {
	case "grade":
		return id.Grade, true
	case "clsTens":
		return id.Cls / 10, true
	case "clsOnes":
		return id.Cls % 10, true
	case "numTens":
		return id.Number / 10, true
	case "numOnes":
		return id.Number % 10, true
	}
	return 0, false
}

// checkSheet — identity 가 nil 이면 학번이 맞는지는 보지 않는다. key 가 nil 이면 점수·밀려 쓰기는 보지 않는다.
func checkSheet(set *PracticeSet, sheet *SheetAnswers, identity *Identity, key []int) CheckResult {
	issues := []Issue{}
	add := func(code, severity, message, where string) {
		issues = append(issues, Issue{code, severity, message, where})
	}

	// 1. 손으로 쓰는 칸
	for _, f := range headerLayout {
		if !sheet.Header[f.key] {
			add("header_blank", "error", fmt.Sprintf("'%s' 칸이 비어 있어요.", f.label), "header."+f.key)
		}
	}

	// 2. 학년·반·번호
	for _, col := range idLayout {
		marks := sheet.IDMarks[col.key]
		faint := sheet.IDFaint[col.key]
		where := "id." + col.key
		want, known := columnDigit(col.key, identity)

		if !sheet.IDBoxes[col.key] {
			add("id_box_blank", "warning", col.label+" 네모 칸에 숫자를 써 주세요.", where)
		}
		if len(marks) == 0 {
			if len(faint) > 0 {
				add("id_mark_faint", "error", col.label+"을(를) 덜 칠했어요. 칸을 꽉 채워 칠해야 기계가 읽어요.", where)
			} else if (col.key == "clsTens" || col.key == "numTens") && known && want == 0 {
				what := "번호"
				if col.key == "clsTens" {
					what = "반"
				}
				add("id_tens_zero", "error", what+"가 한 자리여도 십의 자리에 0을 칠해야 해요.", where)
			} else {
				add("id_mark_missing", "error", col.label+"을(를) 칠하지 않았어요.", where)
			}
			continue
		}
		if len(marks) > 1 {
			add("id_mark_double", "error", fmt.Sprintf("%s에 %d개를 칠했어요. 한 줄에 하나만 칠해요.", col.label, len(marks)), where)
			continue
		}
		if len(faint) > 0 {
			add("id_mark_faint", "warning", col.label+"의 다른 칸에도 펜 자국이 있어요. 두 개로 읽힐 수 있어요.", where)
		}
		if known && marks[0] != want {
			add("id_mark_wrong", "error", fmt.Sprintf("%s에 %d을(를) 칠했는데, %d이(가) 맞아요.", col.label, marks[0], want), where)
		}
	}

	// 3. 선택형
	count := len(set.Choices)
	questions := []QuestionResult{}
	right := 0
	for index, marks := range sheet.Choices {
		no := index + 1
		var faint []int
		if index < len(sheet.ChoicesFaint) {
			faint = sheet.ChoicesFaint[index]
		}
		where := fmt.Sprintf("choice.%d", no)
		if index >= count {
			if len(marks)+len(faint) > 0 {
				add("choice_extra", "warning", fmt.Sprintf("문제는 %d번까지인데 %d번에도 칠했어요. 문항 수보다 많은 번호에는 표시하지 않아요.", count, no), where)
			}
			continue
		}
		q := QuestionResult{No: no, Marked: append([]int{}, marks...)}
		if index < len(key) {
			answer := key[index]
			isRight := len(marks) == 1 && marks[0] == answer
			if isRight {
				right++
			}
			q.Answer, q.Right = &answer, &isRight
		}
		questions = append(questions, q)

		switch {
		case len(marks) == 0 && len(faint) > 0:
			add("choice_faint", "error", fmt.Sprintf("%d번을 덜 칠했어요. 체크(✓)·점·동그라미가 아니라 칸을 꽉 채워 칠해요.", no), where)
		case len(marks) == 0:
			add("choice_blank", "error", fmt.Sprintf("%d번을 칠하지 않았어요.", no), where)
		case len(marks) > 1:
			add("choice_double", "error", fmt.Sprintf("%d번에 %d개를 칠했어요. 두 개를 칠하면 틀린 것이 돼요.", no, len(marks)), where)
		case len(faint) > 0:
			add("choice_faint", "warning", fmt.Sprintf("%d번의 다른 칸에도 펜 자국이 있어요. 두 개로 읽힐 수 있어요.", no), where)
		}
	}

	if key != nil && count >= 5 {
		end := min(count+1, len(sheet.Choices))
		if from, offset, ok := findShift(sheet.Choices[:end], key[:min(count, len(key))]); ok {
			dir := "위로"
			if offset > 0 {
				dir = "아래로"
			}
			add("choice_shifted", "error",
				fmt.Sprintf("%d번부터 답을 한 칸씩 %s 밀려 쓴 것 같아요. 5문제마다 시험지 번호와 답안지 번호를 맞춰 봐요.", from, dir),
				fmt.Sprintf("choice.%d", from))
		}
	}

	// 4. 논술형
	lines := func(no int) int {
		if no-1 < len(sheet.EssayLines) && no >= 1 {
			return sheet.EssayLines[no-1]
		}
		return 0
	}
	asked := map[int]bool{}
	planned := map[int]bool{}
	for _, e := range set.Essays {
		asked[e.No] = true
		if e.OtherBox != nil {
			planned[e.OtherBox.No] = true
		}
	}
	type box struct{ no, n int }
	spare := []box{}
	for i, n := range sheet.EssayLines {
		if !asked[i+1] && !planned[i+1] && n > 0 {
			spare = append(spare, box{i + 1, n})
		}
	}
	for _, essay := range set.Essays {
		if other := essay.OtherBox; other != nil {
			what := "옮겨 쓰는"
			if other.How == "continue" {
				what = "이어 쓰는"
			}
			switch {
			case lines(other.No) == 0:
				add("essay_other_box", "warning",
					fmt.Sprintf("이번 연습은 논술형 %d번 답을 %d번 칸에 %s 거예요. %d번 칸이 비어 있어요.", essay.No, other.No, what, other.No),
					fmt.Sprintf("essay.%d", other.No))
			case lines(essay.No) == 0:
				msg := fmt.Sprintf("%d번 칸에 크게 X를 하고 '%d번 칸에 씀'을 써야 해요. 빈칸으로 두면 답을 안 쓴 것으로 보일 수 있어요.", essay.No, other.No)
				if other.How == "continue" {
					msg = fmt.Sprintf("%d번 칸 끝에 '→ %d번 칸에 계속'을 써야 답이 이어지는 줄 알 수 있어요.", essay.No, other.No)
				}
				add("essay_other_box", "warning", msg, fmt.Sprintf("essay.%d", essay.No))
			default:
				msg := fmt.Sprintf("%d번 칸에 옮겨 썼어요. %d번 칸에 크게 X와 '%d번 칸에 씀', %d번 칸 맨 앞에 '%d번 답)'을 썼는지 확인해요.", other.No, essay.No, other.No, other.No, essay.No)
				if other.How == "continue" {
					msg = fmt.Sprintf("%d번 칸에 이어 썼어요. %d번 칸 끝에 '→ %d번 칸에 계속', %d번 칸 맨 앞에 '%d번 이어서)'를 썼는지 확인해요.", other.No, essay.No, other.No, other.No, essay.No)
				}
				add("essay_other_box", "info", msg, fmt.Sprintf("essay.%d", other.No))
			}
			continue
		}
		if lines(essay.No) == 0 {
			if len(spare) > 0 {
				elsewhere := spare[0]
				spare = spare[1:]
				add("essay_wrong_box", "error",
					fmt.Sprintf("논술형 %d번 칸이 비어 있고 %d번 칸에 썼어요. 답은 번호가 같은 칸에 써요. 많이 틀려서 옮겨 쓴 것이라면 %d번 칸에 크게 X를 하고 '%d번 칸에 씀'을 써야 해요.", essay.No, elsewhere.no, essay.No, elsewhere.no),
					fmt.Sprintf("essay.%d", elsewhere.no))
			} else {
				add("essay_blank", "error", fmt.Sprintf("논술형 %d번 칸이 비어 있어요.", essay.No), fmt.Sprintf("essay.%d", essay.No))
			}
			continue
		}
		if len(essay.Parts) > 1 && lines(essay.No) < len(essay.Parts) {
			labels := make([]string, len(essay.Parts))
			for i, p := range essay.Parts {
				labels[i] = p.Label + "."
			}
			add("essay_parts", "info",
				fmt.Sprintf("논술형 %d번은 소문항이 %d개예요. %s를 쓰고 줄을 나눠 답했는지 확인해요.", essay.No, len(essay.Parts), strings.Join(labels, ", ")),
				fmt.Sprintf("essay.%d", essay.No))
		}
		if essay.Items > 0 && lines(essay.No) != essay.Items {
			add("essay_items", "info",
				fmt.Sprintf("논술형 %d번은 %d가지만 쓰는 문제예요. '∘'를 붙여 한 줄에 하나씩, %d가지만 썼는지 확인해요. (기계가 센 줄 수: %d줄)", essay.No, essay.Items, essay.Items, lines(essay.No)),
				fmt.Sprintf("essay.%d", essay.No))
		}
	}
	for _, extra := range spare {
		add("essay_extra", "warning",
			fmt.Sprintf("논술형 %d번은 문제가 없는 칸이에요. 다른 문제 답을 이어 쓰거나 옮겨 쓴 것이라면, 이 칸 맨 앞에 '○번 이어서)' 또는 '○번 답)'을 쓰고 원래 칸에도 표시해요.", extra.no),
			fmt.Sprintf("essay.%d", extra.no))
	}

	for _, no := range sheet.EssayOverflow {
		add("essay_overflow", "info", // 표시를 했는지는 기계가 못 읽으므로 안내만
			fmt.Sprintf("논술형 %[1]d번 답이 칸 테두리 밖으로 넘어갔어요. 답이 길거나 실수 때문에 양식대로 쓰기 어려우면 바꿔 써도 괜찮아요. 다만 채점하는 선생님이 몇 번 답인지 알 수 있게 번호와 답을 이어 줘요. 칸 밖으로 넘기기보다 칸 끝에 '→ ○번 칸에 계속'을 쓰고, 문제가 없는 빈 칸 앞에 '%[1]d번 이어서)'를 쓰고 이어 쓰면 가장 분명해요.", no),
			fmt.Sprintf("essay.%d", no))
	}

	// 5. 쓰면 안 되는 곳
	for _, spot := range sheet.StrayInk {
		add("stray_ink", "warning", fmt.Sprintf("'%s'은(는) 선생님이 쓰는 곳이에요. 펜 자국을 남기지 않아요.", spot), "")
	}
	for _, side := range sheet.Doodle {
		face := "뒷면"
		if side == "front" {
			face = "앞면"
		}
		add("doodle", "warning", fmt.Sprintf("답안지 %s의 빈 곳에 펜 자국(낙서)이 있어요. 답안지에는 답 말고 아무것도 쓰지 않아요. 기계가 잘못 읽을 수 있어요.", face), "")
	}

	// 6. 고친 흔적
	if sheet.Corrections > 0 {
		add("correction_used", "info", fmt.Sprintf("답을 %d번 고쳤어요. 수정테이프 자국 위에 잉크가 남지 않았는지, 고친 답을 꽉 채워 칠했는지 확인해요.", sheet.Corrections), "")
	}

	if !slices.ContainsFunc(issues, func(i Issue) bool { return i.Severity != "info" }) {
		add("all_clear", "info", "실수 없이 답안지를 잘 썼어요!", "")
	}

	var score *Score
	if key != nil {
		score = &Score{Right: right, Total: count}
	}
	return CheckResult{Issues: issues, Score: score, Questions: questions}
}

// findShift — 한 칸 밀려 쓰기 찾기 (check.ts findShift 와 같다). offset 1 = 아래로 밀림.
func findShift(marks [][]int, key []int) (from, offset int, ok bool) {
	single := func(i int) int {
		if i >= 0 && i < len(marks) && len(marks[i]) == 1 {
			return marks[i][0]
		}
		return -1
	}
	for f := 0; f < len(key)-3; f++ {
		for _, off := range []int{1, -1} {
			shifted, direct, compared := 0, 0, 0
			for i := f; i < len(key); i++ {
				if i+off < 0 {
					continue
				}
				compared++
				if single(i+off) == key[i] {
					shifted++
				}
				if single(i) == key[i] {
					direct++
				}
			}
			if shifted >= 4 && float64(shifted) >= float64(compared)*0.75 && shifted > direct+2 {
				start := f
				for start < len(key) && !(single(start+off) == key[start] && single(start) != key[start]) {
					start++
				}
				if start >= len(key) {
					start = f
				}
				return start + 1, off, true
			}
		}
	}
	return 0, 0, false
}
