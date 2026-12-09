import {
  BUBBLE,
  checkSheet,
  choiceBubble,
  ESSAY_LAYOUT,
  HEADER_LAYOUT,
  ID_LAYOUT,
  idBubble,
  readSheet,
  type InkBitmap,
  type Point,
  type Rect,
} from "@omr-practice/shared";
import { describe, expect, it } from "vitest";
import { findSet } from "../src/sets.js";

const W = 1650;
const H = 1275;
const blank = (): InkBitmap => ({ width: W, height: H, data: new Uint8ClampedArray(W * H * 4) });

function paint(bitmap: InkBitmap, x0: number, y0: number, x1: number, y1: number, white = false) {
  for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
    for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) {
      const i = (y * W + x) * 4;
      const v = white ? 253 : 20;
      bitmap.data.set([v, v, v, 255], i);
    }
  }
}

/** 칸을 꽉 채워 칠하기 */
const fill = (b: InkBitmap, p: Point, white = false) =>
  paint(b, (p.x - BUBBLE.w / 2) * W, (p.y - BUBBLE.h / 2) * H, (p.x + BUBBLE.w / 2) * W, (p.y + BUBBLE.h / 2) * H, white);
/** 체크처럼 가는 선 하나 */
const tick = (b: InkBitmap, p: Point) => paint(b, (p.x - BUBBLE.w / 2) * W, p.y * H - 2, (p.x + BUBBLE.w / 2) * W, p.y * H + 2);
/** 네모 안에 글씨 한 줄 (가로 띠) — 칸 밖으로 넘치지 않게 */
const writeLine = (b: InkBitmap, rect: Rect, line = 0) =>
  paint(b, rect.x * W + 4, rect.y * H + 6 + line * 40, rect.x * W + Math.min(200, rect.w * W - 4), Math.min(rect.y * H + 28 + line * 40, (rect.y + rect.h) * H - 4));

const column = (key: string) => ID_LAYOUT.find((c) => c.key === key)!;

/** 1학년 4반 7번이 바르게 쓴 앞면 */
function goodFront(answers: number[]): InkBitmap {
  const front = blank();
  for (const field of HEADER_LAYOUT) writeLine(front, field.rect);
  const digits: Record<string, number> = { grade: 1, clsTens: 0, clsOnes: 4, numTens: 0, numOnes: 7 };
  for (const [key, digit] of Object.entries(digits)) {
    writeLine(front, column(key).box);
    fill(front, idBubble(column(key), digit));
  }
  answers.forEach((answer, i) => fill(front, choiceBubble(i + 1, answer)));
  return front;
}

const identity = { grade: 1, cls: 4, number: 7 };

describe("readSheet + checkSheet", () => {
  const step1 = findSet("step1-marking")!;

  it("바르게 쓴 답안지는 실수가 없다", () => {
    const sheet = readSheet(goodFront(step1.key.answers), blank(), 0);
    const result = checkSheet(step1.set, sheet, identity, step1.key.answers);
    expect(result.issues.map((i) => i.code)).toEqual(["all_clear"]);
    expect(result.score).toEqual({ right: 5, total: 5 });
  });

  it("십의 자리 0 을 안 칠하면 알려 준다", () => {
    const front = goodFront(step1.key.answers);
    fill(front, idBubble(column("numTens"), 0), true); // 수정테이프로 지움
    const result = checkSheet(step1.set, readSheet(front, blank(), 1), identity, step1.key.answers);
    expect(result.issues.map((i) => i.code)).toContain("id_tens_zero");
    expect(result.issues.map((i) => i.code)).toContain("correction_used");
  });

  it("체크 표시는 덜 칠함, 두 개 칠하면 두 개 마킹", () => {
    const answers = [...step1.key.answers];
    const front = goodFront([]);
    tick(front, choiceBubble(1, answers[0]!));
    fill(front, choiceBubble(2, 1));
    fill(front, choiceBubble(2, 2));
    for (let no = 3; no <= 5; no++) fill(front, choiceBubble(no, answers[no - 1]!));
    const codes = checkSheet(step1.set, readSheet(front, blank(), 0), identity, answers).issues.map((i) => `${i.code}@${i.where}`);
    expect(codes).toContain("choice_faint@choice.1");
    expect(codes).toContain("choice_double@choice.2");
  });

  it("한 칸씩 밀려 쓰면 찾는다", () => {
    const step2 = findSet("step2-shift")!;
    const key = step2.key.answers;
    // 3번을 건너뛰고 3번의 답부터 한 칸 아래로 칠함
    const marks = [key[0]!, key[1]!, ...key.slice(2, -1).map((_, i) => key[i + 2]!)];
    const front = goodFront([]);
    fill(front, choiceBubble(1, marks[0]!));
    fill(front, choiceBubble(2, marks[1]!));
    key.slice(2).forEach((answer, i) => fill(front, choiceBubble(i + 4, answer)));
    const result = checkSheet(step2.set, readSheet(front, blank(), 0), identity, key);
    expect(result.issues.find((i) => i.code === "choice_shifted")?.where).toBe("choice.3");
  });

  it("소문항을 한 줄로 쓰면 표기를 확인하라고만 하고(통과는 막지 않음), 두 줄이면 괜찮다", () => {
    const step4 = findSet("step4-essay-parts")!;
    const box = ESSAY_LAYOUT.find((e) => e.no === 1)!.rect;
    const front = goodFront(step4.key.answers);
    writeLine(front, box, 0);
    let codes = checkSheet(step4.set, readSheet(front, blank(), 0), identity, step4.key.answers).issues.map((i) => i.code);
    expect(codes).toContain("essay_parts");
    expect(codes).toContain("all_clear"); // 손글씨 줄 수는 잘못 셀 수 있어 안내만

    writeLine(front, box, 1);
    codes = checkSheet(step4.set, readSheet(front, blank(), 0), identity, step4.key.answers).issues.map((i) => i.code);
    expect(codes).toEqual(["all_clear"]);
  });

  it("논술형 답을 다른 번호 칸에 쓰면 알려 준다", () => {
    const step3 = findSet("step3-essay-box")!;
    const front = goodFront(step3.key.answers);
    writeLine(front, ESSAY_LAYOUT.find((e) => e.no === 1)!.rect);
    writeLine(front, ESSAY_LAYOUT.find((e) => e.no === 3)!.rect); // 2번 답을 3번 칸에
    const codes = checkSheet(step3.set, readSheet(front, blank(), 0), identity, step3.key.answers).issues.map((i) => `${i.code}@${i.where}`);
    expect(codes).toContain("essay_wrong_box@essay.3");
  });

  it("논술형 답이 테두리 밖으로 넘어가면 알려 주고, 선에 살짝 닿은 것은 봐준다", () => {
    const step3 = findSet("step3-essay-box")!;
    const box1 = ESSAY_LAYOUT.find((e) => e.no === 1)!;
    const box2 = ESSAY_LAYOUT.find((e) => e.no === 2)!;
    const right = (box1.frame.x + box1.frame.w) * W; // 1번 칸 오른쪽 테두리
    const bottom = (box1.frame.y + box1.frame.h) * H; // 1번 칸 아래 테두리 (= 2번 칸 위 테두리)
    const y = box1.rect.y * H + 60;
    const check = (front: InkBitmap) =>
      checkSheet(step3.set, readSheet(front, blank(), 0), identity, step3.key.answers).issues.map((i) => `${i.code}@${i.where ?? ""}`);
    const written = () => {
      const front = goodFront(step3.key.answers);
      writeLine(front, box1.rect);
      writeLine(front, box2.rect);
      return front;
    };

    // 1) 바르게 씀
    expect(check(written())).toEqual(["all_clear@"]);

    // 2) 줄 끝 획이 테두리에 살짝 닿음 (2px) — 봐준다
    let front = written();
    paint(front, right - 80, y, right + 2, y + 5);
    expect(check(front)).toEqual(["all_clear@"]);

    // 3) 줄이 오른쪽 테두리를 지나 여백까지 이어짐
    front = written();
    paint(front, right - 80, y, right + 25, y + 5);
    let codes = check(front);
    expect(codes).toContain("essay_overflow@essay.1");
    expect(codes.some((c) => c.startsWith("doodle"))).toBe(false); // 낙서로 또 세지 않는다
    expect(codes).toContain("all_clear@"); // 번호·답을 이어 표시했는지는 못 읽으므로 안내만 (통과는 막지 않음)

    // 4) 테두리 밖 여백에 따로 떨어진 글자 (칸 끝을 지나 이어 씀)
    front = written();
    paint(front, right + 10, y, right + 30, y + 20);
    expect(check(front)).toContain("essay_overflow@essay.1");

    // 5) 1번 칸 마지막 줄이 아래 테두리를 넘어 2번 칸으로 — 1번 칸이 넘어간 것
    front = written();
    paint(front, box1.rect.x * W + 300, bottom - 30, box1.rect.x * W + 306, bottom + 15);
    codes = check(front);
    expect(codes).toContain("essay_overflow@essay.1");
    expect(codes).not.toContain("essay_overflow@essay.2");
  });

  it("답 쓰는 칸 밖 여백에 낙서하면 알려 주고, 점 하나는 봐준다", () => {
    const step1 = findSet("step1-marking")!;
    const front = goodFront(step1.key.answers);
    paint(front, 1200, 1100, 1204, 1104); // 펜이 살짝 스침
    let codes = checkSheet(step1.set, readSheet(front, blank(), 0), identity, step1.key.answers).issues.map((i) => i.code);
    expect(codes).toEqual(["all_clear"]);

    paint(front, 700, 1150, 760, 1160); // 선택형 오른쪽 아래 여백에 낙서 (줄 하나)
    codes = checkSheet(step1.set, readSheet(front, blank(), 0), identity, step1.key.answers).issues.map((i) => i.code);
    expect(codes).toContain("doodle");
  });

  it("문항 수보다 뒤의 번호에 칠하면 알려 준다", () => {
    const step1 = findSet("step1-marking")!;
    const front = goodFront(step1.key.answers);
    fill(front, choiceBubble(6, 2));
    const found = checkSheet(step1.set, readSheet(front, blank(), 0), identity, step1.key.answers).issues.find((i) => i.code === "choice_extra");
    expect(found?.where).toBe("choice.6");
  });

  describe("6단계: 서논술형 이어 쓰기·옮겨 쓰기", () => {
    const step6 = findSet("step6-correction")!;
    const rect = (no: number) => ESSAY_LAYOUT.find((e) => e.no === no)!.rect;
    /** 1·2·3번 칸 (앞면) + 이어 쓰기 4번, 옮겨 쓰기 5번 (뒷면) */
    function sheet({ box2 = true, box3 = true, box4 = true, box5 = true } = {}) {
      const front = goodFront(step6.key.answers);
      const back = blank();
      writeLine(front, rect(1));
      if (box2) writeLine(front, rect(2));
      if (box3) writeLine(front, rect(3)); // 쓰던 답 위의 X
      if (box4) writeLine(back, rect(4));
      if (box5) writeLine(back, rect(5));
      return readSheet(front, back, 1);
    }
    const issues = (s: ReturnType<typeof sheet>) => checkSheet(step6.set, s, identity, step6.key.answers).issues;

    it("문제대로 이어 쓰고 옮겨 쓰면 실수가 아니다 (머리말 확인만 알려 줌)", () => {
      const result = issues(sheet());
      expect(result.filter((i) => i.severity !== "info")).toEqual([]);
      expect(result.map((i) => `${i.code}@${i.where}`)).toEqual(
        expect.arrayContaining(["essay_other_box@essay.4", "essay_other_box@essay.5", "all_clear@undefined"]),
      );
    });

    it("이어 쓸 칸이 비었으면 알려 준다", () => {
      const found = issues(sheet({ box4: false })).find((i) => i.where === "essay.4");
      expect(found).toMatchObject({ code: "essay_other_box", severity: "warning" });
    });

    it("옮겨 쓰면서 원래 칸을 비워 두면 X·'5번 칸에 씀'을 쓰라고 한다", () => {
      const found = issues(sheet({ box3: false })).find((i) => i.where === "essay.3");
      expect(found?.severity).toBe("warning");
      expect(found?.message).toContain("X");
    });

    it("다른 단계에서 문제 없는 칸에 쓰면 머리말 붙이는 법을 알려 준다", () => {
      const step3 = findSet("step3-essay-box")!;
      const front = goodFront(step3.key.answers);
      writeLine(front, rect(1));
      writeLine(front, rect(2));
      const back = blank();
      writeLine(back, rect(4));
      const found = checkSheet(step3.set, readSheet(front, back, 0), identity, step3.key.answers).issues.find((i) => i.code === "essay_extra");
      expect(found?.message).toContain("이어서)");
    });
  });
});
