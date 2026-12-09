// 답안지 실수 점검 — 펜 잉크를 읽은 결과(SheetAnswers)를 보고, 1학년이 처음 OMR 을 쓸 때
// 자주 하는 실수를 쉬운 말로 알려 준다. 서버가 제출을 받을 때, 그리고 체험 화면에서 쓴다.
// 손글씨 내용(이름·숫자·논술)은 읽지 않는다 — 썼는지, 몇 줄인지만 본다. 내용은 선생님이 잉크 그림으로 본다.
import { HEADER_LAYOUT, ID_LAYOUT } from "./layout.js";
import type { CheckResultData, Identity, PracticeSet, SheetAnswers } from "./types.js";

export type IssueCode =
  | "header_blank" // 손으로 쓰는 칸이 비었다
  | "id_box_blank" // 마킹 위 네모 칸에 숫자를 안 썼다
  | "id_mark_missing" // 학년·반·번호 열을 안 칠했다
  | "id_tens_zero" // 한 자리 반·번호인데 십의 자리 0 을 안 칠했다
  | "id_mark_double" // 한 열에 두 개 이상 칠했다
  | "id_mark_faint" // 덜 칠했다 (판독기가 못 읽을 수 있다)
  | "id_mark_wrong" // 본인 학번과 다르게 칠했다
  | "choice_blank" // 선택형 문항을 안 칠했다
  | "choice_faint" // 선택형을 덜 칠했다 (체크·점·동그라미·반만 칠하기)
  | "choice_double" // 한 문항에 두 개 이상 칠했다
  | "choice_extra" // 없는 문항 번호에 칠했다
  | "choice_shifted" // 한 칸씩 밀려 쓴 것 같다
  | "essay_blank" // 논술형 답을 안 썼다
  | "essay_wrong_box" // 논술형 답을 다른 번호 칸에 썼다
  | "essay_extra" // 문제가 없는 논술형 칸에 썼다
  | "essay_parts" // 소문항(1-1, 1-2)을 줄을 나눠 쓰지 않은 것 같다
  | "essay_items" // 'N가지만'인데 줄 수가 N 과 다르다
  | "essay_other_box" // (연습) 다른 번호 칸에 이어 쓰기·옮겨 쓰기
  | "essay_overflow" // 논술형 답이 칸 테두리 밖으로 넘어갔다
  | "stray_ink" // 선생님 칸·검은 막대에 잉크가 묻었다
  | "doodle" // 답 쓰는 칸 밖(여백)에 낙서했다
  | "correction_used" // 수정테이프를 썼다
  | "all_clear"; // 실수 없음

export type Severity = "error" | "warning" | "info";

export interface Issue {
  code: IssueCode;
  severity: Severity;
  message: string;
  /** 화면에서 강조할 자리 (`header.name`, `id.numOnes`, `choice.3`, `essay.2`) */
  where?: string;
}

export interface CheckResult extends CheckResultData {
  issues: Issue[];
}

/** 실수 코드 → 교사 화면에 쓰는 짧은 이름 */
export const ISSUE_LABELS: Record<IssueCode, string> = {
  header_blank: "인적 사항 빈칸",
  id_box_blank: "학번 네모 칸 안 씀",
  id_mark_missing: "학번 마킹 빠짐",
  id_tens_zero: "십의 자리 0 안 칠함",
  id_mark_double: "학번 두 개 마킹",
  id_mark_faint: "학번 덜 칠함",
  id_mark_wrong: "학번 잘못 마킹",
  choice_blank: "선택형 안 칠함",
  choice_faint: "선택형 덜 칠함",
  choice_double: "선택형 두 개 마킹",
  choice_extra: "없는 번호에 마킹",
  choice_shifted: "밀려 쓰기",
  essay_blank: "논술형 빈칸",
  essay_wrong_box: "논술형 다른 칸에 씀",
  essay_extra: "문제 없는 칸에 씀",
  essay_parts: "소문항 표기",
  essay_items: "가짓수 표기",
  essay_other_box: "다른 칸에 이어/옮겨 쓰기",
  essay_overflow: "논술형 칸 넘어감",
  stray_ink: "선생님 칸에 씀",
  doodle: "답안지에 낙서",
  correction_used: "수정테이프 사용",
  all_clear: "실수 없음",
};

const COLUMN_DIGIT: Record<string, (id: Identity) => number> = {
  grade: (id) => id.grade,
  clsTens: (id) => Math.floor(id.cls / 10),
  clsOnes: (id) => id.cls % 10,
  numTens: (id) => Math.floor(id.number / 10),
  numOnes: (id) => id.number % 10,
};

/**
 * @param identity 본인 학년·반·번호 (Teams 표시 이름에서). 모르면 null — 학번 맞는지는 보지 않는다
 * @param key 정답 [문항-1]. 없으면 점수·밀려 쓰기는 보지 않는다
 */
export function checkSheet(set: PracticeSet, sheet: SheetAnswers, identity: Identity | null, key?: readonly number[]): CheckResult {
  const issues: Issue[] = [];
  const add = (code: IssueCode, severity: Severity, message: string, where?: string) =>
    issues.push({ code, severity, message, ...(where ? { where } : {}) });

  // 1. 손으로 쓰는 칸
  for (const field of HEADER_LAYOUT) {
    if (!sheet.header[field.key]) add("header_blank", "error", `'${field.label}' 칸이 비어 있어요.`, `header.${field.key}`);
  }

  // 2. 학년·반·번호 — 네모 칸에 숫자 쓰기, 그 아래 마킹
  for (const column of ID_LAYOUT) {
    const marks = sheet.idMarks[column.key] ?? [];
    const faint = sheet.idFaint[column.key] ?? [];
    const where = `id.${column.key}`;
    const want = identity ? COLUMN_DIGIT[column.key]?.(identity) : undefined;

    if (!sheet.idBoxes[column.key]) add("id_box_blank", "warning", `${column.label} 네모 칸에 숫자를 써 주세요.`, where);

    if (marks.length === 0) {
      if (faint.length > 0) {
        add("id_mark_faint", "error", `${column.label}을(를) 덜 칠했어요. 칸을 꽉 채워 칠해야 기계가 읽어요.`, where);
      } else if ((column.key === "clsTens" || column.key === "numTens") && want === 0) {
        const what = column.key === "clsTens" ? "반" : "번호";
        add("id_tens_zero", "error", `${what}가 한 자리여도 십의 자리에 0을 칠해야 해요.`, where);
      } else {
        add("id_mark_missing", "error", `${column.label}을(를) 칠하지 않았어요.`, where);
      }
      continue;
    }
    if (marks.length > 1) {
      add("id_mark_double", "error", `${column.label}에 ${marks.length}개를 칠했어요. 한 줄에 하나만 칠해요.`, where);
      continue;
    }
    if (faint.length > 0) {
      add("id_mark_faint", "warning", `${column.label}의 다른 칸에도 펜 자국이 있어요. 두 개로 읽힐 수 있어요.`, where);
    }
    const mark = marks[0] as number;
    if (want !== undefined && mark !== want) {
      add("id_mark_wrong", "error", `${column.label}에 ${mark}을(를) 칠했는데, ${want}이(가) 맞아요.`, where);
    }
  }

  // 3. 선택형
  const count = set.choices.length;
  const questions: CheckResult["questions"] = [];
  let right = 0;
  sheet.choices.forEach((marks, index) => {
    const no = index + 1;
    const faint = sheet.choicesFaint[index] ?? [];
    if (index >= count) {
      if (marks.length + faint.length > 0) add("choice_extra", "warning", `문제는 ${count}번까지인데 ${no}번에도 칠했어요. 문항 수보다 많은 번호에는 표시하지 않아요.`, `choice.${no}`);
      return;
    }
    const answer = key?.[index] ?? null;
    const isRight = answer === null ? null : marks.length === 1 && marks[0] === answer;
    if (isRight) right++;
    questions.push({ no, marked: [...marks], answer, right: isRight });

    if (marks.length === 0 && faint.length > 0) {
      add("choice_faint", "error", `${no}번을 덜 칠했어요. 체크(✓)·점·동그라미가 아니라 칸을 꽉 채워 칠해요.`, `choice.${no}`);
    } else if (marks.length === 0) {
      add("choice_blank", "error", `${no}번을 칠하지 않았어요.`, `choice.${no}`);
    } else if (marks.length > 1) {
      add("choice_double", "error", `${no}번에 ${marks.length}개를 칠했어요. 두 개를 칠하면 틀린 것이 돼요.`, `choice.${no}`);
    } else if (faint.length > 0) {
      add("choice_faint", "warning", `${no}번의 다른 칸에도 펜 자국이 있어요. 두 개로 읽힐 수 있어요.`, `choice.${no}`);
    }
  });

  if (key && count >= 5) {
    const shift = findShift(sheet.choices.slice(0, count + 1), key.slice(0, count));
    if (shift) {
      add(
        "choice_shifted",
        "error",
        `${shift.from}번부터 답을 한 칸씩 ${shift.offset > 0 ? "아래로" : "위로"} 밀려 쓴 것 같아요. 5문제마다 시험지 번호와 답안지 번호를 맞춰 봐요.`,
        `choice.${shift.from}`,
      );
    }
  }

  // 4. 논술형 — 번호가 같은 칸에, 소문항·가짓수는 줄을 나눠서.
  //    칸이 모자라거나 많이 틀렸으면 문제 없는 빈 번호 칸에 이어 쓰거나 옮겨 쓸 수 있다 (머리말을 붙여서).
  const lines = (no: number) => sheet.essayLines[no - 1] ?? 0;
  const asked = new Set(set.essays.map((e) => e.no));
  const planned = new Set(set.essays.flatMap((e) => (e.otherBox ? [e.otherBox.no] : [])));
  const spare = sheet.essayLines.map((n, i) => ({ no: i + 1, n })).filter((e) => !asked.has(e.no) && !planned.has(e.no) && e.n > 0);
  for (const essay of set.essays) {
    const other = essay.otherBox;
    if (other) {
      const what = other.how === "continue" ? "이어 쓰는" : "옮겨 쓰는";
      if (lines(other.no) === 0) {
        add("essay_other_box", "warning", `이번 연습은 논술형 ${essay.no}번 답을 ${other.no}번 칸에 ${what} 거예요. ${other.no}번 칸이 비어 있어요.`, `essay.${other.no}`);
      } else if (lines(essay.no) === 0) {
        add(
          "essay_other_box",
          "warning",
          other.how === "continue"
            ? `${essay.no}번 칸 끝에 '→ ${other.no}번 칸에 계속'을 써야 답이 이어지는 줄 알 수 있어요.`
            : `${essay.no}번 칸에 크게 X를 하고 '${other.no}번 칸에 씀'을 써야 해요. 빈칸으로 두면 답을 안 쓴 것으로 보일 수 있어요.`,
          `essay.${essay.no}`,
        );
      } else {
        add(
          "essay_other_box",
          "info",
          other.how === "continue"
            ? `${other.no}번 칸에 이어 썼어요. ${essay.no}번 칸 끝에 '→ ${other.no}번 칸에 계속', ${other.no}번 칸 맨 앞에 '${essay.no}번 이어서)'를 썼는지 확인해요.`
            : `${other.no}번 칸에 옮겨 썼어요. ${essay.no}번 칸에 크게 X와 '${other.no}번 칸에 씀', ${other.no}번 칸 맨 앞에 '${essay.no}번 답)'을 썼는지 확인해요.`,
          `essay.${other.no}`,
        );
      }
      continue; // 답이 두 칸에 나뉘므로 줄 수(소문항·가짓수)는 보지 않는다
    }
    if (lines(essay.no) === 0) {
      const elsewhere = spare.shift();
      if (elsewhere) {
        add(
          "essay_wrong_box",
          "error",
          `논술형 ${essay.no}번 칸이 비어 있고 ${elsewhere.no}번 칸에 썼어요. 답은 번호가 같은 칸에 써요. 많이 틀려서 옮겨 쓴 것이라면 ${essay.no}번 칸에 크게 X를 하고 '${elsewhere.no}번 칸에 씀'을 써야 해요.`,
          `essay.${elsewhere.no}`,
        );
      } else {
        add("essay_blank", "error", `논술형 ${essay.no}번 칸이 비어 있어요.`, `essay.${essay.no}`);
      }
      continue;
    }
    const parts = essay.parts ?? [];
    if (parts.length > 1 && lines(essay.no) < parts.length) {
      const labels = parts.map((p) => `${p.label}.`).join(", ");
      // 손글씨 줄 수는 잘못 셀 수 있어서 통과를 막지 않는다 (연습용 — 확인만 권한다)
      add("essay_parts", "info", `논술형 ${essay.no}번은 소문항이 ${parts.length}개예요. ${labels}를 쓰고 줄을 나눠 답했는지 확인해요.`, `essay.${essay.no}`);
    }
    if (essay.items && lines(essay.no) !== essay.items) {
      add(
        "essay_items",
        "info",
        `논술형 ${essay.no}번은 ${essay.items}가지만 쓰는 문제예요. '∘'를 붙여 한 줄에 하나씩, ${essay.items}가지만 썼는지 확인해요. (기계가 센 줄 수: ${lines(essay.no)}줄)`,
        `essay.${essay.no}`,
      );
    }
  }
  for (const extra of spare) {
    add(
      "essay_extra",
      "warning",
      `논술형 ${extra.no}번은 문제가 없는 칸이에요. 다른 문제 답을 이어 쓰거나 옮겨 쓴 것이라면, 이 칸 맨 앞에 '○번 이어서)' 또는 '○번 답)'을 쓰고 원래 칸에도 표시해요.`,
      `essay.${extra.no}`,
    );
  }

  for (const no of sheet.essayOverflow ?? []) {
    add(
      "essay_overflow",
      // 표시를 했는지는 기계가 못 읽으므로 안내만 한다 (통과를 막지 않음)
      "info",
      `논술형 ${no}번 답이 칸 테두리 밖으로 넘어갔어요. 답이 길거나 실수 때문에 양식대로 쓰기 어려우면 바꿔 써도 괜찮아요. 다만 채점하는 선생님이 몇 번 답인지 알 수 있게 번호와 답을 이어 줘요. 칸 밖으로 넘기기보다 칸 끝에 '→ ○번 칸에 계속'을 쓰고, 문제가 없는 빈 칸 앞에 '${no}번 이어서)'를 쓰고 이어 쓰면 가장 분명해요.`,
      `essay.${no}`,
    );
  }

  // 5. 쓰면 안 되는 곳
  for (const spot of sheet.strayInk) {
    add("stray_ink", "warning", `'${spot}'은(는) 선생님이 쓰는 곳이에요. 펜 자국을 남기지 않아요.`);
  }
  for (const side of sheet.doodle ?? []) {
    add(
      "doodle",
      "warning",
      `답안지 ${side === "front" ? "앞면" : "뒷면"}의 빈 곳에 펜 자국(낙서)이 있어요. 답안지에는 답 말고 아무것도 쓰지 않아요. 기계가 잘못 읽을 수 있어요.`,
    );
  }

  // 6. 고친 흔적
  if (sheet.corrections > 0) {
    add("correction_used", "info", `답을 ${sheet.corrections}번 고쳤어요. 수정테이프 자국 위에 잉크가 남지 않았는지, 고친 답을 꽉 채워 칠했는지 확인해요.`);
  }

  if (!issues.some((i) => i.severity !== "info")) {
    add("all_clear", "info", "실수 없이 답안지를 잘 썼어요!");
  }

  return { issues, score: key ? { right, total: count } : null, questions };
}

/**
 * 한 칸 밀려 쓰기 찾기: 어느 문항부터 학생 답이 정답과 한 칸 어긋나 맞아 들어가면 밀린 것으로 본다.
 * 그 문항부터 끝까지 '한 칸 어긋나 맞은 수'가 4개 이상, 비교한 것의 3/4 이상, '바로 맞은 수'보다 3개 이상 많아야 한다.
 */
export function findShift(marks: readonly number[][], key: readonly number[]): { from: number; offset: 1 | -1 } | null {
  const single = (i: number) => (marks[i]?.length === 1 ? (marks[i]?.[0] as number) : null);
  for (let from = 0; from < key.length - 3; from++) {
    for (const offset of [1, -1] as const) {
      let shifted = 0;
      let direct = 0;
      let compared = 0;
      for (let i = from; i < key.length; i++) {
        const markIndex = i + offset;
        if (markIndex < 0) continue;
        compared++;
        if (single(markIndex) === key[i]) shifted++;
        if (single(i) === key[i]) direct++;
      }
      if (shifted >= 4 && shifted >= compared * 0.75 && shifted > direct + 2) {
        // 밀림이 실제로 시작된 문항: 바로는 틀리고 한 칸 어긋나 맞는 첫 문항
        // (offset 1 = 문제 i 의 답을 답안지 i+1 번에 칠함, 아래로 밀림)
        let start = from;
        while (start < key.length && !(single(start + offset) === key[start] && single(start) !== key[start])) start++;
        return { from: (start < key.length ? start : from) + 1, offset };
      }
    }
  }
  return null;
}
