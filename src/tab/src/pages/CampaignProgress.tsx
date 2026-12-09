// 교사 화면 '단계 통과 현황' — 학생마다 7단계 중 어디까지 실수 없이 통과했는지, 단계마다 몇 명이 통과했는지.
// 단계별 제출 목록을 모두 불러와 화면에서 계산한다 (src/shared/src/progress.ts). 교실 서버·Teams 판 같은 파일.
import {
  Body1,
  Button,
  Caption1,
  Dropdown,
  makeStyles,
  mergeClasses,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Subtitle2,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  tokens,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowClockwise16Regular,
  ArrowSync16Regular,
  CheckmarkCircle16Filled,
} from "@fluentui/react-icons";
import {
  campaignProgress,
  stepStats,
  type PracticeSet,
  type StudentProgress,
  type SubmissionSummary,
} from "@omr-practice/shared";
import { useCallback, useMemo, useState } from "react";
import type { ApiClient } from "../api/client";
import { useLoader } from "../hooks/useLoader";

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
  },
  row: {
    display: "flex",
    gap: tokens.spacingHorizontalM,
    alignItems: "center",
    flexWrap: "wrap",
  },
  stats: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
    maxWidth: "820px",
  },
  bar: {
    display: "grid",
    gridTemplateColumns: "230px 1fr 250px",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  track: {
    height: "14px",
    borderRadius: "3px",
    background: tokens.colorNeutralBackground4,
    overflow: "hidden",
  },
  fill: { height: "100%", background: tokens.colorPaletteGreenBackground3 },
  tableWrap: { overflowX: "auto" },
  step: { textAlign: "center", width: "64px" },
  cell: {
    display: "inline-flex",
    alignItems: "center",
    gap: "2px",
    whiteSpace: "nowrap",
  },
  cleared: { color: tokens.colorPaletteGreenForeground1 },
  trying: { color: tokens.colorPaletteDarkOrangeForeground1 },
  none: { color: tokens.colorNeutralForeground4 },
  current: { boxShadow: `inset 0 -3px 0 ${tokens.colorBrandStroke1}` },
});

export function CampaignProgress({
  api,
  sets,
}: {
  api: ApiClient;
  sets: PracticeSet[];
}) {
  const styles = useStyles();
  const load = useCallback(async () => {
    const lists = await Promise.all(sets.map((set) => api.submissions(set.id)));
    return Object.fromEntries(
      sets.map((set, i) => [set.id, lists[i]?.submissions ?? []]),
    ) as Record<string, SubmissionSummary[]>;
  }, [api, sets]);
  const { data, error, loading, reload } = useLoader(load);
  const [cls, setCls] = useState<number | "all">("all");

  const all = useMemo(
    () => (data ? campaignProgress(sets, data).students : []),
    [data, sets],
  );
  const classes = useMemo(
    () => [...new Set(all.map((s) => s.cls))].sort((a, b) => a - b),
    [all],
  );
  const students = cls === "all" ? all : all.filter((s) => s.cls === cls);
  const steps = useMemo(() => stepStats(sets, students), [sets, students]);
  const finished = students.filter((s) => s.cleared === sets.length).length;

  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <Dropdown
          value={cls === "all" ? "전체 반" : `${cls}반`}
          selectedOptions={[String(cls)]}
          onOptionSelect={(_, d) =>
            setCls(
              d.optionValue === "all" || !d.optionValue
                ? "all"
                : Number(d.optionValue),
            )
          }
        >
          <Option value="all">전체 반</Option>
          {classes.map((c) => (
            <Option key={c} value={String(c)}>{`${c}반`}</Option>
          ))}
        </Dropdown>
        <Button
          icon={<ArrowClockwise16Regular />}
          onClick={() => void reload()}
          disabled={loading}
        >
          새로 고침
        </Button>
      </div>

      {loading && <Spinner label="모든 단계 제출을 불러오는 중..." />}
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}

      {data && (
        <>
          <Body1>
            연습한 학생 {students.length}명 · 7단계 모두 통과 {finished}명
          </Body1>
          <div className={styles.stats}>
            <Subtitle2>단계별 통과 (실수 없이 낸 학생)</Subtitle2>
            {sets.map((set, i) => {
              const stat = steps[i];
              if (!stat) return null;
              return (
                <div key={set.id} className={styles.bar}>
                  <Caption1>{`${set.step}단계 · ${set.title}`}</Caption1>
                  <div className={styles.track}>
                    <div
                      className={styles.fill}
                      style={{
                        width: `${(stat.cleared / Math.max(1, students.length)) * 100}%`,
                      }}
                    />
                  </div>
                  <Caption1>
                    {stat.cleared}/{students.length}명
                    {stat.averageAttempts != null &&
                      ` · 평균 ${stat.averageAttempts.toFixed(1)}번째`}
                    {stat.tried > stat.cleared &&
                      ` · 도전 중 ${stat.tried - stat.cleared}`}
                  </Caption1>
                </div>
              );
            })}
          </div>

          <Caption1>
            <CheckmarkCircle16Filled className={styles.cleared} /> 통과(몇 번째
            제출에 통과) · <ArrowSync16Regular className={styles.trying} /> 도전
            중(낸 횟수) · 밑줄 = 지금 할 단계
          </Caption1>
          <div className={styles.tableWrap}>
            <Table size="small">
              <TableHeader>
                <TableRow>
                  <TableHeaderCell>반</TableHeaderCell>
                  <TableHeaderCell>번호</TableHeaderCell>
                  <TableHeaderCell>이름</TableHeaderCell>
                  <TableHeaderCell>통과</TableHeaderCell>
                  {sets.map((set) => (
                    <TableHeaderCell key={set.id} className={styles.step}>
                      <Tooltip
                        content={`${set.step}단계 · ${set.title}`}
                        relationship="label"
                      >
                        <span>{`${set.step}단계`}</span>
                      </Tooltip>
                    </TableHeaderCell>
                  ))}
                  <TableHeaderCell>마지막 제출</TableHeaderCell>
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((s) => (
                  <TableRow key={s.studentId}>
                    <TableCell>{s.cls}</TableCell>
                    <TableCell>{s.number}</TableCell>
                    <TableCell>{s.name}</TableCell>
                    <TableCell>{`${s.cleared}/${sets.length}`}</TableCell>
                    {sets.map((set) => (
                      <TableCell
                        key={set.id}
                        className={mergeClasses(styles.step, s.current === set.id && styles.current)}
                      >
                        <StepCell student={s} setId={set.id} />
                      </TableCell>
                    ))}
                    <TableCell>{formatTime(s.lastSubmittedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

function StepCell({
  student,
  setId,
}: {
  student: StudentProgress;
  setId: string;
}) {
  const styles = useStyles();
  const step = student.steps[setId];
  if (!step) return <span className={styles.none}>-</span>;
  if (step.cleared) {
    return (
      <span
        className={mergeClasses(styles.cell, styles.cleared)}
        title={`${step.clearedOnAttempt}번째 제출에 통과 (모두 ${step.attempts}번 냄)`}
      >
        <CheckmarkCircle16Filled />
        {step.clearedOnAttempt}
      </span>
    );
  }
  return (
    <span
      className={mergeClasses(styles.cell, styles.trying)}
      title={`${step.attempts}번 냈고 아직 통과 못 함`}
    >
      <ArrowSync16Regular />
      {step.attempts}
    </span>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
