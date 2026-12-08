import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { Body1, Button, Caption1, makeStyles, MessageBar, MessageBarBody, Subtitle1, Subtitle2, tokens } from "@fluentui/react-components";
import type { CheckResultData, PracticeSet } from "@omr-practice/shared";

const useStyles = makeStyles({
  root: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM, padding: tokens.spacingVerticalS },
  issues: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  issue: { cursor: "pointer" },
  example: {
    whiteSpace: "pre-line",
    fontFamily: "'Nanum Pen Script', 'Segoe Print', cursive",
    fontSize: "19px",
    background: "#fffde8",
    border: "1px solid #2e8b9a",
    padding: "8px 12px",
    borderRadius: "4px",
  },
  actions: { display: "flex", gap: tokens.spacingHorizontalM, flexWrap: "wrap" },
});

const INTENT = { error: "error", warning: "warning", info: "info" } as const;

interface Props {
  set: PracticeSet;
  result: CheckResultData;
  attempt: number | null;
  teacherNote?: string;
  /** 실수 하나를 누르면 답안지에서 그 자리를 보여 준다 */
  onShow: (where: string) => void;
  onRetry: () => void;
  onFresh: () => void;
  onBack: () => void;
  /** 실수 없이 통과했을 때 다음 단계로 (캠페인처럼) */
  onNext?: () => void;
  nextTitle?: string;
}

export function Feedback({ set, result, attempt, teacherNote, onShow, onRetry, onFresh, onBack, onNext, nextTitle }: Props) {
  const styles = useStyles();
  const problems = result.issues.filter((i) => i.severity !== "info");

  return (
    <div className={styles.root}>
      <Subtitle1>
        {problems.length === 0 ? (
          <>
            <CheckmarkCircle20Filled style={{ color: "#16a34a", verticalAlign: "-3px", marginRight: 4 }} />
            잘했어요!
          </>
        ) : (
          `고칠 점 ${problems.length}개`
        )}
      </Subtitle1>
      {attempt !== null && <Caption1>{attempt}번째 제출</Caption1>}
      {result.score && (
        <Body1>
          선택형 {result.score.total}문항 중 {result.score.right}문항을 바르게 칠했어요.
        </Body1>
      )}

      <div className={styles.issues}>
        {result.issues.map((issue, i) => (
          <MessageBar
            key={i}
            intent={INTENT[issue.severity]}
            className={issue.where ? styles.issue : undefined}
            onClick={issue.where ? () => onShow(issue.where as string) : undefined}
          >
            <MessageBarBody>
              {issue.message}
              {issue.where && <Caption1> — 눌러서 답안지에서 보기</Caption1>}
            </MessageBarBody>
          </MessageBar>
        ))}
      </div>

      {teacherNote && (
        <MessageBar intent="info">
          <MessageBarBody>선생님: {teacherNote}</MessageBarBody>
        </MessageBar>
      )}

      {set.essays.length > 0 && (
        <>
          <Subtitle2>논술형은 이렇게 쓰면 돼요</Subtitle2>
          <Caption1>글씨 내용은 기계가 읽지 않아요. 내가 쓴 답안과 비교해 보고, 선생님 확인을 기다려요.</Caption1>
          {set.essays.map((essay) => (
            <div key={essay.no}>
              <Body1>
                논술형 {essay.no}번 ({essay.no <= 3 ? "앞면" : "뒷면"} {essay.no}번 칸)
              </Body1>
              <div className={styles.example}>{essay.example}</div>
            </div>
          ))}
        </>
      )}

      <div className={styles.actions}>
        {problems.length === 0 && onNext && (
          <Button appearance="primary" size="large" onClick={onNext}>
            다음 단계로{nextTitle ? `: ${nextTitle}` : ""} →
          </Button>
        )}
        <Button appearance={problems.length === 0 && onNext ? "secondary" : "primary"} onClick={onRetry}>
          이 답안지 고쳐서 다시 내기
        </Button>
        <Button onClick={onFresh}>새 답안지로 처음부터</Button>
        <Button appearance="subtle" onClick={onBack}>
          단계 목록으로
        </Button>
      </div>
    </div>
  );
}
