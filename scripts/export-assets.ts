// exe 에 넣을 자료를 TypeScript 원본에서 뽑는다. build.sh(npm run assets)가 부른다.
//
//   assets/sets.json              연습 세트 + 정답 (원본: src/practice/src/sets.ts — 문항은 여기서만 고친다)
//   testdata/check-golden.json    TS checkSheet 결과 — Go 로 옮긴 점검(check.go)이 똑같은지 go test 가 비교한다
//
// 먼저 shared·practice 를 빌드해야 한다 (npm run build).
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// @ts-ignore — 빌드된 JS 를 그대로 쓴다 (형식 검사는 각 패키지 빌드에서 한다)
import { checkSheet, CHOICE_COUNT, DEFAULT_LAYOUT, ESSAY_COUNT, ID_COLUMNS } from "../src/shared/dist/index.js";
import type { PracticeKey, PracticeSet, SheetAnswers } from "../src/shared/dist/index.js";
// @ts-ignore
import { PRACTICE_SETS } from "../src/practice/dist/sets.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type Entry = { set: PracticeSet; key: PracticeKey };
const entries = PRACTICE_SETS as readonly Entry[];

mkdirSync(path.join(root, "assets"), { recursive: true });
writeFileSync(path.join(root, "assets", "sets.json"), `${JSON.stringify(entries, null, 1)}\n`);

// ---------- 점검 비교용 답안지 (고정 씨앗 난수 — 매번 같은 파일) ----------
let seed = 20261208;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const chance = (p: number) => rand() < p;
const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)] as T;
const digits = (max: number) => Math.floor(rand() * (max + 1));

const HEADER = ["semester", "round", "grade", "cls", "number", "name", "subject"];

function sheetFor(entry: Entry, style: "good" | "messy" | "shift") {
  const identity = chance(0.1) ? null : { grade: 1, cls: 1 + digits(11), number: 1 + digits(29) };
  const want = identity
    ? { grade: identity.grade, clsTens: Math.floor(identity.cls / 10), clsOnes: identity.cls % 10, numTens: Math.floor(identity.number / 10), numOnes: identity.number % 10 }
    : { grade: 1, clsTens: 0, clsOnes: 3, numTens: 1, numOnes: 2 };
  const messy = style === "messy";
  const header = Object.fromEntries(HEADER.map((k) => [k, !(messy && chance(0.15))]));
  const idBoxes = Object.fromEntries((ID_COLUMNS as string[]).map((k) => [k, !(messy && chance(0.2))]));
  const idMarks: Record<string, number[]> = {};
  const idFaint: Record<string, number[]> = {};
  for (const k of ID_COLUMNS as (keyof typeof want)[]) {
    const r = messy ? rand() : 1;
    idMarks[k] = r < 0.12 ? [] : r < 0.2 ? [want[k], (want[k] + 1) % 10] : r < 0.3 ? [(want[k] + 3) % 10] : [want[k]];
    idFaint[k] = messy && chance(0.15) ? [digits(9)] : [];
  }
  const count = entry.set.choices.length;
  const key = entry.key.answers;
  const choices: number[][] = [];
  const choicesFaint: number[][] = [];
  for (let i = 0; i < CHOICE_COUNT; i++) {
    let marks: number[] = [];
    if (i < count) {
      if (style === "shift") marks = i === 0 ? [key[0]!] : [key[i - 1]!];
      else if (!messy) marks = [key[i]!];
      else {
        const r = rand();
        marks = r < 0.1 ? [] : r < 0.2 ? [1 + digits(4), 1 + digits(4)] : r < 0.45 ? [1 + digits(4)] : [key[i]!];
      }
    } else if (i === count && style === "shift") {
      marks = [key[count - 1]!];
    } else if (messy && chance(0.03)) {
      marks = [1 + digits(4)];
    }
    choices.push([...new Set(marks)].sort());
    choicesFaint.push(messy && chance(0.08) ? [1 + digits(4)] : []);
  }
  const asked = new Set(entry.set.essays.map((e) => e.no));
  const essayLines = Array.from({ length: ESSAY_COUNT }, (_, i) => {
    if (!messy) return asked.has(i + 1) ? 1 + digits(3) : 0;
    return asked.has(i + 1) ? (chance(0.25) ? 0 : 1 + digits(4)) : chance(0.12) ? 1 + digits(2) : 0;
  });
  const sheet = {
    header,
    idBoxes,
    idMarks,
    idFaint,
    choices,
    choicesFaint,
    essayLines,
    strayInk: messy && chance(0.2) ? [pick(["총점", "논술형 점수", "결시", "점수", "검은 막대"])] : [],
    ...(chance(0.7) ? { doodle: messy && chance(0.3) ? [pick(["front", "back"] as const)] : [] } : {}),
    ...(chance(0.7) ? { essayOverflow: messy && chance(0.3) ? [...new Set([1 + digits(6), 1 + digits(6)])].sort((x, y) => x - y) : [] } : {}),
    corrections: messy && chance(0.3) ? 1 + digits(3) : 0,
  };
  return { identity, sheet };
}

const cases: unknown[] = [];
for (const entry of entries) {
  const styles = ["good", "good", "shift", ...Array<"messy">(30).fill("messy")] as const;
  for (const style of styles) {
    const { identity, sheet } = sheetFor(entry, style);
    const withKey = !chance(0.1);
    const key = withKey ? entry.key.answers : undefined;
    cases.push({ setId: entry.set.id, identity, sheet, key: key ?? null, expected: checkSheet(entry.set, sheet as SheetAnswers, identity, key) });
  }
}
mkdirSync(path.join(root, "testdata"), { recursive: true });
writeFileSync(path.join(root, "testdata", "check-golden.json"), `${JSON.stringify(cases)}\n`);
console.log(`sets.json: ${entries.length}개 세트 · check-golden.json: ${cases.length}개`);

// 기본 좌표 — 선생님이 자기 학교 답안지 좌표를 만들 때 본뜰 것. sheet_test.go 가 Go 검사기로 통과하는지 본다.
writeFileSync(path.join(root, "testdata", "default-layout.json"), `${JSON.stringify(DEFAULT_LAYOUT, null, 1)}
`);
