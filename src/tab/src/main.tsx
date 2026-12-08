import { configureLayout, DEFAULT_LAYOUT, layoutProblem, type SheetLayout } from "@omr-practice/shared";
import { createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./brand.css";

/** 교실 서버의 '답안지 설정' (학교 이름 · 답안지 그림 · 좌표 파일) */
export interface SheetInfo {
  school: string;
  front: string;
  back: string;
  layout: SheetLayout | null;
  custom: { front: boolean; back: boolean; layout: boolean };
}

async function loadSheet(): Promise<void> {
  try {
    const response = await fetch("/api/local/sheet");
    if (!response.ok) return; // 서버 없이 화면만(/demo) — 기본 답안지
    const sheet = (await response.json()) as SheetInfo;
    const problem = sheet.layout ? layoutProblem(sheet.layout) : null;
    if (problem) console.warn("답안지 좌표 파일을 쓰지 않습니다:", problem);
    configureLayout(sheet.layout && !problem ? sheet.layout : DEFAULT_LAYOUT, { front: sheet.front, back: sheet.back, school: sheet.school });
  } catch {
    /* 기본 답안지 */
  }
}

// 답안지 자리를 먼저 정한 뒤 화면 코드를 불러온다 — 화면 모듈 일부가 불러올 때 자리를 계산해 둔다.
await loadSheet();
const { App } = await import("./App");
createRoot(document.getElementById("root")!).render(createElement(StrictMode, null, createElement(App)));
