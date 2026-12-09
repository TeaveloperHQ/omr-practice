// 탭(화면)과 API(서버)가 함께 쓰는 형식.

export type Role = "teacher" | "student" | "none";

/** 학번 (예: `10401` = 1학년 4반 1번) */
export type StudentId = string;

export interface Identity {
  grade: number;
  cls: number;
  number: number;
}

/** Teams 표시 이름에서 학번을 뽑는다 (예: `10401강예원` → `10401`) */
export function studentIdFromDisplayName(displayName: string): StudentId | null {
  const match = /^\s*(\d{5})/.exec(displayName);
  return match?.[1] ?? null;
}

/** 표시 이름에서 학번 뒤의 이름 (예: `10401강예원` → `강예원`) */
export function nameFromDisplayName(displayName: string): string {
  return displayName.replace(/^\s*\d{5}\s*/, "").trim();
}

/** `10401` → 1학년 4반 1번 */
export function identityFromStudentId(studentId: StudentId): Identity | null {
  const match = /^(\d)(\d{2})(\d{2})$/.exec(studentId);
  if (!match) return null;
  return { grade: Number(match[1]), cls: Number(match[2]), number: Number(match[3]) };
}

// ── 연습 문제 ──────────────────────────────────────────────

export interface ChoiceQuestion {
  /** 문항 번호 (1부터) */
  no: number;
  text: string;
  /** 보기 ①~⑤ */
  options: string[];
  points: number;
}

/** 소문항 — 학교 기준: 대문항 번호에 이어 `1-1.`, `1-2.` 로 번호를 붙인다 */
export interface EssayPart {
  /** `1-1` */
  label: string;
  text: string;
  points: number;
}

export interface EssayQuestion {
  /** 논술형 번호 (1~7, 답안지 칸 번호와 같다) */
  no: number;
  text: string;
  /** 배점. 소문항이 있으면 합계 (시험지에는 `[총 5점]`) */
  points: number;
  /** 소문항 — 답란에 `1-1.`, `1-2.` 를 쓰고 줄을 나눠 답한다 */
  parts?: EssayPart[];
  /** 'N가지만 서술하시오' — 답란에 `∘` 를 붙여 한 줄에 하나씩, N개만 쓴다 */
  items?: number;
  /**
   * 연습용 — 이 문항은 일부러 문제 없는 다른 번호 칸에 쓰게 한다.
   *  continue(이어 쓰기): 원래 칸 끝 `→ 4번 칸에 계속`, 옮긴 칸 맨 앞 `2번 이어서)`
   *  move(옮겨 쓰기):     원래 칸에 크게 X 와 `5번 칸에 씀`, 옮긴 칸 맨 앞 `3번 답)`
   */
  otherBox?: { no: number; how: "continue" | "move" };
  /** 답란에 이렇게 쓰면 된다는 본보기 (제출 뒤에 보여 준다). 줄은 
 */
  example: string;
}

/** 이번 연습에서 익힐 것 — 시험지 앞에 안내 카드로 보인다 */
export interface Lesson {
  /** 한 줄 목표 */
  goal: string;
  /** 지킬 점 */
  rules: string[];
  /** 안내 카드에 그림 예시를 띄울 주제 */
  demo?: "marking" | "student-id" | "shift" | "essay-box" | "essay-parts" | "essay-items" | "correction";
}

/** 학생에게 보내는 연습 세트 — 정답은 들어 있지 않다 */
export interface PracticeSet {
  id: string;
  /** 차례 (화면에 1단계, 2단계… 로 보인다) */
  step: number;
  title: string;
  lesson: Lesson;
  /** 답안지 위쪽에 써야 하는 값 */
  semester: number;
  round: number;
  subject: string;
  /** 시험지 첫머리 안내 (실제 시험지와 같은 말) */
  intro: string[];
  choices: ChoiceQuestion[];
  essays: EssayQuestion[];
}

/** 서버에만 있는 정답 — [문항-1] = 정답 보기(1~5) */
export interface PracticeKey {
  setId: string;
  answers: number[];
}

// ── 학생이 펜으로 채운 답안지 (잉크를 읽은 결과) ─────────────────
// 손글씨(숫자·이름·논술)는 기계로 읽지 않는다 — 썼는지만 보고, 잉크 그림은 선생님이 본다.
// 마킹은 실제 OMR 판독기처럼 칸마다 잉크가 얼마나 덮였는지로 읽는다.

export type HeaderField = "semester" | "round" | "grade" | "cls" | "number" | "name" | "subject";
export type IdColumn = "grade" | "clsTens" | "clsOnes" | "numTens" | "numOnes";

export interface SheetAnswers {
  /** 답안지 왼쪽 위 손으로 쓰는 칸에 썼는지 */
  header: Record<HeaderField, boolean>;
  /** 학년·반·번호 마킹 위 네모 칸에 썼는지 */
  idBoxes: Record<IdColumn, boolean>;
  /** 학년·반·번호 — 열마다 진하게 칠한 숫자 (하나여야 맞다) */
  idMarks: Record<IdColumn, number[]>;
  /** 학년·반·번호 — 덜 칠한 숫자 (판독기가 못 읽을 수 있다) */
  idFaint: Record<IdColumn, number[]>;
  /** 선택형 — [문항-1] = 진하게 칠한 보기들 (1~5). 길이 40 */
  choices: number[][];
  /** 선택형 — [문항-1] = 덜 칠한 보기들 */
  choicesFaint: number[][];
  /** 논술형 답란 1~7번에 쓴 글의 줄 수 (0 = 안 씀) — [번호-1]. 소문항·가짓수 표기 점검에 쓴다 */
  essayLines: number[];
  /** 쓰면 안 되는 곳에 잉크가 묻은 자리 이름 (선생님 칸, 검은 막대) */
  strayInk: string[];
  /** 답 쓰는 칸 밖(여백 등)에 낙서가 있는 면. 예전 제출에는 없다 */
  doodle?: ("front" | "back")[];
  /** 답이 인쇄된 테두리 밖으로 넘어간 논술형 칸 번호. 예전 제출에는 없다 */
  essayOverflow?: number[];
  /** 수정테이프를 쓴 횟수 */
  corrections: number;
}

export const ID_COLUMNS: readonly IdColumn[] = ["grade", "clsTens", "clsOnes", "numTens", "numOnes"];
export const CHOICE_COUNT = 40;
export const ESSAY_COUNT = 7;

// ── API 응답 ──────────────────────────────────────────────

export interface MeResponse {
  role: Role;
  displayName: string;
  teamId: string;
  studentId: StudentId | null;
}

export interface PracticeSetsResponse {
  sets: PracticeSet[];
}

export interface SubmitRequest {
  setId: string;
  sheet: SheetAnswers;
  /** 펜 잉크만 담은 투명 PNG (base64, data: 머리 없이). 선생님이 답안지 위에 겹쳐 본다 */
  ink: { front: string; back: string };
}

export interface SubmitResponse {
  attempt: number;
  result: CheckResultData;
}

/** 서버가 점검한 결과 (check.ts 의 CheckResult 와 같은 모양) */
export interface CheckResultData {
  issues: { code: string; severity: "error" | "warning" | "info"; message: string; where?: string }[];
  score: { right: number; total: number } | null;
  questions: { no: number; marked: number[]; answer: number | null; right: boolean | null }[];
}

export interface SubmissionSummary {
  studentId: StudentId;
  name: string;
  cls: number;
  number: number;
  setId: string;
  /** 몇 번째 제출인지 (1부터) */
  attempt: number;
  submittedAt: string;
  right: number | null;
  total: number | null;
  /** 이 제출에서 나온 실수 코드 (같은 코드는 한 번) */
  issueCodes: string[];
  /** 실수 없이 다 맞게 썼는지 */
  clean: boolean;
  /** 선생님이 남긴 말 (논술형 표기 등, 기계가 못 보는 것). 없으면 빈칸 */
  teacherNote: string;
}

export interface MySubmissionsResponse {
  submissions: SubmissionSummary[];
}

export interface ReviewRequest {
  teacherNote: string;
}

export interface SubmissionsResponse {
  submissions: (SubmissionSummary & { id: string })[];
}

export interface SubmissionDetailResponse {
  summary: SubmissionSummary;
  sheet: SheetAnswers;
  result: CheckResultData;
}
