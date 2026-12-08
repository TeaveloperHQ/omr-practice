import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Body1,
  Button,
  Caption1,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  tokens,
} from "@fluentui/react-components";
import { ArrowDownload20Regular, ArrowUpload20Regular, DocumentSettings20Regular } from "@fluentui/react-icons";
import { LAYOUT, layoutProblem } from "@omr-practice/shared";
import { useEffect, useRef, useState } from "react";
import { errorMessage } from "../api/client";
import { localToken } from "../api/local";
import type { SheetInfo } from "../main";

const useStyles = makeStyles({
  root: {
    margin: tokens.spacingVerticalM,
    marginBottom: 0,
    borderRadius: tokens.borderRadiusLarge,
    background: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  panel: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, padding: "0 12px 12px" },
  row: { display: "flex", gap: tokens.spacingHorizontalS, alignItems: "center", flexWrap: "wrap" },
  part: { minWidth: "84px", fontWeight: 600 },
});

type Part = "front" | "back" | "layout";
const PART_LABEL: Record<Part, string> = { front: "앞면 그림", back: "뒷면 그림", layout: "좌표 파일" };

async function call(method: string, path: string, body?: BodyInit, type = "application/json"): Promise<void> {
  const response = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${localToken.get() ?? ""}`, ...(body === undefined ? {} : { "Content-Type": type }) },
    body,
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(error?.message ?? `저장하지 못했습니다. (${response.status})`);
  }
}

/**
 * 답안지 설정 — 학교 이름(답안지 위에 써 넣음), 우리 학교 OMR 앞·뒤 스캔, 좌표 파일.
 * 서버 PC 의 저장 폴더(omr-practice-data/sheet)에 남고, 바꾸면 화면을 새로 불러와야 적용된다.
 */
export function SheetSettings() {
  const styles = useStyles();
  const [info, setInfo] = useState<SheetInfo | null>(null);
  const [school, setSchool] = useState("");
  const [message, setMessage] = useState<{ intent: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const files = useRef<Record<Part, HTMLInputElement | null>>({ front: null, back: null, layout: null });

  useEffect(() => {
    void fetch("/api/local/sheet")
      .then((r) => r.json() as Promise<SheetInfo>)
      .then((value) => {
        setInfo(value);
        setSchool(value.school);
      })
      .catch(() => undefined);
  }, []);

  async function run(task: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await task();
      setMessage({ intent: "success", text: `${done} 학생 화면은 새로고침하면 바뀌어요.` });
      setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      setMessage({ intent: "error", text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  async function upload(part: Part, file: File) {
    if (part === "layout") {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new Error("좌표 파일이 JSON 이 아닙니다.");
      }
      const problem = layoutProblem(parsed);
      if (problem) throw new Error(`좌표 파일을 쓸 수 없어요: ${problem}`);
      await call("PUT", "/api/local/sheet/layout", text);
    } else {
      await call("PUT", `/api/local/sheet/${part}`, file, file.type || "application/octet-stream");
    }
  }

  function downloadLayout() {
    const blob = new Blob([`${JSON.stringify(LAYOUT, null, 1)}\n`], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "omr-layout.json";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <Accordion collapsible className={styles.root}>
      <AccordionItem value="sheet">
        <AccordionHeader icon={<DocumentSettings20Regular />}>
          답안지 설정 · {info?.school ? info.school : "학교 이름 없음"}
          {info && (info.custom.front || info.custom.back) ? " · 우리 학교 답안지" : " · 기본 답안지"}
        </AccordionHeader>
        <AccordionPanel>
          <div className={styles.panel}>
            <Body1>
              학생 화면의 답안지를 우리 학교 것으로 바꿉니다. 이 PC 의 저장 폴더(<code>omr-practice-data/sheet</code>)에 남아요.
            </Body1>
            <Field label="학교 이름" hint="답안지 앞면 왼쪽 위(학교 이름 자리)에 써 넣어요. 우리 학교 스캔에 이미 인쇄되어 있으면 비워 두세요.">
              <div className={styles.row}>
                <Input value={school} maxLength={30} onChange={(_, d) => setSchool(d.value)} placeholder="예: ○○중학교" />
                <Button appearance="primary" disabled={busy} onClick={() => void run(() => call("PUT", "/api/local/sheet", JSON.stringify({ school })), "학교 이름을 저장했어요.")}>
                  저장
                </Button>
              </div>
            </Field>

            {(["front", "back", "layout"] as const).map((part) => (
              <div key={part} className={styles.row}>
                <span className={styles.part}>{PART_LABEL[part]}</span>
                <Caption1>{info?.custom[part] ? "우리 학교 것" : "기본"}</Caption1>
                <input
                  ref={(el) => {
                    files.current[part] = el;
                  }}
                  type="file"
                  hidden
                  accept={part === "layout" ? "application/json,.json" : "image/jpeg,image/png"}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void run(() => upload(part, file), `${PART_LABEL[part]}을(를) 바꿨어요.`);
                  }}
                />
                <Button size="small" icon={<ArrowUpload20Regular />} disabled={busy} onClick={() => files.current[part]?.click()}>
                  {part === "layout" ? "좌표 파일 올리기" : "그림 올리기 (JPG·PNG)"}
                </Button>
                {part === "layout" && (
                  <Button size="small" icon={<ArrowDownload20Regular />} onClick={downloadLayout}>
                    지금 좌표 내려받기
                  </Button>
                )}
                {info?.custom[part] && (
                  <Button size="small" appearance="subtle" disabled={busy} onClick={() => void run(() => call("DELETE", `/api/local/sheet/${part}`), `${PART_LABEL[part]}을(를) 기본으로 돌렸어요.`)}>
                    기본으로
                  </Button>
                )}
              </div>
            ))}
            <Caption1>
              답안지 그림은 앞·뒤를 반듯하게 스캔한 것을 올려요. 칸 자리가 기본 답안지와 다르면 '지금 좌표 내려받기'로 받은 파일에서
              숫자(칸 위치)를 고쳐 올려요 — 선택형 40·학년/반/번호 5열·논술형 7칸 구성의 답안지만 됩니다.
            </Caption1>
            {message && (
              <MessageBar intent={message.intent}>
                <MessageBarBody>{message.text}</MessageBarBody>
              </MessageBar>
            )}
          </div>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}
