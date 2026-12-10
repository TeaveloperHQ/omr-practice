// 안내 카드 예시 — 실제 답안지 그림에서 논술형 칸 하나를 잘라 보여 주고, 그 칸의 글 쓰는 자리에 손글씨 예시를 얹는다.
// 그림·좌표는 지금 쓰는 답안지(교실 서버의 '답안지 설정')를 따른다. 번호 칸이 보이게 왼쪽을 조금 넓게 자른다.
import { LAYOUT, OMR_IMAGE } from "@omr-practice/shared";
import type { ReactNode } from "react";

type Box = [number, number, number, number];

const INK = "#141414";
const NOTE = "#1d4ed8";

/** 논술형 no 번 칸을 자를 자리와 글 쓰는 자리 (기본 좌표 = LAYOUT.base 픽셀) */
function essayBoxes(no: number) {
  const essay = LAYOUT.essay.find((e) => e.no === no) ?? LAYOUT.essay[0]!;
  const frame = (essay.frame ?? essay.rect) as Box;
  const { width: W, height: H } = LAYOUT.base;
  const crop: Box = [
    Math.max(0, frame[0] - W * 0.03), // 왼쪽 번호 칸
    Math.max(0, frame[1] - H * 0.006),
    Math.min(W, frame[2] + W * 0.004),
    Math.min(H, frame[3] + H * 0.006),
  ];
  return { side: essay.side, crop, rect: essay.rect as Box };
}

interface Props {
  /** 논술형 칸 번호 (1~7) */
  no: number;
  /** 화면에 보일 너비 (px) */
  width: number;
  /** 칸에 쓴 손글씨 (줄바꿈은 \n) */
  children?: ReactNode;
  /** 크게 X (많이 틀려서 옮겨 쓴 칸) */
  crossed?: boolean;
  /** 칸 오른쪽 아래에 쓴 말 (예: '5번 칸에 씀') */
  note?: string;
}

export function EssayOnSheet({ no, width, children, crossed, note }: Props) {
  const { side, crop, rect } = essayBoxes(no);
  const [cx1, cy1, cx2, cy2] = crop;
  const cw = cx2 - cx1;
  const ch = cy2 - cy1;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  // 글씨 크기: 답안지 기본 좌표로 약 56 (2000 너비 기준) — 자른 너비에 대한 비율(cqw)로 바꾼다
  const font = `${(56 / cw) * 100}cqw`;
  const area = {
    left: pct(rect[0] - cx1 + 14, cw),
    top: pct(rect[1] - cy1 + 8, ch),
    width: pct(rect[2] - rect[0] - 28, cw),
    height: pct(rect[3] - rect[1] - 16, ch),
  };

  return (
    <div
      role="img"
      aria-label={`답안지 논술형 ${no}번 칸 예시`}
      style={{ position: "relative", width, aspectRatio: `${cw} / ${ch}`, overflow: "hidden", containerType: "inline-size", borderRadius: 4, boxShadow: "0 0 0 1px #d4d4d4" }}
    >
      <img
        src={OMR_IMAGE[side]}
        alt=""
        draggable={false}
        style={{ position: "absolute", width: pct(LAYOUT.base.width, cw), left: pct(-cx1, cw), top: pct(-cy1, ch), maxWidth: "none" }}
      />
      <div
        style={{
          position: "absolute",
          ...area,
          fontFamily: "'Nanum Pen Script', 'Segoe Print', cursive",
          fontSize: font,
          lineHeight: 1.45,
          color: INK,
          whiteSpace: "pre-line",
        }}
      >
        {children}
      </div>
      {crossed && (
        <svg style={{ position: "absolute", ...area }} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path d="M3 5 L97 95 M97 5 L3 95" stroke={INK} strokeWidth={1.6} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} />
        </svg>
      )}
      {note && (
        <div style={{ position: "absolute", right: pct(cx2 - rect[2] + 20, cw), bottom: pct(cy2 - rect[3] + 6, ch), fontFamily: "'Nanum Pen Script', 'Segoe Print', cursive", fontSize: font, color: NOTE, background: "#fffde8cc" }}>
          {note}
        </div>
      )}
    </div>
  );
}

/** 손글씨 가운데 표시(머리말·화살표 등)를 파란색으로 */
export function InkNote({ children }: { children: ReactNode }) {
  return <span style={{ color: NOTE }}>{children}</span>;
}
