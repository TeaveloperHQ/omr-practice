// 시험지 위에 펜으로 쓰기 — 실제 시험처럼 고른 답에 동그라미·밑줄·계산을 한다.
// 채점하지 않고 제출하지도 않는다 (이 기기 화면에만 남는다).
//
// 시험지는 너비를 고정(PAPER_W)하고 화면에 맞게 확대·축소한다. 너비가 바뀌어도 글이 다시 줄바꿈되지 않아서
// 표시가 글과 어긋나지 않는다 — 종이 한 장처럼.
//  · 펜·마우스: 쓰기 / 손가락: 시험지 넘기기(위아래) — '손가락으로 쓰기'를 켜면 손가락으로도 쓴다
//  · 수정테이프 도구: 시험지에서는 지우개처럼 지운다
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Tool } from "./InkSheet";

const PAPER_W = 520;
const MAX_SCALE = 1.6;
const DPR = 2;
const PEN_W = 2.2;
const ERASER_W = 16;
const INK_COLOR = "#1f2937";

interface Props {
  tool: Tool;
  fingerDraw: boolean;
  readOnly?: boolean;
  children: ReactNode;
}

export function PaperInk({ tool, fingerDraw, readOnly, children }: Props) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; last: { x: number; y: number }; tool: Tool } | null>(null);
  const finger = useRef<{ id: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(0);
  const scroller = useRef<HTMLElement | null>(null);

  // 화면 너비에 맞춰 확대·축소
  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    // 시험지를 넘기는(스크롤) 상자. 스크롤 막대 자리를 늘 비워 둔다 — 안 그러면 시험지 높이가 상자 높이와 거의 같을 때
    // 막대가 생김 → 너비 줄어 시험지 작아짐 → 막대 사라짐 → 너비 늘어 시험지 커짐 … 이 매 프레임 되풀이되어 화면이 떨린다.
    scroller.current = scrollParent(el);
    if (scroller.current) scroller.current.style.scrollbarGutter = "stable";
    const update = () => setScale(Math.min(MAX_SCALE, el.clientWidth / PAPER_W));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 시험지 높이 — 바뀌면(글꼴을 늦게 받는 등) 잉크를 지키며 캔버스를 늘린다
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const update = () => setHeight(el.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c || height === 0) return;
    const want = Math.ceil(height * DPR);
    if (c.height === want) return;
    const keep = c.height > 0 ? c.getContext("2d")?.getImageData(0, 0, c.width, c.height) : undefined;
    c.width = PAPER_W * DPR;
    c.height = want;
    if (keep) c.getContext("2d")?.putImageData(keep, 0, 0);
  }, [height]);

  function point(event: { clientX: number; clientY: number }) {
    const box = canvas.current!.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * PAPER_W * DPR, y: ((event.clientY - box.top) / box.height) * height * DPR };
  }

  function draw(from: { x: number; y: number }, to: { x: number; y: number }, how: Tool, pressure: number) {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = how === "pen" ? "source-over" : "destination-out";
    ctx.strokeStyle = INK_COLOR;
    ctx.lineWidth = (how === "pen" ? PEN_W * (0.75 + 0.5 * (pressure || 0.5)) : ERASER_W) * DPR;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  const drawsWith = (event: React.PointerEvent) =>
    !readOnly && (event.pointerType === "pen" || event.pointerType === "mouse" || (event.pointerType === "touch" && fingerDraw));

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (drawsWith(event) && !stroke.current) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      const p = point(event);
      event.currentTarget.setPointerCapture(event.pointerId);
      stroke.current = { id: event.pointerId, last: p, tool };
      draw(p, p, tool, event.pressure);
      return;
    }
    if (event.pointerType === "touch" && !stroke.current) {
      finger.current = { id: event.pointerId, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const current = stroke.current;
    if (current && current.id === event.pointerId) {
      const events = event.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const e of events.length ? events : [event.nativeEvent]) {
        const p = point(e);
        draw(current.last, p, current.tool, e.pressure);
        current.last = p;
      }
      return;
    }
    // 손가락 한 개로 시험지 넘기기 (펜으로 쓰는 동안 손바닥은 무시)
    const f = finger.current;
    if (f && f.id === event.pointerId && !stroke.current) {
      if (scroller.current) scroller.current.scrollTop -= event.clientY - f.y;
      f.y = event.clientY;
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (stroke.current?.id === event.pointerId) stroke.current = null;
    if (finger.current?.id === event.pointerId) finger.current = null;
  }

  return (
    <div ref={outer} className="paper-ink" style={{ height: height * scale }}>
      <div
        ref={inner}
        className="paper-ink-sheet"
        style={{ width: PAPER_W, transform: `scale(${scale})` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {children}
        <canvas ref={canvas} className="paper-ink-layer" />
      </div>
    </div>
  );
}

/** 위아래로 스크롤되는 가장 가까운 조상 */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}
