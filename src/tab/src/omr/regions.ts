// 답안지에서 확대해 볼 구역과, 실수 자리를 그림 위에 표시할 네모.
import {
  boxToRect,
  BUBBLE,
  choiceBubble,
  ESSAY_LAYOUT,
  HEADER_LAYOUT,
  ID_LAYOUT,
  IDENTITY_BLOCK,
  idBubble,
  LAYOUT,
  TEACHER_ONLY,
  TIMING_MARKS,
  type PracticeSet,
  type Rect,
  type Side,
} from "@omr-practice/shared";

// 이 파일은 답안지 설정(configureLayout)이 끝난 뒤에 불러온다 (main.tsx 가 App 을 늦게 불러온다).
const W = LAYOUT.base.width;
const H = LAYOUT.base.height;

export interface Region {
  key: string;
  label: string;
  side: Side;
  rect: Rect;
}

export const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };

/** 이 연습에서 차례로 볼 구역 — 인적 사항 → 학번 → 선택형(10문항씩) → 논술형 */
export function regionsFor(set: PracticeSet): Region[] {
  const regions: Region[] = [
    { key: "header", label: "인적 사항", side: "front", rect: boxToRect(LAYOUT.zoom.header) },
    { key: "id", label: "학년·반·번호", side: "front", rect: boxToRect(LAYOUT.zoom.id) },
  ];
  const count = set.choices.length;
  const chunks = [...LAYOUT.zoom.choice].sort((a, b) => a.from - b.from).map((c) => ({ from: c.from, rect: boxToRect(c.rect) }));
  for (const [i, chunk] of chunks.entries()) {
    if (chunk.from > count) break;
    const to = Math.min((chunks[i + 1]?.from ?? count + 1) - 1, count);
    regions.push({ key: `choice-${chunk.from}`, label: `선택형 ${chunk.from}~${to}`, side: "front", rect: chunk.rect });
  }
  if (set.essays.some((e) => e.no <= 3)) {
    regions.push({ key: "essay-front", label: "논술형 1~3 (앞면)", side: "front", rect: boxToRect(LAYOUT.zoom.essayFront) });
  }
  if (set.essays.some((e) => e.no >= 4)) {
    regions.push({ key: "essay-back", label: "논술형 4~7 (뒷면)", side: "back", rect: FULL });
  }
  return regions;
}

/** 점검 결과의 `where` (`choice.3`, `id.numOnes` …) → 그림 위 네모 */
export function rectOfWhere(where: string): { side: Side; rect: Rect } | null {
  const [kind, key] = where.split(".");
  if (!key) return null;
  const pad = (rect: Rect, px = 6): Rect => ({ x: rect.x - px / W, y: rect.y - px / H, w: rect.w + (2 * px) / W, h: rect.h + (2 * px) / H });

  if (kind === "header") {
    const field = HEADER_LAYOUT.find((f) => f.key === key);
    return field ? { side: "front", rect: pad(field.rect) } : null;
  }
  if (kind === "id") {
    const column = ID_LAYOUT.find((c) => c.key === key);
    if (!column) return null;
    const top = column.box.y;
    const last = idBubble(column, Math.max(...column.digits));
    return {
      side: "front",
      rect: pad({ x: column.box.x, y: top, w: column.box.w, h: last.y + BUBBLE.h / 2 - top }),
    };
  }
  if (kind === "choice") {
    const no = Number(key);
    const first = choiceBubble(no, 1);
    const last = choiceBubble(no, 5);
    return {
      side: "front",
      rect: pad({ x: first.x - BUBBLE.w, y: first.y - BUBBLE.h * 0.75, w: last.x - first.x + BUBBLE.w * 2, h: BUBBLE.h * 1.5 }),
    };
  }
  if (kind === "essay") {
    const box = ESSAY_LAYOUT.find((e) => e.no === Number(key));
    return box ? { side: box.side, rect: box.rect } : null;
  }
  return null;
}

/** 실수 자리가 들어 있는 구역 (피드백에서 '답안지에서 보기') */
export function regionOfWhere(regions: Region[], where: string): Region | undefined {
  const spot = rectOfWhere(where);
  if (!spot) return undefined;
  const cx = spot.rect.x + spot.rect.w / 2;
  const cy = spot.rect.y + spot.rect.h / 2;
  return regions.find(
    (region) =>
      region.side === spot.side &&
      cx >= region.rect.x &&
      cx <= region.rect.x + region.rect.w &&
      cy >= region.rect.y &&
      cy <= region.rect.y + region.rect.h,
  );
}

/** 학생이 쓰지 않는 칸 — 답안지 위에 설명을 겹쳐 보여 준다 */
export interface Guide {
  side: Side;
  rect: Rect;
  title: string;
  note: string;
}

const GUIDE_NOTES: Record<string, string> = {
  총점: "선생님이 채점한 뒤 총점을 써요",
  "논술형 점수": "선생님이 논술형 점수를 칠해요",
  결시: "시험에 빠진 학생 표시 (감독 선생님)",
  "감독 교사 도장": "감독 선생님이 도장을 찍어요",
  점수: "선생님이 이 문항 점수를 써요",
};

export const GUIDES: readonly Guide[] = [
  { side: "front", rect: TIMING_MARKS, title: "검은 막대", note: "기계가 읽는 표시 — 아무것도 쓰지 않아요" },
  ...TEACHER_ONLY.map((spot) => ({ side: spot.side, rect: spot.rect, title: spot.label, note: GUIDE_NOTES[spot.label] ?? "선생님이 쓰는 칸" })),
];

/** 인적 사항 + 학년·반·번호 구역 (앞면 왼쪽). 한 번 바르게 쓰면 다음 연습에 불러온다 */
export const IDENTITY_RECT: Rect = IDENTITY_BLOCK;
/** 그 구역 안의 선생님 칸 — 불러올 때는 비워 둔다 */
export const IDENTITY_TEACHER_CELLS: readonly Rect[] = TEACHER_ONLY.filter(
  (spot) => spot.side === "front" && spot.rect.x < IDENTITY_RECT.x + IDENTITY_RECT.w && spot.rect.y < IDENTITY_RECT.y + IDENTITY_RECT.h,
).map((spot) => spot.rect);
