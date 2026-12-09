// OMR 답안지(앞·뒤 스캔) 위의 자리.
//
// 학교마다 답안지가 조금씩 다르므로 자리는 **설정(SheetLayout, JSON)** 이다. 기본값(DEFAULT_LAYOUT)은
// 선택형 40 · 학년/반/번호 5열 · 논술형 7칸(앞 3 · 뒤 4) 답안지를 3300×2550 으로 스캔한 그림에서 잰 값이다.
// 교사가 교사 화면 '답안지 설정'에서 그림과 좌표 파일을 바꾸면, 화면이 시작할 때 configureLayout() 으로 갈아 끼운다.
//
// 좌표 파일의 값은 base(기본 2000×1545) 크기로 줄인 그림에서 잰 픽셀이고, 코드에서는 그림 너비·높이에 대한
// 비율(0~1)로 바꿔 쓴다. 그래서 그림 해상도와 상관없이 그림 위에 겹쳐 그린다.
// (기본값은 2026-12-02 원본 스캔 위에 겹쳐 그려 칸과 맞는 것을 확인했다.)
import type { HeaderField, IdColumn } from "./types.js";

export type Side = "front" | "back";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

/** 좌표 파일의 네모 — base 픽셀 [x1, y1, x2, y2] */
export type Box = [number, number, number, number];

/** 답안지 좌표 파일 (omr-layout.json). 구성(선택형 40·학번 5열·논술형 7칸)은 고정, 자리만 바꾼다. */
export interface SheetLayout {
  /** 좌표를 잰 그림 크기 (값은 이 크기 기준 픽셀) */
  base: { width: number; height: number };
  /** 답안지 그림의 가로·세로 비율 (펜 층 크기를 정한다) */
  image: { width: number; height: number };
  /** 학교 이름을 써 넣을 자리 (앞면). 없으면 쓰지 않는다 */
  school?: Box | null;
  /** 마킹 칸(세로 타원) 하나의 크기 */
  bubble: { w: number; h: number };
  /** 선택형: 1번 줄 가운데 y · 줄 간격 · 1~20번 보기 ①~⑤ x · 21~40번 보기 x */
  choice: { rowY0: number; rowStep: number; left: number[]; right: number[] };
  /** 학년·반·번호: 숫자 0 줄 가운데 y · 간격 · 열마다 x, 인쇄된 숫자, 위 네모 칸 */
  id: { digitY0: number; digitStep: number; columns: { key: IdColumn; x: number; digits: number[]; box: Box }[] };
  /** 손으로 쓰는 칸 (학기·차·학년·반·번·성명·과목명) */
  header: { key: HeaderField; rect: Box }[];
  /** 논술형 1~7 답란 (점수 칸은 빼고) */
  /** 논술형 답란. rect = 글 쓰는 자리(줄 수를 센다), frame = 인쇄된 테두리(이 밖으로 넘어가면 '칸을 넘어감'). frame 이 없으면 rect */
  essay: { no: number; side: Side; rect: Box; frame?: Box }[];
  /** 학생이 손대면 안 되는 선생님 칸 */
  teacherOnly: { side: Side; label: string; rect: Box }[];
  /** 맨 위 검은 막대 (기계가 읽는 표시) */
  timingMarks: Box;
  /** 인적 사항 + 학년·반·번호 구역 — 한 번 바르게 쓰면 다음 단계에 불러온다, 낙서 점검에서 봐준다 */
  identityBlock: Box;
  /** 화면에서 차례로 확대해 볼 구역 */
  zoom: { header: Box; id: Box; choice: { from: number; rect: Box }[]; essayFront: Box };
}

export const DEFAULT_LAYOUT: SheetLayout = {
  base: { width: 2000, height: 1545 },
  image: { width: 3300, height: 2550 },
  school: [55, 100, 430, 180],
  bubble: { w: 15, h: 32 },
  choice: { rowY0: 335, rowStep: 60.37, left: [520, 548, 577, 606, 635], right: [720, 749, 778, 807, 836] },
  id: {
    digitY0: 728,
    digitStep: 60.4,
    columns: [
      { key: "grade", x: 78, digits: [1, 2, 3], box: [60, 550, 102, 610] },
      { key: "clsTens", x: 125, digits: [0, 1], box: [105, 550, 147, 610] },
      { key: "clsOnes", x: 170, digits: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], box: [150, 550, 192, 610] },
      { key: "numTens", x: 216, digits: [0, 1, 2, 3, 4], box: [196, 550, 238, 610] },
      { key: "numOnes", x: 261, digits: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], box: [241, 550, 283, 610] },
    ],
  },
  header: [
    { key: "semester", rect: [62, 196, 125, 240] },
    { key: "round", rect: [165, 196, 236, 240] },
    { key: "grade", rect: [88, 288, 165, 332] },
    { key: "cls", rect: [215, 288, 292, 332] },
    { key: "number", rect: [325, 288, 397, 332] },
    { key: "name", rect: [148, 380, 420, 424] },
    { key: "subject", rect: [150, 470, 420, 514] },
  ],
  essay: [
    // frame 은 스캔의 인쇄된 선을 재서 맞춤 (2026-12-10)
    { no: 1, side: "front", rect: [950, 250, 1955, 578], frame: [943, 243, 1962, 667] },
    { no: 2, side: "front", rect: [950, 672, 1955, 1001], frame: [943, 667, 1962, 1090] },
    { no: 3, side: "front", rect: [950, 1095, 1955, 1424], frame: [943, 1090, 1962, 1512] },
    { no: 4, side: "back", rect: [130, 155, 993, 715], frame: [122, 148, 999, 806] },
    { no: 5, side: "back", rect: [130, 811, 993, 1372], frame: [122, 806, 999, 1461] },
    { no: 6, side: "back", rect: [1063, 155, 1926, 715], frame: [1056, 148, 1932, 806] },
    { no: 7, side: "back", rect: [1063, 811, 1926, 1372], frame: [1056, 806, 1932, 1461] },
  ],
  teacherOnly: [
    { side: "front", label: "총점", rect: [1678, 68, 1962, 168] },
    { side: "front", label: "논술형 점수", rect: [287, 548, 421, 1300] },
    { side: "front", label: "결시", rect: [58, 940, 148, 1300] },
    { side: "front", label: "감독 교사 도장", rect: [58, 1333, 421, 1512] },
    { side: "front", label: "점수", rect: [1828, 582, 1960, 665] },
    { side: "front", label: "점수", rect: [1828, 1005, 1960, 1088] },
    { side: "front", label: "점수", rect: [1828, 1428, 1960, 1510] },
    { side: "back", label: "점수", rect: [864, 720, 998, 804] },
    { side: "back", label: "점수", rect: [864, 1376, 998, 1460] },
    { side: "back", label: "점수", rect: [1798, 720, 1931, 804] },
    { side: "back", label: "점수", rect: [1798, 1376, 1931, 1460] },
  ],
  timingMarks: [70, 40, 850, 80],
  identityBlock: [40, 180, 440, 1310],
  zoom: {
    header: [40, 180, 440, 530],
    id: [40, 530, 440, 1310],
    choice: [
      { from: 1, rect: [455, 245, 662, 912] },
      { from: 11, rect: [455, 905, 662, 1515] },
      { from: 21, rect: [655, 245, 862, 912] },
      { from: 31, rect: [655, 905, 862, 1515] },
    ],
    essayFront: [890, 180, 1965, 1515],
  },
};

const ID_LABELS: Record<IdColumn, string> = {
  grade: "학년",
  clsTens: "반(십의 자리)",
  clsOnes: "반(일의 자리)",
  numTens: "번호(십의 자리)",
  numOnes: "번호(일의 자리)",
};
const HEADER_LABELS: Record<HeaderField, { label: string; numeric: boolean }> = {
  semester: { label: "학기", numeric: true },
  round: { label: "차", numeric: true },
  grade: { label: "학년", numeric: true },
  cls: { label: "반", numeric: true },
  number: { label: "번", numeric: true },
  name: { label: "성명", numeric: false },
  subject: { label: "과목명", numeric: false },
};

export interface IdColumnLayout {
  key: IdColumn;
  label: string;
  x: number;
  /** 이 열에 인쇄된 숫자 */
  digits: readonly number[];
  /** 마킹 위 네모 칸 (숫자를 손으로 쓰는 곳) */
  box: Rect;
}

/** 답안지 그림 — 크기(비율)·주소·학교 이름. 교실 서버의 '답안지 설정'을 따른다 */
export interface OmrImage {
  width: number;
  height: number;
  front: string;
  back: string;
  /** 그림 위에 써 넣을 학교 이름 (빈칸이면 쓰지 않는다) */
  school: string;
  schoolRect: Rect | null;
}

// 지금 쓰는 자리 — configureLayout() 이 바꾼다 (ES 모듈 export 는 살아 있는 연결이라 가져다 쓰는 쪽에도 바로 보인다).
export let LAYOUT: SheetLayout = DEFAULT_LAYOUT;
export let OMR_IMAGE: OmrImage;
export let BUBBLE: { w: number; h: number };
export let ID_LAYOUT: readonly IdColumnLayout[];
export let HEADER_LAYOUT: readonly { key: HeaderField; label: string; rect: Rect; numeric: boolean }[];
export let ESSAY_LAYOUT: readonly { no: number; side: Side; rect: Rect; frame: Rect }[];
export let TEACHER_ONLY: readonly { side: Side; label: string; rect: Rect }[];
/** 맨 위 검은 막대 (기계가 읽는 표시) — 낙서 금지 */
export let TIMING_MARKS: Rect;
/** 인적 사항 + 학년·반·번호 구역 */
export let IDENTITY_BLOCK: Rect;

/** base 픽셀 네모 → 비율 */
export function boxToRect([x1, y1, x2, y2]: Box, layout: SheetLayout = LAYOUT): Rect {
  const { width: W, height: H } = layout.base;
  return { x: x1 / W, y: y1 / H, w: (x2 - x1) / W, h: (y2 - y1) / H };
}

const point = (x: number, y: number): Point => ({ x: x / LAYOUT.base.width, y: y / LAYOUT.base.height });

/** 좌표 파일이 쓸 수 있는 꼴인지 — 아니면 그 이유 (null = 괜찮음) */
export function layoutProblem(value: unknown): string | null {
  const l = value as SheetLayout;
  const isBox = (b: unknown) => Array.isArray(b) && b.length === 4 && b.every((n) => typeof n === "number" && Number.isFinite(n));
  const nums = (a: unknown, n: number) => Array.isArray(a) && a.length === n && a.every((v) => typeof v === "number" && Number.isFinite(v));
  if (!l || typeof l !== "object") return "JSON 객체가 아닙니다.";
  if (!(l.base?.width > 0 && l.base?.height > 0)) return "base(좌표를 잰 그림 크기)가 없습니다.";
  if (!(l.image?.width > 0 && l.image?.height > 0)) return "image(그림 가로·세로)가 없습니다.";
  if (!(l.bubble?.w > 0 && l.bubble?.h > 0)) return "bubble(마킹 칸 크기)이 없습니다.";
  if (!l.choice || !nums(l.choice.left, 5) || !nums(l.choice.right, 5) || !(l.choice.rowStep > 0)) return "choice 는 left·right 에 보기 5개씩, rowY0·rowStep 이 있어야 합니다.";
  const idKeys = Object.keys(ID_LABELS);
  if (!l.id || !(l.id.digitStep > 0) || !Array.isArray(l.id.columns) || l.id.columns.length !== 5 || l.id.columns.some((c, i) => c.key !== idKeys[i] || !isBox(c.box) || !Array.isArray(c.digits) || c.digits.length === 0)) {
    return `id.columns 는 ${idKeys.join("·")} 차례로 5열이어야 합니다.`;
  }
  const headerKeys = Object.keys(HEADER_LABELS);
  if (!Array.isArray(l.header) || l.header.length !== headerKeys.length || !headerKeys.every((k) => l.header.some((h) => h.key === k && isBox(h.rect)))) {
    return `header 는 ${headerKeys.join("·")} 7칸이어야 합니다.`;
  }
  if (!Array.isArray(l.essay) || l.essay.length !== 7 || ![1, 2, 3, 4, 5, 6, 7].every((no) => l.essay.some((e) => e.no === no && (e.side === "front" || e.side === "back") && isBox(e.rect) && (e.frame == null || isBox(e.frame))))) {
    return "essay 는 논술형 1~7번 칸이 모두 있어야 합니다.";
  }
  if (!Array.isArray(l.teacherOnly) || l.teacherOnly.some((t) => (t.side !== "front" && t.side !== "back") || typeof t.label !== "string" || !isBox(t.rect))) return "teacherOnly 가 올바르지 않습니다.";
  if (!isBox(l.timingMarks) || !isBox(l.identityBlock)) return "timingMarks·identityBlock 이 없습니다.";
  if (l.school != null && !isBox(l.school)) return "school 은 [x1, y1, x2, y2] 이어야 합니다.";
  if (!l.zoom || !isBox(l.zoom.header) || !isBox(l.zoom.id) || !isBox(l.zoom.essayFront) || !Array.isArray(l.zoom.choice) || l.zoom.choice.some((c) => !(c.from >= 1) || !isBox(c.rect))) {
    return "zoom 이 올바르지 않습니다.";
  }
  return null;
}

/** 답안지 자리·그림을 바꾼다. 화면이 그려지기 전에 부른다 (기본값으로 이미 한 번 불려 있다). */
export function configureLayout(layout: SheetLayout = DEFAULT_LAYOUT, image: { front?: string; back?: string; school?: string } = {}): void {
  LAYOUT = layout;
  const rect = (b: Box) => boxToRect(b, layout);
  OMR_IMAGE = {
    width: layout.image.width,
    height: layout.image.height,
    front: image.front ?? "/omr/front.jpg",
    back: image.back ?? "/omr/back.jpg",
    school: image.school ?? "",
    schoolRect: layout.school ? rect(layout.school) : null,
  };
  BUBBLE = { w: layout.bubble.w / layout.base.width, h: layout.bubble.h / layout.base.height };
  ID_LAYOUT = layout.id.columns.map((c) => ({ key: c.key, label: ID_LABELS[c.key], x: c.x, digits: c.digits, box: rect(c.box) }));
  HEADER_LAYOUT = (Object.keys(HEADER_LABELS) as HeaderField[]).map((key) => {
    const field = layout.header.find((h) => h.key === key);
    return { key, ...HEADER_LABELS[key], rect: rect(field?.rect ?? [0, 0, 0, 0]) };
  });
  ESSAY_LAYOUT = [...layout.essay].sort((a, b) => a.no - b.no).map((e) => ({ no: e.no, side: e.side, rect: rect(e.rect), frame: rect(e.frame ?? e.rect) }));
  TEACHER_ONLY = layout.teacherOnly.map((t) => ({ side: t.side, label: t.label, rect: rect(t.rect) }));
  TIMING_MARKS = rect(layout.timingMarks);
  IDENTITY_BLOCK = rect(layout.identityBlock);
}
configureLayout();

/** 선택형 `no`번(1~40) 문항의 `option`번(1~5) 칸 가운데 */
export function choiceBubble(no: number, option: number): Point {
  const { choice } = LAYOUT;
  const column = no <= 20 ? choice.left : choice.right;
  const row = (no - 1) % 20;
  return point(column[option - 1] ?? 0, choice.rowY0 + row * choice.rowStep);
}

export function idBubble(column: IdColumnLayout, digit: number): Point {
  return point(column.x, LAYOUT.id.digitY0 + digit * LAYOUT.id.digitStep);
}
