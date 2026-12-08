// 펜 잉크 그림을 OMR 판독기처럼 읽는다.
// 잉크 층(투명 바탕, 검은 펜, 흰 수정테이프)을 받아 칸마다 덮인 비율을 잰다.
import { BUBBLE, choiceBubble, ESSAY_LAYOUT, HEADER_LAYOUT, ID_LAYOUT, IDENTITY_BLOCK, idBubble, TEACHER_ONLY, TIMING_MARKS, type Point, type Rect } from "./layout.js";
import { CHOICE_COUNT, ESSAY_COUNT, type IdColumn, type SheetAnswers } from "./types.js";

/** 캔버스 `getImageData()` 와 같은 모양 (RGBA) */
export interface InkBitmap {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** 칸 넓이 중 이만큼 덮이면 칠한 것. 판독기는 칠한 면적 비율로 읽어서, 덜 채우면 무응답이 될 수 있다 */
export const MARK_THRESHOLD = 0.6;
/** 이만큼은 덮였지만 MARK 에 못 미치면 '덜 칠함' (판독기가 못 읽을 수 있다) */
export const FAINT_THRESHOLD = 0.15;

/** 검은 잉크인지 — 흰 수정테이프로 덮인 곳은 잉크가 아니다 */
function isInk(data: Uint8ClampedArray, i: number): boolean {
  return (data[i + 3] ?? 0) > 128 && (data[i] ?? 255) < 128;
}

/** 칸(세로 타원) 안이 잉크로 덮인 비율 0~1 */
export function bubbleCoverage(bitmap: InkBitmap, center: Point): number {
  const cx = center.x * bitmap.width;
  const cy = center.y * bitmap.height;
  const rx = (BUBBLE.w * bitmap.width) / 2;
  const ry = (BUBBLE.h * bitmap.height) / 2;
  let total = 0;
  let ink = 0;
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy > 1 || x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height) continue;
      total++;
      if (isInk(bitmap.data, (y * bitmap.width + x) * 4)) ink++;
    }
  }
  return total === 0 ? 0 : ink / total;
}

/** 네모 안에 글씨(잉크)가 있는지 — 점 하나 같은 실수는 무시한다 */
export function hasInk(bitmap: InkBitmap, rect: Rect): boolean {
  const x0 = Math.max(0, Math.floor(rect.x * bitmap.width));
  const y0 = Math.max(0, Math.floor(rect.y * bitmap.height));
  const x1 = Math.min(bitmap.width, Math.ceil((rect.x + rect.w) * bitmap.width));
  const y1 = Math.min(bitmap.height, Math.ceil((rect.y + rect.h) * bitmap.height));
  const area = Math.max(1, (x1 - x0) * (y1 - y0));
  const need = Math.max(20, area * 0.002);
  let ink = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (isInk(bitmap.data, (y * bitmap.width + x) * 4) && ++ink >= need) return true;
    }
  }
  return false;
}

/**
 * 네모 안 글이 몇 줄인지 — 가로로 잉크가 있는 줄을 모아 띠로 묶고, 띠 개수를 센다.
 * 글자 높이보다 좁은 틈(받침·획 사이)은 같은 줄로 본다. 아주 얇은 띠(밑줄 하나 등)는 세지 않는다.
 */
export function inkLines(bitmap: InkBitmap, rect: Rect): number {
  const x0 = Math.max(0, Math.floor(rect.x * bitmap.width));
  const y0 = Math.max(0, Math.floor(rect.y * bitmap.height));
  const x1 = Math.min(bitmap.width, Math.ceil((rect.x + rect.w) * bitmap.width));
  const y1 = Math.min(bitmap.height, Math.ceil((rect.y + rect.h) * bitmap.height));
  // 한 줄 높이의 기준: 답안지의 마킹 칸 높이 정도 (글씨 크기와 비슷하다)
  const lineHeight = BUBBLE.h * bitmap.height;
  const gap = Math.max(2, Math.round(lineHeight * 0.25));
  const minBand = Math.max(3, Math.round(lineHeight * 0.3));

  let lines = 0;
  let bandStart = -1;
  let lastInk = -1;
  for (let y = y0; y < y1; y++) {
    let ink = 0;
    for (let x = x0; x < x1; x++) if (isInk(bitmap.data, (y * bitmap.width + x) * 4)) ink++;
    if (ink >= 2) {
      if (bandStart < 0 || y - lastInk > gap) {
        if (bandStart >= 0 && lastInk - bandStart + 1 >= minBand) lines++;
        bandStart = y;
      }
      lastInk = y;
    }
  }
  if (bandStart >= 0 && lastInk - bandStart + 1 >= minBand) lines++;
  return lines;
}

type Reading = "marked" | "faint" | "none";
const read = (coverage: number): Reading =>
  coverage >= MARK_THRESHOLD ? "marked" : coverage >= FAINT_THRESHOLD ? "faint" : "none";

/** 앞·뒤 잉크 그림 → 답안지 읽은 결과 */
export function readSheet(front: InkBitmap, back: InkBitmap, corrections: number): SheetAnswers {
  const idMarks = {} as Record<IdColumn, number[]>;
  const idFaint = {} as Record<IdColumn, number[]>;
  const idBoxes = {} as Record<IdColumn, boolean>;
  for (const column of ID_LAYOUT) {
    idMarks[column.key] = [];
    idFaint[column.key] = [];
    idBoxes[column.key] = hasInk(front, column.box);
    for (const digit of column.digits) {
      const reading = read(bubbleCoverage(front, idBubble(column, digit)));
      if (reading === "marked") idMarks[column.key].push(digit);
      else if (reading === "faint") idFaint[column.key].push(digit);
    }
  }

  const choices: number[][] = [];
  const choicesFaint: number[][] = [];
  for (let no = 1; no <= CHOICE_COUNT; no++) {
    const marked: number[] = [];
    const faint: number[] = [];
    for (let option = 1; option <= 5; option++) {
      const reading = read(bubbleCoverage(front, choiceBubble(no, option)));
      if (reading === "marked") marked.push(option);
      else if (reading === "faint") faint.push(option);
    }
    choices.push(marked);
    choicesFaint.push(faint);
  }

  const header = Object.fromEntries(HEADER_LAYOUT.map((f) => [f.key, hasInk(front, f.rect)])) as SheetAnswers["header"];
  const essayLines = Array.from({ length: ESSAY_COUNT }, (_, i) => {
    const box = ESSAY_LAYOUT.find((e) => e.no === i + 1);
    return box ? inkLines(box.side === "front" ? front : back, box.rect) : 0;
  });

  const strayInk = [
    ...(hasInk(front, TIMING_MARKS) ? ["맨 위 검은 막대"] : []),
    ...TEACHER_ONLY.filter((spot) => hasInk(spot.side === "front" ? front : back, spot.rect)).map((spot) => spot.label),
  ];

  const doodle = (["front", "back"] as const).filter((s) => doodleInk(s === "front" ? front : back, s) >= DOODLE_MIN_PIXELS);

  return { header, idBoxes, idMarks, idFaint, choices, choicesFaint, essayLines, strayInk: [...new Set(strayInk)], doodle, corrections };
}

/** 칸 밖 잉크가 이만큼(픽셀)은 있어야 낙서로 본다 — 펜이 살짝 스친 점·짧은 선은 봐준다 */
export const DOODLE_MIN_PIXELS = 150;

/**
 * 답 쓰는 칸(인적 사항·학번·선택형·논술형 답란) 밖의 잉크 픽셀 수.
 * 선생님 칸·검은 막대는 strayInk 로 따로 알려 주므로 여기서는 세지 않는다. 칸 둘레는 넉넉히 봐준다.
 */
export function doodleInk(bitmap: InkBitmap, side: "front" | "back"): number {
  const { width, height, data } = bitmap;
  const allowed = new Uint8Array(width * height);
  const mark = (rect: Rect, pad: number) => {
    const x0 = Math.max(0, Math.floor((rect.x - pad) * width));
    const y0 = Math.max(0, Math.floor((rect.y - pad) * height));
    const x1 = Math.min(width, Math.ceil((rect.x + rect.w + pad) * width));
    const y1 = Math.min(height, Math.ceil((rect.y + rect.h + pad) * height));
    for (let y = y0; y < y1; y++) allowed.fill(1, y * width + x0, y * width + x1);
  };
  const PAD = 0.012; // 칸 둘레 여유 (그림 너비의 1.2%)

  for (const box of ESSAY_LAYOUT) if (box.side === side) mark(box.rect, PAD);
  for (const spot of TEACHER_ONLY) if (spot.side === side) mark(spot.rect, 0);
  if (side === "front") {
    mark(TIMING_MARKS, 0);
    // 인적 사항·학번은 손글씨가 칸을 넘기 쉬워서 구역 전체를 봐준다 (좌표 파일의 identityBlock).
    // 그 안의 선생님 칸(논술형 점수·결시·감독 도장)은 strayInk 가 따로 본다.
    mark(IDENTITY_BLOCK, 0);
    for (const column of ID_LAYOUT) {
      const last = idBubble(column, Math.max(...column.digits));
      mark({ x: column.box.x, y: column.box.y, w: column.box.w, h: last.y + BUBBLE.h / 2 - column.box.y }, PAD);
    }
    // 선택형: 1~20번(왼쪽), 21~40번(오른쪽) 칸 묶음. 없는 번호에 칠한 것은 choice_extra 로 따로 알린다
    for (const [first, last] of [
      [1, 20],
      [21, 40],
    ] as const) {
      const a = choiceBubble(first, 1);
      const b = choiceBubble(last, 5);
      mark({ x: a.x - BUBBLE.w, y: a.y - BUBBLE.h, w: b.x - a.x + 2 * BUBBLE.w, h: b.y - a.y + 2 * BUBBLE.h }, PAD / 2);
    }
  }

  let count = 0;
  for (let i = 0; i < width * height; i++) if (!allowed[i] && isInk(data, i * 4)) count++;
  return count;
}

/** 아무것도 안 쓴 답안지 */
export function emptySheet(): SheetAnswers {
  const columns = ID_LAYOUT.map((c) => c.key);
  return {
    header: Object.fromEntries(HEADER_LAYOUT.map((f) => [f.key, false])) as SheetAnswers["header"],
    idBoxes: Object.fromEntries(columns.map((c) => [c, false])) as SheetAnswers["idBoxes"],
    idMarks: Object.fromEntries(columns.map((c) => [c, []])) as unknown as SheetAnswers["idMarks"],
    idFaint: Object.fromEntries(columns.map((c) => [c, []])) as unknown as SheetAnswers["idFaint"],
    choices: Array.from({ length: CHOICE_COUNT }, () => []),
    choicesFaint: Array.from({ length: CHOICE_COUNT }, () => []),
    essayLines: Array.from({ length: ESSAY_COUNT }, () => 0),
    strayInk: [],
    doodle: [],
    corrections: 0,
  };
}
