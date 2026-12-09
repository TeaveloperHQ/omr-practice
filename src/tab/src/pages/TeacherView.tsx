import {
  Badge,
  Body1,
  Button,
  Caption1,
  Dropdown,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  Subtitle1,
  Subtitle2,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableHeaderCell,
  TableRow,
  TabList,
  Textarea,
  tokens,
} from "@fluentui/react-components";
import {
  ISSUE_LABELS,
  type IssueCode,
  type PracticeSet,
  type Side,
  type SubmissionDetailResponse,
} from "@omr-practice/shared";
import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage, type ApiClient } from "../api/client";
import { useLoader } from "../hooks/useLoader";
import { InkSheet, type Highlight } from "../omr/InkSheet";
import { CampaignProgress } from "./CampaignProgress";
import { rectOfWhere } from "../omr/regions";

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingVerticalM,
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
    maxWidth: "520px",
  },
  bar: {
    display: "grid",
    gridTemplateColumns: "150px 1fr 40px",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
  },
  barFill: {
    height: "14px",
    borderRadius: "3px",
    background: tokens.colorPaletteRedBackground3,
  },
  badges: { display: "flex", flexWrap: "wrap", gap: "4px" },
  clickable: { cursor: "pointer" },
  detail: {
    display: "grid",
    gap: tokens.spacingHorizontalM,
    gridTemplateColumns: "minmax(260px, 1fr) 2fr",
  },
  sheet: { height: "70vh" },
});

export function TeacherView({
  api,
  sets,
  onPractice,
}: {
  api: ApiClient;
  sets: PracticeSet[];
  onPractice: () => void;
}) {
  const styles = useStyles();
  const [setId, setSetId] = useState(sets[0]?.id ?? "");
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<"set" | "progress">("set");
  const load = useCallback(() => api.submissions(setId), [api, setId]);
  const { data, error, loading, reload } = useLoader(load);
  const set = sets.find((s) => s.id === setId);

  // 학생마다 마지막 제출만 본다 (반·번호 순)
  const latest = useMemo(() => {
    const byStudent = new Map<
      string,
      NonNullable<typeof data>["submissions"][number]
    >();
    for (const s of data?.submissions ?? []) byStudent.set(s.studentId, s);
    return [...byStudent.values()];
  }, [data]);

  const stats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of latest)
      for (const code of s.issueCodes)
        counts.set(code, (counts.get(code) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [latest]);

  if (selected && set) {
    return (
      <SubmissionDetail
        api={api}
        id={selected}
        onBack={() => (setSelected(null), void reload())}
      />
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <Subtitle1>OMR 연습 제출 현황</Subtitle1>
        <Button onClick={onPractice}>직접 해 보기</Button>
      </div>
      <TabList
        selectedValue={view}
        onTabSelect={(_, d) => setView(d.value as "set" | "progress")}
      >
        <Tab value="set">단계별 제출</Tab>
        <Tab value="progress">단계 통과 현황 (학생별)</Tab>
      </TabList>
      {view === "progress" ? (
        <CampaignProgress api={api} sets={sets} />
      ) : (
        <>
          <Dropdown
            value={set ? `${set.step}단계 · ${set.title}` : ""}
            selectedOptions={[setId]}
            onOptionSelect={(_, d) => d.optionValue && setSetId(d.optionValue)}
          >
            {sets.map((s) => (
              <Option
                key={s.id}
                value={s.id}
              >{`${s.step}단계 · ${s.title}`}</Option>
            ))}
          </Dropdown>

          {loading && <Spinner label="불러오는 중..." />}
          {error && (
            <MessageBar intent="error">
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          )}

          {data && (
            <>
              <Body1>
                {latest.length}명 제출 · 실수 없이 쓴 학생{" "}
                {latest.filter((s) => s.clean).length}명
              </Body1>
              {stats.length > 0 && (
                <div className={styles.stats}>
                  <Subtitle2>자주 나온 실수 (학생마다 마지막 제출)</Subtitle2>
                  {stats.map(([code, count]) => (
                    <div key={code} className={styles.bar}>
                      <Caption1>
                        {ISSUE_LABELS[code as IssueCode] ?? code}
                      </Caption1>
                      <div
                        className={styles.barFill}
                        style={{
                          width: `${(count / Math.max(1, latest.length)) * 100}%`,
                        }}
                      />
                      <Caption1>{count}명</Caption1>
                    </div>
                  ))}
                </div>
              )}

              <Table size="small">
                <TableHeader>
                  <TableRow>
                    <TableHeaderCell>반</TableHeaderCell>
                    <TableHeaderCell>번호</TableHeaderCell>
                    <TableHeaderCell>이름</TableHeaderCell>
                    <TableHeaderCell>제출</TableHeaderCell>
                    <TableHeaderCell>선택형</TableHeaderCell>
                    <TableHeaderCell>실수</TableHeaderCell>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {latest.map((s) => (
                    <TableRow
                      key={s.id}
                      className={styles.clickable}
                      onClick={() => setSelected(s.id)}
                    >
                      <TableCell>{s.cls}</TableCell>
                      <TableCell>{s.number}</TableCell>
                      <TableCell>{s.name}</TableCell>
                      <TableCell>{s.attempt}번</TableCell>
                      <TableCell>
                        {s.total ? `${s.right}/${s.total}` : "-"}
                      </TableCell>
                      <TableCell>
                        <div className={styles.badges}>
                          {s.clean ? (
                            <Badge color="success">실수 없음</Badge>
                          ) : (
                            s.issueCodes.map((code) => (
                              <Badge
                                key={code}
                                appearance="tint"
                                color="danger"
                              >
                                {ISSUE_LABELS[code as IssueCode] ?? code}
                              </Badge>
                            ))
                          )}
                          {s.teacherNote && (
                            <Badge appearance="outline">말씀 남김</Badge>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** 한 학생 답안지 — 저장된 잉크를 답안지 위에 겹쳐 보고, 논술형 표기 등에 한마디 남긴다 */
function SubmissionDetail({
  api,
  id,
  onBack,
}: {
  api: ApiClient;
  id: string;
  onBack: () => void;
}) {
  const styles = useStyles();
  const [detail, setDetail] = useState<SubmissionDetailResponse>();
  const [overlays, setOverlays] = useState<Partial<Record<Side, string>>>({});
  const [side, setSide] = useState<Side>("front");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      try {
        const loaded = await api.submission(id);
        if (cancelled) return;
        setDetail(loaded);
        setNote(loaded.summary.teacherNote);
        const [front, back] = await Promise.all([
          api.inkUrl(id, "front"),
          api.inkUrl(id, "back"),
        ]);
        urls.push(front, back);
        if (!cancelled) setOverlays({ front, back });
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [api, id]);

  const highlights: Highlight[] = (detail?.result.issues ?? []).flatMap(
    (issue) => {
      const spot = issue.where ? rectOfWhere(issue.where) : null;
      return spot ? [{ ...spot, severity: issue.severity }] : [];
    },
  );

  async function save() {
    setSaving(true);
    try {
      await api.review(id, { teacherNote: note });
      onBack();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <div className={styles.root}>
      <Button appearance="subtle" onClick={onBack}>
        ← 목록
      </Button>
      {error && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {!detail ? (
        <Spinner />
      ) : (
        <div className={styles.detail}>
          <div className={styles.stats}>
            <Subtitle2>
              {detail.summary.cls}반 {detail.summary.number}번{" "}
              {detail.summary.name} · {detail.summary.attempt}번째
            </Subtitle2>
            {detail.result.issues.map((issue, i) => (
              <MessageBar key={i} intent={issue.severity}>
                <MessageBarBody>{issue.message}</MessageBarBody>
              </MessageBar>
            ))}
            <Caption1>
              논술형 표기(1-1·1-2, ∘), 숫자·이름 글씨처럼 기계가 못 보는 것을
              학생에게 남겨 주세요.
            </Caption1>
            <Textarea
              value={note}
              onChange={(_, d) => setNote(d.value)}
              maxLength={500}
              resize="vertical"
            />
            <Button appearance="primary" disabled={saving} onClick={save}>
              남기기
            </Button>
          </div>
          <div>
            <TabList
              size="small"
              selectedValue={side}
              onTabSelect={(_, d) => setSide(d.value as Side)}
            >
              <Tab value="front">앞면</Tab>
              <Tab value="back">뒷면</Tab>
            </TabList>
            <div className={styles.sheet}>
              <InkSheet
                side={side}
                tool="pen"
                fingerDraw={false}
                readOnly
                overlays={overlays}
                highlights={highlights}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
