import { campaignProgress, type SubmissionSummary } from "@omr-practice/shared";
import { describe, expect, it } from "vitest";

const sets = [{ id: "s1" }, { id: "s2" }, { id: "s3" }];
let t = 0;
const sub = (studentId: string, setId: string, clean: boolean, extra: Partial<SubmissionSummary> = {}): SubmissionSummary => ({
  studentId, setId, clean, name: "가", cls: Number(studentId.slice(1, 3)), number: Number(studentId.slice(3)),
  attempt: 1, submittedAt: `2026-12-10T09:${String(t++).padStart(2, "0")}:00Z`, right: null, total: null, issueCodes: [], teacherNote: "", ...extra,
});

describe("단계 통과 현황", () => {
  it("학생마다 통과한 단계·몇 번째에 통과했는지·지금 할 단계를 센다", () => {
    const lists = {
      s1: [sub("10401", "s1", false), sub("10401", "s1", true), sub("10203", "s1", true), sub("10401", "s1", false)],
      s2: [sub("10401", "s2", false), sub("10401", "s2", false)],
      s3: [] as SubmissionSummary[],
    };
    const { students, steps } = campaignProgress(sets, lists);
    expect(students.map((s) => s.studentId)).toEqual(["10203", "10401"]); // 반·번호 순
    const a = students[1]!;
    expect(a.steps.s1).toMatchObject({ attempts: 3, cleared: true, clearedOnAttempt: 2 }); // 통과 뒤에 또 낸 것은 통과를 지우지 않는다
    expect(a.steps.s2).toMatchObject({ attempts: 2, cleared: false });
    expect(a.cleared).toBe(1);
    expect(a.current).toBe("s2");
    expect(steps[0]).toMatchObject({ tried: 2, cleared: 2, averageAttempts: 1.5 });
    expect(steps[1]).toMatchObject({ tried: 1, cleared: 0, averageAttempts: null });
  });

  it("이름·반·번호는 가장 최근 제출 것을 쓴다", () => {
    const lists = { s1: [sub("10401", "s1", true, { name: "옛이름" })], s2: [sub("10401", "s2", true, { name: "새이름" })], s3: [] };
    const [student] = campaignProgress(sets, lists).students;
    expect(student?.name).toBe("새이름");
    expect(student?.current).toBe("s3");
  });
});
