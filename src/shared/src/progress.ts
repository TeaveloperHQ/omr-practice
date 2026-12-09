// 캠페인(단계) 통과 현황 — 교사 화면에서 학생마다 몇 단계까지 통과했는지 본다.
// 단계별 제출 목록(교사 API /api/submissions?setId=)을 모아 화면에서 계산한다. 서버에 따로 API 가 없다 (교실 서버·Teams 판 공통).
// '통과' = 그 단계에 실수 없이(clean) 낸 제출이 한 번이라도 있는 것 — 학생 화면의 단계 잠금과 같은 기준.
import type { PracticeSet, SubmissionSummary } from "./types.js";

/** 한 학생의 한 단계 */
export interface StepProgress {
  /** 낸 횟수 */
  attempts: number;
  cleared: boolean;
  /** 처음 통과한 제출이 몇 번째였는지 */
  clearedOnAttempt: number | null;
  clearedAt: string | null;
}

export interface StudentProgress {
  studentId: string;
  name: string;
  cls: number;
  number: number;
  /** 낸 적 있는 단계만 (setId → 진행) */
  steps: Record<string, StepProgress>;
  /** 통과한 단계 수 */
  cleared: number;
  /** 지금 할 단계 — 앞에서부터 처음으로 통과하지 못한 단계. 다 통과했으면 null */
  current: string | null;
  lastSubmittedAt: string;
}

export interface StepStats {
  setId: string;
  /** 한 번이라도 낸 학생 수 */
  tried: number;
  /** 통과한 학생 수 */
  cleared: number;
  /** 통과한 학생이 평균 몇 번째 제출에서 통과했는지 */
  averageAttempts: number | null;
}

export interface CampaignProgress {
  students: StudentProgress[];
  steps: StepStats[];
}

/** 단계별 제출 목록 → 학생별 통과 현황. students 는 반·번호 순 */
export function campaignProgress(
  sets: readonly Pick<PracticeSet, "id">[],
  submissions: Readonly<Record<string, readonly SubmissionSummary[]>>,
): CampaignProgress {
  const byStudent = new Map<string, StudentProgress>();
  for (const set of sets) {
    const list = [...(submissions[set.id] ?? [])].sort((a, b) =>
      a.submittedAt.localeCompare(b.submittedAt),
    );
    for (const s of list) {
      let student = byStudent.get(s.studentId);
      if (!student) {
        student = {
          studentId: s.studentId,
          name: s.name,
          cls: s.cls,
          number: s.number,
          steps: {},
          cleared: 0,
          current: null,
          lastSubmittedAt: s.submittedAt,
        };
        byStudent.set(s.studentId, student);
      }
      if (s.submittedAt >= student.lastSubmittedAt) {
        // 이름·반·번호는 가장 최근 제출 것으로 (교실 서버는 학생이 직접 쓰므로 바뀔 수 있다)
        Object.assign(student, {
          name: s.name,
          cls: s.cls,
          number: s.number,
          lastSubmittedAt: s.submittedAt,
        });
      }
      const step = (student.steps[set.id] ??= {
        attempts: 0,
        cleared: false,
        clearedOnAttempt: null,
        clearedAt: null,
      });
      step.attempts++;
      if (s.clean && !step.cleared) {
        step.cleared = true;
        step.clearedOnAttempt = step.attempts;
        step.clearedAt = s.submittedAt;
      }
    }
  }

  const students = [...byStudent.values()];
  for (const student of students) {
    student.cleared = sets.filter(
      (set) => student.steps[set.id]?.cleared,
    ).length;
    student.current =
      sets.find((set) => !student.steps[set.id]?.cleared)?.id ?? null;
  }
  students.sort(
    (a, b) =>
      a.cls - b.cls ||
      a.number - b.number ||
      a.studentId.localeCompare(b.studentId),
  );

  return { students, steps: stepStats(sets, students) };
}

/** 단계마다 낸 학생·통과한 학생 수 (반을 골라 볼 때는 그 반 학생만 넘긴다) */
export function stepStats(
  sets: readonly Pick<PracticeSet, "id">[],
  students: readonly StudentProgress[],
): StepStats[] {
  return sets.map((set) => {
    const tried = students.filter((s) => s.steps[set.id]);
    const cleared = tried.filter((s) => s.steps[set.id]?.cleared);
    const total = cleared.reduce(
      (sum, s) => sum + (s.steps[set.id]?.clearedOnAttempt ?? 0),
      0,
    );
    return {
      setId: set.id,
      tried: tried.length,
      cleared: cleared.length,
      averageAttempts: cleared.length ? total / cleared.length : null,
    };
  });
}
