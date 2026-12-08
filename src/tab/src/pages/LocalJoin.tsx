import {
  Body1,
  Button,
  Caption1,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Subtitle1,
  Tab,
  TabList,
  tokens,
} from "@fluentui/react-components";
import { useState, type FormEvent } from "react";
import { errorMessage } from "../api/client";
import { localJoin, type LocalInfo } from "../api/local";
import { BRAND_GRADIENT } from "../theme";

const useStyles = makeStyles({
  root: {
    maxWidth: "400px",
    minHeight: "100dvh",
    boxSizing: "border-box",
    margin: "0 auto",
    padding: "24px 16px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    gap: tokens.spacingVerticalL,
  },
  head: { display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", textAlign: "center" },
  form: { display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  go: { backgroundImage: BRAND_GRADIENT, border: "none", fontWeight: 800, ":hover": { backgroundImage: BRAND_GRADIENT, opacity: 0.92 } },
  bar: {
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    flexWrap: "wrap",
    padding: "6px 12px",
    background: tokens.colorNeutralBackground3,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  grow: { flexGrow: 1 },
  share: {
    background: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
    display: "flex",
    gap: tokens.spacingHorizontalL,
    alignItems: "center",
    flexWrap: "wrap",
    padding: tokens.spacingVerticalM,
    margin: tokens.spacingVerticalM,
    marginBottom: 0,
    borderRadius: tokens.borderRadiusLarge,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  qr: { width: "160px", height: "160px", background: "#fff", borderRadius: "8px", imageRendering: "pixelated" },
  actions: { display: "flex", gap: tokens.spacingHorizontalS, flexWrap: "wrap", marginTop: tokens.spacingVerticalS },
  big: { fontSize: "22px", fontWeight: 700, fontFamily: "Consolas, monospace", color: "#4f46e5" },
});

/** 입장 — 학생은 학번+이름. 교사 화면은 서버를 켠 PC 에서만 (보통 /host 로 바로 들어온다). */
export function LocalJoin({ info, onJoined }: { info: LocalInfo; onJoined: () => void }) {
  const styles = useStyles();
  const [role, setRole] = useState<"student" | "teacher">("student");
  const [studentId, setStudentId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await localJoin(role === "student" ? { role, studentId: studentId.trim(), name } : { role, name: name.trim() || "선생님" });
      if (role === "teacher") window.history.replaceState(null, "", "/host");
      onJoined();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.head}>
        <img className="brand-logo" src="/icon.svg" alt="" />
        <h1 className="brand-title">OMR 답안지 쓰기 연습</h1>
        <Body1 block>학번과 이름을 쓰고 들어가요. 다음에 들어올 때도 같은 학번·이름을 써요.</Body1>
      </div>
      {info.onServer && (
        <TabList selectedValue={role} onTabSelect={(_, d) => setRole(d.value as "student" | "teacher")}>
          <Tab value="student">학생으로 써 보기</Tab>
          <Tab value="teacher">교사 화면</Tab>
        </TabList>
      )}
      <form className={styles.form} onSubmit={submit}>
        {role === "student" ? (
          <>
            <Field label="학번 5자리" hint="학년 1자리 · 반 2자리 · 번호 2자리 (예: 10401 = 1학년 4반 1번)">
              <Input size="large" inputMode="numeric" maxLength={5} value={studentId} onChange={(_, d) => setStudentId(d.value.replace(/\D/g, ""))} required />
            </Field>
            <Field label="이름">
              <Input size="large" value={name} onChange={(_, d) => setName(d.value)} maxLength={20} required />
            </Field>
          </>
        ) : (
          <Body1>이 PC 는 서버를 켠 선생님 PC 라서 교사 화면을 열 수 있어요.</Body1>
        )}
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        <Button appearance="primary" size="large" type="submit" disabled={busy} className={styles.go}>
          들어가기
        </Button>
      </form>
      <Caption1>쓴 답안지는 선생님 PC 에만 저장됩니다. 실제 시험 문항은 들어 있지 않습니다.</Caption1>
    </div>
  );
}

/** 화면 맨 위 — 누구로 들어왔는지 + 나가기(다른 사람으로 다시 들어오기) */
export function LocalBar({ displayName, onLeft }: { displayName: string; onLeft: () => void }) {
  const styles = useStyles();
  return (
    <div className={styles.bar}>
      <Caption1 className={styles.grow}>{displayName}</Caption1>
      <Button size="small" appearance="subtle" onClick={onLeft}>
        나가기 / 다른 이름으로
      </Button>
    </div>
  );
}

/** 교사 화면 위 — 학생이 들어올 QR·주소, 프로젝터용 큰 QR, 엑셀 내려받기 */
export function LocalShare({ info }: { info: LocalInfo }) {
  const styles = useStyles();
  const others = (info.candidates ?? []).filter((ip) => !info.joinUrl.includes(`//${ip}:`));
  return (
    <div className={styles.share}>
      <img className={styles.qr} src="/api/local/qr.png?size=320" alt="접속 QR" />
      <div>
        <Subtitle1 block>학생은 같은 와이파이에서 이 QR 로 들어와요</Subtitle1>
        <div className={styles.big}>{info.joinUrl}</div>
        <div className={styles.actions}>
          <Button appearance="primary" as="a" href="/qr" target="_blank" rel="noreferrer">
            QR 크게 띄우기 (프로젝터)
          </Button>
          <Button as="a" href="/api/local/results.csv" download>
            엑셀(CSV) 내려받기
          </Button>
        </div>
        {info.media === "wired" && (
          <MessageBar intent="warning" style={{ marginTop: 8 }}>
            <MessageBarBody>
              이 주소는 유선(랜선) 연결이에요. 학생 태블릿이 쓰는 와이파이와 다른 망이면 들어오지 못해요.
            </MessageBarBody>
          </MessageBar>
        )}
        {others.length > 0 && (
          <Caption1 block>
            QR 로 안 들어와지면 이 PC 의 다른 주소로: {others.join(" · ")} (포트는 같아요)
          </Caption1>
        )}
      </div>
    </div>
  );
}
