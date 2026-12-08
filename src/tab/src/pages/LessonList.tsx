import { LockClosed16Regular } from "@fluentui/react-icons";
import { Badge, Body1, Caption1, Card, CardHeader, makeStyles, mergeClasses, Subtitle1, Text, tokens } from "@fluentui/react-components";
import type { PracticeSet, SubmissionSummary } from "@omr-practice/shared";
import { useEffect, useState } from "react";
import type { ApiClient } from "../api/client";

const useStyles = makeStyles({
  root: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, padding: tokens.spacingVerticalM, maxWidth: "760px" },
  list: { display: "grid", gap: tokens.spacingVerticalM, gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" },
  card: { cursor: "pointer", minHeight: "110px" },
  locked: { cursor: "not-allowed", opacity: 0.5, backgroundColor: tokens.colorNeutralBackground3 },
  badge: { whiteSpace: "nowrap", flexShrink: 0 },
});

interface Props {
  sets: PracticeSet[];
  /** 체험에서는 없음 — 내 기록을 보이지 않는다 */
  api?: ApiClient;
  onOpen: (set: PracticeSet) => void;
}

/**
 * 단계 목록 — 내 제출 기록(몇 번 냈는지, 실수 없이 썼는지)도 함께.
 * 캠페인처럼 앞 단계를 실수 없이 통과해야 다음 단계가 열린다. 체험(/demo)이나 기록을 못 불러오면 모두 열어 둔다.
 */
export function LessonList({ sets, api, onOpen }: Props) {
  const styles = useStyles();
  const [history, setHistory] = useState<Record<string, SubmissionSummary[]>>({});
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(api ? "loading" : "failed");

  useEffect(() => {
    if (!api) return;
    let cancelled = false;
    Promise.all(sets.map(async (set) => [set.id, (await api.mySubmissions(set.id)).submissions] as const))
      .then((entries) => {
        if (cancelled) return;
        setHistory(Object.fromEntries(entries));
        setStatus("ready");
      })
      .catch(() => !cancelled && setStatus("failed")); // 기록을 못 불러와도 연습은 할 수 있다 (잠그지 않는다)
    return () => {
      cancelled = true;
    };
  }, [api, sets]);

  const ordered = [...sets].sort((a, b) => a.step - b.step);
  const passed = (set: PracticeSet) => (history[set.id] ?? []).some((s) => s.clean);

  return (
    <div className={styles.root}>
      <Subtitle1>OMR 답안지 쓰기 연습</Subtitle1>
      <Body1>펜(스타일러스)으로 실제 답안지처럼 써 보세요. 단계마다 익힐 점을 먼저 보고 시작해요.</Body1>
      <Body1>앞 단계를 실수 없이 통과하면 다음 단계가 열려요.</Body1>
      <div className={styles.list}>
        {ordered.map((set, i) => {
          const mine = history[set.id] ?? [];
          const last = mine.at(-1);
          const cleared = mine.some((s) => s.clean);
          const previous = ordered[i - 1];
          const locked = status !== "failed" && !!previous && !(status === "ready" && passed(previous));
          return (
            <Card
              key={set.id}
              className={mergeClasses(styles.card, locked && styles.locked)}
              onClick={locked ? undefined : () => onOpen(set)}
              aria-disabled={locked}
            >
              <CardHeader
                header={
                  <Text weight="semibold">
                    {locked && <LockClosed16Regular style={{ verticalAlign: "-2px", marginRight: 4 }} />}
                    {`${set.step}단계 · ${set.title}`}
                  </Text>
                }
                description={<Caption1>{locked && previous ? `${previous.step}단계를 통과하면 열려요` : set.lesson.goal}</Caption1>}
                action={cleared ? <Badge className={styles.badge} color="success">통과</Badge> : mine.length ? <Badge className={styles.badge} color="warning">다시</Badge> : undefined}
              />
              {last && (
                <Caption1>
                  {mine.length}번 냄{last.teacherNote ? " · 선생님 말씀 있음" : ""}
                </Caption1>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
