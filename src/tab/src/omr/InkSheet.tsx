// 펜으로 쓰는 OMR 답안지 — 실제 답안지 그림 위에 투명 잉크 층(캔버스)을 겹친다.
//  · 펜: 검은 잉크 (컴퓨터용 싸인펜). 펜 압력에 따라 굵기가 조금 달라진다.
//  · 손가락: 화면 옮기기·두 손가락 확대 (손바닥이 닿아도 글씨가 생기지 않는다). '손가락으로 쓰기'를 켜면 손가락으로도 쓴다.
//  · 수정테이프: 흰 띠로 덮는다. 덮인 곳은 판독기가 잉크로 보지 않는다.
import { OMR_IMAGE, type Rect, type Side } from "@omr-practice/shared";
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import "./omr.css";

/** 잉크 층 해상도 — 가로 1650(기본 스캔 3300 의 절반), 세로는 답안지 그림 비율대로. 판독(칸 덮인 비율)도 이 해상도로 한다.
 *  펜 굵기·판독 기준이 이 크기에 맞춰져 있어 그림 해상도와 상관없이 같게 둔다. (이 파일은 답안지 설정 뒤에 불러온다) */
export const INK_W = 1650;
export const INK_H = Math.round((INK_W * OMR_IMAGE.height) / OMR_IMAGE.width);
/** 컴퓨터용 싸인펜 굵기 (잉크 층 픽셀). 마킹 칸은 약 12×26 */
const PEN_W = 4.5;
/** 수정테이프 폭 — 마킹 칸 높이보다 조금 넓게 */
const TAPE_W = 30;
const INK_COLOR = "#141414";
const TAPE_COLOR = "#ffffff"; // 순백 — 노란 답안지 위에서 실제 수정테이프처럼 밝게 (2026-12-02 의견)
const MAX_ZOOM = 6;

export type Tool = "pen" | "tape";

export interface InkSheetHandle {
  /** 판독용 — 앞·뒤 잉크 층 픽셀 */
  readBitmaps(): { front: ImageData; back: ImageData };
  /** 제출용 — 잉크만 담은 투명 PNG (base64, data: 머리 없이) */
  exportPng(): { front: string; back: string };
  /** 새 답안지 */
  clear(): void;
  /** 구역 하나가 화면에 꽉 차게 확대·이동 */
  goTo(rect: Rect): void;
  /** 한 구역의 잉크만 PNG(data: 주소)로 — 인적 사항을 다음 연습에 불러올 때 */
  exportRect(side: Side, rect: Rect): string;
  /** exportRect 로 받은 그림을 같은 자리에 다시 그린다 */
  importRect(side: Side, rect: Rect, dataUrl: string): Promise<void>;
  /** 한 구역의 잉크를 지운다 */
  clearRect(side: Side, rect: Rect): void;
}

export interface Highlight {
  side: Side;
  rect: Rect;
  severity: "error" | "warning" | "info";
}

interface Props {
  ref?: Ref<InkSheetHandle>;
  side: Side;
  tool: Tool;
  fingerDraw: boolean;
  readOnly?: boolean;
  highlights?: Highlight[];
  /** 학생이 쓰지 않는 칸 설명 (빗금 + 이름). 펜은 그대로 지나간다 — 써 보면 점검에서 알려 준다 */
  guides?: readonly { side: Side; rect: Rect; title: string; note: string }[];
  /** 교사 화면 — 저장된 잉크 그림 주소 (캔버스 대신 겹쳐 보인다) */
  overlays?: Partial<Record<Side, string>>;
  onCorrection?: () => void;
  onInk?: () => void;
}

interface Stroke {
  pointerId: number;
  side: Side;
  last: { x: number; y: number };
  tool: Tool;
}

export function InkSheet({ ref, side, tool, fingerDraw, readOnly, highlights = [], guides = [], overlays, onCorrection, onInk }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const canvases = useRef<Record<Side, HTMLCanvasElement | null>>({ front: null, back: null });
  const stroke = useRef<Stroke | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number } | null>(null);
  const pendingScroll = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null);
  const [zoom, setZoom] = useState(1);

  const toPixels = (rect: Rect) => ({
    x: Math.round(rect.x * INK_W),
    y: Math.round(rect.y * INK_H),
    w: Math.round(rect.w * INK_W),
    h: Math.round(rect.h * INK_H),
  });
  const context = (s: Side) => canvases.current[s]?.getContext("2d", { willReadFrequently: true }) ?? null;

  // 확대를 바꾼 뒤, 같은 지점이 같은 화면 위치에 오게 스크롤한다
  useLayoutEffect(() => {
    const target = pendingScroll.current;
    const el = viewport.current;
    if (!target || !el) return;
    const inner = el.firstElementChild as HTMLElement | null;
    const width = inner?.clientWidth ?? el.clientWidth;
    const height = inner?.clientHeight ?? el.clientHeight;
    el.scrollLeft = target.fx * width - target.px;
    el.scrollTop = target.fy * height - target.py;
    pendingScroll.current = null;
  }, [zoom, side]);

  const zoomAround = useCallback((next: number, px: number, py: number) => {
    const el = viewport.current;
    const inner = el?.querySelector<HTMLElement>(".omr-page:not([hidden])");
    if (!el || !inner) return;
    const clamped = Math.min(MAX_ZOOM, Math.max(1, next));
    pendingScroll.current = {
      fx: (el.scrollLeft + px) / inner.clientWidth,
      fy: (el.scrollTop + py) / inner.clientHeight,
      px,
      py,
    };
    setZoom(clamped);
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      readBitmaps() {
        const read = (s: Side) => context(s)?.getImageData(0, 0, INK_W, INK_H) ?? new ImageData(INK_W, INK_H);
        return { front: read("front"), back: read("back") };
      },
      exportPng() {
        const png = (s: Side) => (canvases.current[s]?.toDataURL("image/png") ?? "").replace(/^data:image\/png;base64,/, "");
        return { front: png("front"), back: png("back") };
      },
      clear() {
        for (const s of ["front", "back"] as const) context(s)?.clearRect(0, 0, INK_W, INK_H);
      },
      exportRect(s, rect) {
        const px = toPixels(rect);
        const crop = document.createElement("canvas");
        crop.width = px.w;
        crop.height = px.h;
        const source = canvases.current[s];
        if (source) crop.getContext("2d")?.drawImage(source, px.x, px.y, px.w, px.h, 0, 0, px.w, px.h);
        return crop.toDataURL("image/png");
      },
      async importRect(s, rect, dataUrl) {
        const image = new Image();
        image.src = dataUrl;
        await image.decode();
        const px = toPixels(rect);
        const ctx = context(s);
        ctx?.clearRect(px.x, px.y, px.w, px.h);
        ctx?.drawImage(image, px.x, px.y, px.w, px.h);
      },
      clearRect(s, rect) {
        const px = toPixels(rect);
        context(s)?.clearRect(px.x, px.y, px.w, px.h);
      },
      goTo(rect) {
        const el = viewport.current;
        if (!el) return;
        const sheetHeightAtFit = (el.clientWidth * OMR_IMAGE.height) / OMR_IMAGE.width;
        const next = Math.min(MAX_ZOOM, Math.max(1, Math.min(1 / rect.w, el.clientHeight / (rect.h * sheetHeightAtFit))));
        const width = el.clientWidth * next;
        const height = sheetHeightAtFit * next;
        // 구역이 화면보다 작으면 가운데에 둔다
        const px = Math.max(0, (el.clientWidth - rect.w * width) / 2);
        const py = Math.max(0, (el.clientHeight - rect.h * height) / 2);
        pendingScroll.current = { fx: rect.x, fy: rect.y, px, py };
        // 확대가 그대로여도 스크롤은 옮긴다
        if (next === zoom) {
          el.scrollLeft = rect.x * width - px;
          el.scrollTop = rect.y * height - py;
          pendingScroll.current = null;
        }
        setZoom(next);
      },
    }),
    [zoom],
  );

  // 화면 돌림·창 크기가 바뀌어도 확대 비율은 유지된다 (너비가 % 라서). 처음에는 맞춤.
  useEffect(() => setZoom(1), []);

  function canvasPoint(event: React.PointerEvent, s: Side) {
    const canvas = canvases.current[s];
    if (!canvas) return null;
    const box = canvas.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * INK_W, y: ((event.clientY - box.top) / box.height) * INK_H };
  }

  function draw(s: Side, from: { x: number; y: number }, to: { x: number; y: number }, how: Tool, pressure: number) {
    const ctx = context(s);
    if (!ctx) return;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = how === "pen" ? INK_COLOR : TAPE_COLOR;
    ctx.lineWidth = how === "pen" ? PEN_W * (0.75 + 0.5 * (pressure || 0.5)) : TAPE_W;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  const drawsWith = (event: React.PointerEvent) =>
    !readOnly && (event.pointerType === "pen" || event.pointerType === "mouse" || (event.pointerType === "touch" && fingerDraw));

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (drawsWith(event) && !stroke.current) {
      const point = canvasPoint(event, side);
      if (!point) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      stroke.current = { pointerId: event.pointerId, side, last: point, tool };
      draw(side, point, point, tool, event.pressure);
      return;
    }
    if (event.pointerType === "touch") {
      touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const current = stroke.current;
    if (current && current.pointerId === event.pointerId) {
      const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
      for (const e of events.length ? events : [event.nativeEvent]) {
        const canvas = canvases.current[current.side];
        if (!canvas) break;
        const box = canvas.getBoundingClientRect();
        const point = { x: ((e.clientX - box.left) / box.width) * INK_W, y: ((e.clientY - box.top) / box.height) * INK_H };
        draw(current.side, current.last, point, current.tool, e.pressure);
        current.last = point;
      }
      return;
    }

    const previous = touches.current.get(event.pointerId);
    if (!previous || stroke.current) return; // 펜으로 쓰는 동안 손바닥은 무시
    const el = viewport.current;
    if (!el) return;
    const now = { x: event.clientX, y: event.clientY };
    touches.current.set(event.pointerId, now);

    if (touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current) {
        const box = el.getBoundingClientRect();
        zoomAround(zoom * (distance / pinch.current.distance), (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
      }
      pinch.current = { distance };
      return;
    }
    el.scrollLeft -= now.x - previous.x;
    el.scrollTop -= now.y - previous.y;
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const current = stroke.current;
    if (current && current.pointerId === event.pointerId) {
      stroke.current = null;
      if (current.tool === "tape") onCorrection?.();
      onInk?.();
    }
    touches.current.delete(event.pointerId);
    if (touches.current.size < 2) pinch.current = null;
  }

  function onWheel(event: React.WheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey) return; // 트랙패드 확대 (Ctrl+휠)
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    zoomAround(zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15), event.clientX - box.left, event.clientY - box.top);
  }

  return (
    <div className="omr-shell">
      <div
        ref={viewport}
        className={`omr-viewport${readOnly ? " omr-readonly" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {(["front", "back"] as const).map((s) => (
          <div key={s} className="omr-page" hidden={s !== side} style={{ width: `${zoom * 100}%`, aspectRatio: `${OMR_IMAGE.width} / ${OMR_IMAGE.height}` }}>
            <img src={OMR_IMAGE[s]} alt={s === "front" ? "OMR 답안지 앞면" : "OMR 답안지 뒷면"} draggable={false} />
            {s === "front" && OMR_IMAGE.school && OMR_IMAGE.schoolRect && (
              <div
                className="omr-school"
                style={{
                  left: `${OMR_IMAGE.schoolRect.x * 100}%`,
                  top: `${OMR_IMAGE.schoolRect.y * 100}%`,
                  width: `${OMR_IMAGE.schoolRect.w * 100}%`,
                  height: `${OMR_IMAGE.schoolRect.h * 100}%`,
                  fontSize: `${((OMR_IMAGE.schoolRect.h * OMR_IMAGE.height) / OMR_IMAGE.width) * 72}cqw`,
                }}
              >
                {OMR_IMAGE.school}
              </div>
            )}
            {overlays ? (
              overlays[s] && <img className="omr-ink-image" src={overlays[s]} alt="" draggable={false} />
            ) : (
              <canvas
                ref={(el) => {
                  canvases.current[s] = el;
                }}
                width={INK_W}
                height={INK_H}
              />
            )}
            {guides
              .filter((g) => g.side === s)
              .map((g, i) => (
                <div
                  key={`g${i}`}
                  className="omr-guide"
                  style={{ left: `${g.rect.x * 100}%`, top: `${g.rect.y * 100}%`, width: `${g.rect.w * 100}%`, height: `${g.rect.h * 100}%` }}
                >
                  <b>{g.title}</b>
                  <span>{g.note}</span>
                </div>
              ))}
            {highlights
              .filter((h) => h.side === s)
              .map((h, i) => (
                <div
                  key={i}
                  className={`omr-highlight omr-${h.severity}`}
                  style={{ left: `${h.rect.x * 100}%`, top: `${h.rect.y * 100}%`, width: `${h.rect.w * 100}%`, height: `${h.rect.h * 100}%` }}
                />
              ))}
          </div>
        ))}
      </div>
      <div className="omr-zoom">
        <button type="button" aria-label="축소" onClick={() => zoomAround(zoom / 1.4, 0, 0)}>
          −
        </button>
        <button type="button" aria-label="확대" onClick={() => zoomAround(zoom * 1.4, 0, 0)}>
          +
        </button>
      </div>
    </div>
  );
}
