import { Eraser20Regular, Pen20Regular } from "@fluentui/react-icons";
import {
  Button,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Spinner,
  Switch,
  Tab,
  TabList,
  ToggleButton,
  tokens,
} from "@fluentui/react-components";
import { checkSheet, identityFromStudentId, readSheet, type CheckResultData, type PracticeSet, type Side } from "@omr-practice/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, type ApiClient } from "../api/client";
import { InkSheet, type Highlight, type InkSheetHandle, type Tool } from "../omr/InkSheet";
import { PaperInk } from "../omr/PaperInk";
import { GUIDES, IDENTITY_RECT, IDENTITY_TEACHER_CELLS, rectOfWhere, regionOfWhere, regionsFor } from "../omr/regions";
import { ExamPaper } from "./ExamPaper";
import { Feedback } from "./Feedback";
import { LessonCard } from "./LessonCard";

const useStyles = makeStyles({
  root: { display: "flex", flexDirection: "column", height: "100dvh", gap: tokens.spacingVerticalS, boxSizing: "border-box", padding: tokens.spacingVerticalS },
  toolbar: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalS, alignItems: "center" },
  regions: { display: "flex", gap: tokens.spacingHorizontalXS, overflowX: "auto", flexShrink: 0, paddingBottom: "2px" },
  body: { flex: 1, minHeight: 0, display: "grid", gap: tokens.spacingHorizontalM },
  wide: { gridTemplateColumns: "minmax(300px, 2fr) 3fr" },
  narrow: { gridTemplateColumns: "1fr" },
  panel: { minHeight: 0, overflowY: "auto" },
  spacer: { flex: 1 },
});

/** 태블릿 가로 화면이면 시험지와 답안지를 나란히, 폰·세로면 번갈아 */
function useWide(): boolean {
  const query = "(min-width: 900px)";
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setWide(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return wide;
}

const FINGER_KEY = "omr-practice.fingerDraw";
const GUIDES_KEY = "omr-practice.showGuides";
/** 한 번 바르게 쓴 인적 사항·학번 잉크 (이 기기, 학생마다) — 다음 단계부터 불러온다 */
const identityKey = (studentId: string | null) => `omr-practice.identity.${studentId ?? "guest"}`;
const IDENTITY_CODES = /^(header_|id_)/;

export type PracticeMode = { kind: "server"; api: ApiClient } | { kind: "demo" };

interface Props {
  set: PracticeSet;
  mode: PracticeMode;
  /** 학번 (체험에서는 null — 학번이 맞는지는 보지 않는다) */
  studentId: string | null;
  onBack: () => void;
  /** 다음 단계 (캠페인처럼 통과하면 넘어간다) */
  onNext?: () => void;
  nextTitle?: string;
}

export function Practice({ set, mode, studentId, onBack, onNext, nextTitle }: Props) {
  const styles = useStyles();
  const wide = useWide();
  const sheet = useRef<InkSheetHandle>(null);
  const regions = useMemo(() => regionsFor(set), [set]);

  const [phase, setPhase] = useState<"lesson" | "writing" | "result">("lesson");
  const [pane, setPane] = useState<"paper" | "sheet">("paper");
  const [side, setSide] = useState<Side>("front");
  const [tool, setTool] = useState<Tool>("pen");
  const [fingerDraw, setFingerDraw] = useState(() => localStorage.getItem(FINGER_KEY) === "1");
  const [corrections, setCorrections] = useState(0);
  const [regionKey, setRegionKey] = useState(regions[0]?.key ?? "");
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<{ data: CheckResultData; attempt: number | null }>();

  // 학생이 쓰지 않는 칸(총점·점수·결시·감독 도장·검은 막대) 설명 — 처음에는 켜 둔다
  const [showGuides, setShowGuides] = useState(() => localStorage.getItem(GUIDES_KEY) !== "0");

  useEffect(() => localStorage.setItem(FINGER_KEY, fingerDraw ? "1" : "0"), [fingerDraw]);
  useEffect(() => localStorage.setItem(GUIDES_KEY, showGuides ? "1" : "0"), [showGuides]);

  // 캠페인처럼 — 인적 사항·학번은 1단계에서 익힌다. 한 번 바르게 써서 냈으면 2단계부터 미리 채워 준다
  const savedIdentity = set.step > 1 ? localStorage.getItem(identityKey(studentId)) : null;
  const [prefilled, setPrefilled] = useState(false);

  async function fillIdentity(): Promise<boolean> {
    const handle = sheet.current;
    if (!handle || !savedIdentity) return false;
    try {
      await handle.importRect("front", IDENTITY_RECT, savedIdentity);
      for (const cell of IDENTITY_TEACHER_CELLS) handle.clearRect("front", cell);
      return true;
    } catch {
      return false;
    }
  }

  function clearIdentity() {
    sheet.current?.clearRect("front", IDENTITY_RECT);
    setPrefilled(false);
    showRegion(regions[0]?.key ?? "");
  }

  function showRegion(key: string) {
    const region = regions.find((r) => r.key === key);
    if (!region) return;
    setRegionKey(key);
    setSide(region.side);
    if (!wide) setPane("sheet");
    // 면을 바꾼 뒤 그려진 다음에 이동한다
    requestAnimationFrame(() => sheet.current?.goTo(region.rect));
  }

  function start() {
    setPhase("writing");
    setPane("paper");
    requestAnimationFrame(async () => {
      const filled = await fillIdentity();
      setPrefilled(filled);
      // 미리 채웠으면 인적 사항·학번 구역은 건너뛰고 이 단계에서 할 곳부터 보여 준다
      const first = filled ? regions.find((r) => r.key !== "header" && r.key !== "id") : regions[0];
      showRegion(first?.key ?? "");
    });
  }

  async function submit() {
    const handle = sheet.current;
    if (!handle) return;
    setSubmitting(true);
    setError(undefined);
    try {
      const { front, back } = handle.readBitmaps();
      const answers = readSheet(front, back, corrections);
      let data: CheckResultData;
      let attempt: number | null = null;
      if (mode.kind === "server") {
        const response = await mode.api.submit({ setId: set.id, sheet: answers, ink: handle.exportPng() });
        data = response.result;
        attempt = response.attempt;
      } else {
        data = checkSheet(set, answers, studentId ? identityFromStudentId(studentId) : null);
      }
      setResult({ data, attempt });
      // 인적 사항·학번을 실수 없이 썼으면 기억해 둔다 (다음 단계부터 미리 채움)
      if (!data.issues.some((i) => IDENTITY_CODES.test(i.code))) {
        localStorage.setItem(identityKey(studentId), handle.exportRect("front", IDENTITY_RECT));
      }
      setHighlights(
        data.issues.flatMap((issue) => {
          const spot = issue.where ? rectOfWhere(issue.where) : null;
          return spot ? [{ ...spot, severity: issue.severity }] : [];
        }),
      );
      setPhase("result");
      setPane("paper");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function showIssue(where: string) {
    const region = regionOfWhere(regions, where);
    const spot = rectOfWhere(where);
    if (!spot) return;
    setSide(spot.side);
    if (!wide) setPane("sheet");
    requestAnimationFrame(() => sheet.current?.goTo(region?.rect ?? spot.rect));
  }

  function retry() {
    setHighlights([]);
    setPhase("writing");
  }

  function fresh() {
    sheet.current?.clear();
    setCorrections(0);
    setHighlights([]);
    setResult(undefined);
    setPhase("writing");
    void fillIdentity().then((filled) => {
      setPrefilled(filled);
      const first = filled ? regions.find((r) => r.key !== "header" && r.key !== "id") : regions[0];
      showRegion(first?.key ?? "");
    });
  }

  if (phase === "lesson") {
    return (
      <div style={{ padding: tokens.spacingVerticalM }}>
        <Button appearance="subtle" onClick={onBack}>
          ← 단계 목록
        </Button>
        <LessonCard step={set.step} title={set.title} lesson={set.lesson} onStart={start} />
      </div>
    );
  }

  // 시험지는 결과를 보는 동안에도 그대로 두어야 시험지에 쓴 표시가 남는다
  const leftPanel = (
    <>
      {phase === "result" && result && (
        <Feedback
        set={set}
        result={result.data}
        attempt={result.attempt}
        onShow={showIssue}
        onRetry={retry}
        onFresh={fresh}
        onBack={onBack}
        onNext={onNext}
        nextTitle={nextTitle}
      />
      )}
      <div style={{ display: phase === "result" ? "none" : "block" }}>
        <PaperInk tool={tool} fingerDraw={fingerDraw} readOnly={phase !== "writing"}>
          <ExamPaper set={set} />
        </PaperInk>
      </div>
    </>
  );

  const sheetPanel = (
    <InkSheet
      ref={sheet}
      side={side}
      tool={tool}
      fingerDraw={fingerDraw}
      readOnly={phase === "result"}
      highlights={highlights}
      guides={showGuides ? GUIDES : []}
      onCorrection={() => setCorrections((n) => n + 1)}
    />
  );

  return (
    <div className={styles.root}>
      <div className={styles.toolbar}>
        <Button appearance="subtle" onClick={onBack}>
          ←
        </Button>
        {!wide && (
          <TabList selectedValue={pane} onTabSelect={(_, d) => setPane(d.value as "paper" | "sheet")}>
            <Tab value="paper">{phase === "result" ? "결과" : "시험지"}</Tab>
            <Tab value="sheet">답안지</Tab>
          </TabList>
        )}
        <TabList size="small" selectedValue={side} onTabSelect={(_, d) => setSide(d.value as Side)}>
          <Tab value="front">앞면</Tab>
          <Tab value="back">뒷면</Tab>
        </TabList>
        {phase === "writing" && (
          <>
            <ToggleButton checked={tool === "pen"} icon={<Pen20Regular />} onClick={() => setTool("pen")}>
              싸인펜
            </ToggleButton>
            <ToggleButton checked={tool === "tape"} icon={<Eraser20Regular />} onClick={() => setTool("tape")}>
              수정테이프
            </ToggleButton>
            <Switch label="손가락으로 쓰기" checked={fingerDraw} onChange={(_, d) => setFingerDraw(d.checked)} />
          </>
        )}
        <Switch label="쓰지 않는 칸 보기" checked={showGuides} onChange={(_, d) => setShowGuides(d.checked)} />
        <div className={styles.spacer} />
        {phase === "writing" && (
          <Button appearance="primary" size="large" disabled={submitting} onClick={submit} icon={submitting ? <Spinner size="tiny" /> : undefined}>
            제출
          </Button>
        )}
      </div>

      {phase === "writing" && (
        <div className={styles.regions}>
          {regions.map((region) => (
            <ToggleButton key={region.key} size="small" checked={region.key === regionKey} onClick={() => showRegion(region.key)}>
              {region.label}
            </ToggleButton>
          ))}
        </div>
      )}

      {phase === "writing" && prefilled && (
        <MessageBar intent="success">
          <MessageBarBody>
            인적 사항·학번은 앞 단계에서 바르게 쓴 것을 불러왔어요. 이번 단계에서 배우는 것만 써요.{" "}
            <Button size="small" appearance="transparent" onClick={clearIdentity}>
              지우고 직접 쓰기
            </Button>
          </MessageBarBody>
        </MessageBar>
      )}

      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      <div className={`${styles.body} ${wide ? styles.wide : styles.narrow}`}>
        {(wide || pane === "paper") && <div className={styles.panel}>{leftPanel}</div>}
        {/* 답안지는 숨겨도 그대로 두어야 잉크가 남는다 */}
        <div className={styles.panel} style={{ overflow: "hidden", display: wide || pane === "sheet" ? "block" : "none" }}>
          {sheetPanel}
        </div>
      </div>
    </div>
  );
}
