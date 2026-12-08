import { Button, FluentProvider, makeStyles, MessageBar, MessageBarBody, Spinner } from "@fluentui/react-components";
import type { MeResponse, PracticeSet } from "@omr-practice/shared";
import { useEffect, useState } from "react";
import { ApiRequestError, createApiClient, errorMessage, type ApiClient } from "./api/client";
import { localJoin, localLeave, localToken, probeLocal, type LocalInfo } from "./api/local";
import { DEMO_SETS } from "./demo";
import { LessonList } from "./pages/LessonList";
import { LocalBar, LocalJoin, LocalShare } from "./pages/LocalJoin";
import { Practice, type PracticeMode } from "./pages/Practice";
import { SheetSettings } from "./pages/SheetSettings";
import { TeacherView } from "./pages/TeacherView";
import { brandTheme } from "./theme";

type State =
  | { status: "loading" }
  | { status: "error"; message: string; offerDemo?: boolean }
  | { status: "demo" }
  | { status: "localJoin"; info: LocalInfo }
  | { status: "ready"; me: MeResponse; api: ApiClient; sets: PracticeSet[]; local: LocalInfo };

const useStyles = makeStyles({
  root: { minHeight: "100dvh", boxSizing: "border-box", background: "transparent" },
  message: { padding: "24px", display: "flex", flexDirection: "column", gap: "12px", alignItems: "flex-start" },
});

export function App() {
  const styles = useStyles();
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const restart = () => (setState({ status: "loading" }), setAttempt((n) => n + 1));
  /** 나가기 — /host 에 머물면 다시 교사로 들어가므로 입장 화면(/)으로 */
  const leaveLocal = () => {
    window.history.replaceState(null, "", "/");
    void localLeave().then(restart);
  };

  useEffect(() => {
    let cancelled = false;
    const update = (next: State) => !cancelled && setState(next);

    (async () => {
      if (window.location.pathname.startsWith("/demo")) {
        update({ status: "demo" });
        return;
      }

      // 교실 서버(omr-practice.exe) — 학생은 학번·이름으로 들어온다
      const local = await probeLocal();
      if (!local) {
        update({ status: "error", message: "교실 서버에 연결하지 못했습니다. 선생님 PC 에서 omr-practice.exe 가 켜져 있는지 확인하세요.", offerDemo: true });
        return;
      }
      // 서버 PC 의 /host 는 교사 화면 — 이름을 묻지 않고 교사로 들어간다
      const hostPage = local.onServer && window.location.pathname.startsWith("/host");
      try {
        if (hostPage && !localToken.get()) await localJoin({ role: "teacher", name: "선생님" });
        const token = localToken.get();
        if (!token) {
          update({ status: "localJoin", info: local });
          return;
        }
        const api = createApiClient(async () => token);
        const me = await api.me();
        if (hostPage && me.role !== "teacher") {
          // 같은 브라우저로 학생 화면을 써 본 뒤 /host 로 돌아온 경우 — 교사로 다시 들어간다
          await localLeave();
          if (!cancelled) restart();
          return;
        }
        const sets = (await api.sets()).sets;
        update({ status: "ready", me, api, sets, local });
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) {
          // 서버의 저장 폴더가 바뀌어 예전 토큰이 없어진 경우 — /host 는 교사로 다시 들어간다
          localToken.clear();
          if (hostPage) {
            if (!cancelled) restart();
          } else {
            update({ status: "localJoin", info: local });
          }
        } else {
          update({ status: "error", message: errorMessage(err) });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  return (
    <FluentProvider theme={brandTheme} className={styles.root}>
      {state.status === "loading" && <Spinner label="불러오는 중..." />}
      {state.status === "error" && (
        <div className={styles.message}>
          <MessageBar intent="error">
            <MessageBarBody>{state.message}</MessageBarBody>
          </MessageBar>
          {state.offerDemo && <Button onClick={() => setState({ status: "demo" })}>서버 없이 화면만 체험해 보기</Button>}
        </div>
      )}
      {state.status === "demo" && <Home sets={DEMO_SETS} mode={{ kind: "demo" }} studentId={null} />}
      {state.status === "localJoin" && <LocalJoin info={state.info} onJoined={restart} />}
      {state.status === "ready" && <LocalBar displayName={state.me.displayName} onLeft={leaveLocal} />}
      {state.status === "ready" && state.me.role === "teacher" && <LocalShare info={state.local} />}
      {state.status === "ready" && state.me.role === "teacher" && <SheetSettings />}
      {state.status === "ready" && (
        <Ready
          key={state.me.displayName}
          me={state.me}
          api={state.api}
          sets={state.sets}
          // 교사는 학번이 없어 제출이 안 되므로, '직접 해 보기'는 학생으로 다시 들어오게 한다
          onPractice={leaveLocal}
        />
      )}
    </FluentProvider>
  );
}

function Ready({ me, api, sets, onPractice }: { me: MeResponse; api: ApiClient; sets: PracticeSet[]; onPractice: () => void }) {
  if (me.role === "teacher") return <TeacherView api={api} sets={sets} onPractice={onPractice} />;
  return <Home sets={sets} mode={{ kind: "server", api }} studentId={me.studentId} />;
}

function Home({ sets, mode, studentId, onExit }: { sets: PracticeSet[]; mode: PracticeMode; studentId: string | null; onExit?: () => void }) {
  const [open, setOpen] = useState<PracticeSet | null>(null);
  if (open) {
    // 캠페인처럼 — 통과하면 다음 단계로
    const next = [...sets].sort((a, b) => a.step - b.step).find((s) => s.step > open.step);
    return (
      <Practice
        key={open.id}
        set={open}
        mode={mode}
        studentId={studentId}
        onBack={() => setOpen(null)}
        onNext={next ? () => setOpen(next) : undefined}
        nextTitle={next ? `${next.step}단계 · ${next.title}` : undefined}
      />
    );
  }
  return (
    <>
      {onExit && (
        <Button appearance="subtle" onClick={onExit}>
          ← 제출 현황으로
        </Button>
      )}
      <LessonList sets={sets} api={mode.kind === "server" ? mode.api : undefined} onOpen={setOpen} />
    </>
  );
}
