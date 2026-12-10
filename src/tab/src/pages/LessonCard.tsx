import { Body1, Button, Card, CardHeader, makeStyles, Subtitle2, Text, tokens } from "@fluentui/react-components";
import type { Lesson } from "@omr-practice/shared";
import type { ReactNode } from "react";
import { EssayOnSheet, InkNote } from "../omr/EssayOnSheet";

const INK_COLOR = "#141414";

const useStyles = makeStyles({
  card: { maxWidth: "720px" },
  rules: { margin: 0, paddingLeft: "20px", display: "flex", flexDirection: "column", gap: tokens.spacingVerticalS },
  demo: { display: "flex", flexWrap: "wrap", gap: tokens.spacingHorizontalL, justifyContent: "center", padding: tokens.spacingVerticalM },
  figure: { display: "flex", flexDirection: "column", alignItems: "center", gap: "4px", margin: 0 },
  section: { width: "100%", textAlign: "center", margin: `${tokens.spacingVerticalS} 0 0` },
  pair: { display: "flex", gap: "10px", alignItems: "stretch" },
  box: { position: "relative", display: "flex", flexDirection: "column", gap: "2px" },
  boxNo: { fontSize: "12px", color: "#2e8b9a", fontWeight: 700 },
  // 두 줄(=) 긋기 — 글꼴마다 line-through double 이 잘 안 보여서 직접 그린다
  twoLines: {
    position: "relative",
    display: "inline-block",
    whiteSpace: "nowrap",
    "::after": {
      content: "''",
      position: "absolute",
      left: "-2px",
      right: "-2px",
      top: "calc(50% - 4px)",
      height: "5px",
      borderTop: `2px solid ${INK_COLOR}`,
      borderBottom: `2px solid ${INK_COLOR}`,
    },
  },
  tape: { display: "inline-block", whiteSpace: "nowrap", background: "#ffffff", border: "1px solid #cfcfcf", borderRadius: "2px", padding: "0 3px" },
  messy: { position: "relative", display: "inline-block", whiteSpace: "nowrap", fontWeight: 700 },
  messyOver: { position: "absolute", left: "3px", top: "-2px" },

});

const INK = "#141414";
const LINE = "#e2603f";

/** 마킹 칸 하나 (답안지의 붉은 세로 타원) */
function Bubble({ digit, fill = "none", x = 0, y = 0 }: { digit: string; fill?: "full" | "check" | "dot" | "circle" | "half" | "none"; x?: number; y?: number }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <rect x={0} y={0} width={16} height={34} rx={8} fill="#fffde8" stroke={LINE} strokeWidth={1.5} />
      <text x={8} y={22} fontSize={12} textAnchor="middle" fill={LINE}>
        {digit}
      </text>
      {fill === "full" && <rect x={0.5} y={0.5} width={15} height={33} rx={7.5} fill={INK} />}
      {fill === "half" && <path d="M1 17 h14 v9 a7 7 0 0 1 -14 0 z" fill={INK} />}
      {fill === "check" && <path d="M2 18 l5 7 l9 -16" stroke={INK} strokeWidth={2.5} fill="none" />}
      {fill === "dot" && <circle cx={8} cy={17} r={3} fill={INK} />}
      {fill === "circle" && <ellipse cx={8} cy={17} rx={11} ry={20} stroke={INK} strokeWidth={2} fill="none" />}
    </g>
  );
}

function Figure({ ok, label, children }: { ok: boolean; label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <figure className={styles.figure}>
      {children}
      <Text weight="semibold" style={{ color: ok ? tokens.colorPaletteGreenForeground1 : tokens.colorPaletteRedForeground1 }}>
        {ok ? "○ " : "✕ "}
        {label}
      </Text>
    </figure>
  );
}

/** 답안지 앞면·뒷면 표시를 단 예시 */
function SheetSide({ label, children }: { label: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <div className={styles.box}>
      <span className={styles.boxNo}>{label}</span>
      {children}
    </div>
  );
}

function Demo({ kind }: { kind: NonNullable<Lesson["demo"]> }) {
  const styles = useStyles();
  switch (kind) {
    case "marking":
      return (
        <div className={styles.demo}>
          {(
            [
              ["full", true, "꽉 채우기"],
              ["check", false, "체크"],
              ["dot", false, "점"],
              ["circle", false, "동그라미"],
              ["half", false, "반만"],
            ] as const
          ).map(([fill, ok, label]) => (
            <Figure key={fill} ok={ok} label={label}>
              <svg width={40} height={52} viewBox="-12 -9 40 52" aria-hidden>
                <Bubble digit="3" fill={fill} />
              </svg>
            </Figure>
          ))}
        </div>
      );
    case "student-id": {
      // 1학년 4반 7번 → 학년 1, 반 0·4, 번호 0·7
      const columns = [
        { box: "1", digits: [1, 2, 3], mark: 1 },
        { box: "0", digits: [0, 1], mark: 0 },
        { box: "4", digits: [0, 1, 2, 3, 4, 5], mark: 4 },
        { box: "0", digits: [0, 1, 2, 3, 4], mark: 0 },
        { box: "7", digits: [0, 1, 2, 3, 4, 5, 6, 7], mark: 7 },
      ];
      return (
        <div className={styles.demo}>
          <Figure ok label="1학년 4반 7번: 네모 칸에 1·0·4·0·7, 아래도 같은 숫자">
            <svg width={200} height={340} viewBox="0 0 200 340" aria-hidden>
              {["학년", "반", "", "번호", ""].map((t, i) => (
                <text key={i} x={20 + i * 38 + (t === "반" || t === "번호" ? 19 : 0)} y={14} fontSize={12} textAnchor="middle">
                  {t}
                </text>
              ))}
              {columns.map((c, i) => (
                <g key={i} transform={`translate(${12 + i * 38},20)`}>
                  <rect x={-4} y={0} width={24} height={26} fill="#fff" stroke="#2e8b9a" />
                  <text x={8} y={19} fontSize={16} textAnchor="middle" fill={INK} fontFamily="cursive">
                    {c.box}
                  </text>
                  {c.digits.map((d) => (
                    <Bubble key={d} digit={String(d)} fill={d === c.mark ? "full" : "none"} y={34 + d * 36} />
                  ))}
                </g>
              ))}
            </svg>
          </Figure>
        </div>
      );
    }
    case "shift":
      return (
        <div className={styles.demo}>
          <Figure ok={false} label="3번을 건너뛰고 4번 답을 3번 칸에 칠함 → 그 뒤가 모두 밀림">
            <svg width={250} height={130} viewBox="0 0 250 130" aria-hidden>
              <text x={10} y={14} fontSize={12}>
                시험지
              </text>
              <text x={150} y={14} fontSize={12}>
                답안지
              </text>
              {[1, 2, 3, 4].map((no, i) => (
                <g key={no}>
                  <text x={10} y={40 + i * 24} fontSize={13}>
                    {no}. {no === 3 ? "(건너뜀)" : `답 ${["②", "④", "", "①"][i]}`}
                  </text>
                  <text x={150} y={40 + i * 24} fontSize={13}>
                    {no}
                  </text>
                  <text x={172} y={40 + i * 24} fontSize={13} fill={no >= 3 ? tokens.colorPaletteRedForeground1 : INK}>
                    {["②", "④", "①", "?"][i]}
                  </text>
                </g>
              ))}
              <path d="M95 106 C 125 106, 130 86, 165 86" stroke={tokens.colorPaletteRedForeground1} fill="none" strokeWidth={1.5} markerEnd="url(#arrow)" />
              <defs>
                <marker id="arrow" markerWidth={8} markerHeight={8} refX={6} refY={4} orient="auto">
                  <path d="M0 0 L8 4 L0 8 z" fill={tokens.colorPaletteRedForeground1} />
                </marker>
              </defs>
            </svg>
          </Figure>
        </div>
      );
    case "essay-box":
      return (
        <div className={styles.demo}>
          <Figure ok label="논술형 1번 답은 답안지 '1' 칸에 — 번호 없이 답만">
            <EssayOnSheet no={1} width={420}>
              몸이 불편하거나 나이가 많은 분이 편하게 앉을 수 있도록 하기 위해서이다.
            </EssayOnSheet>
          </Figure>
        </div>
      );
    case "essay-parts":
      return (
        <div className={styles.demo}>
          <Figure ok label="소문항 번호를 쓰고 줄을 나눔">
            <EssayOnSheet no={1} width={330}>
              {"1-1. 분리배출\n1-2. 자원을 다시 쓸 수 있어 쓰레기가 줄어든다."}
            </EssayOnSheet>
          </Figure>
          <Figure ok={false} label="번호 없이 이어 씀">
            <EssayOnSheet no={1} width={330}>
              분리배출 자원을 다시 써서 쓰레기가 준다
            </EssayOnSheet>
          </Figure>
        </div>
      );
    case "essay-items":
      return (
        <div className={styles.demo}>
          <Figure ok label="2가지만, ∘를 붙여 한 줄에 하나씩">
            <EssayOnSheet no={1} width={330}>
              {"∘ 튼튼한 탁자 아래로 들어간다.\n∘ 흔들림이 멈추면 계단으로 나간다."}
            </EssayOnSheet>
          </Figure>
          <Figure ok={false} label="3가지를 씀 (앞의 2가지만 채점)">
            <EssayOnSheet no={1} width={330}>
              {"∘ 탁자 아래로 들어간다.\n∘ 가방으로 머리를 감싼다.\n∘ 계단으로 나간다."}
            </EssayOnSheet>
          </Figure>
        </div>
      );
    case "correction":
      return (
        <div className={styles.demo}>
          <Figure ok label="수정테이프로 덮고 다시 칠하기">
            <svg width={120} height={52} viewBox="-6 -9 120 52" aria-hidden>
              <Bubble digit="1" x={0} />
              <rect x={-4} y={2} width={24} height={30} fill="#ffffff" stroke="#c8c8c8" />
              <Bubble digit="4" fill="full" x={70} />
              <text x={34} y={22} fontSize={16}>
                →
              </text>
            </svg>
          </Figure>
          <Figure ok={false} label="손가락으로 문지르기·덧칠하기">
            <svg width={40} height={52} viewBox="-12 -9 40 52" aria-hidden>
              <Bubble digit="1" fill="half" />
            </svg>
          </Figure>

          <Subtitle2 className={styles.section}>서논술형 — 조금 고칠 때</Subtitle2>
          <Figure ok label="두 줄 긋고 옆에 고쳐 쓰기">
            <EssayOnSheet no={1} width={300}>
              설날에는 <span className={styles.twoLines}>송편</span> 떡국을 먹는다.
            </EssayOnSheet>
          </Figure>
          <Figure ok label="수정테이프로 덮고 다시 쓰기">
            <EssayOnSheet no={1} width={300}>
              설날에는 <span className={styles.tape}>떡국</span>을 먹는다.
            </EssayOnSheet>
          </Figure>
          <Figure ok={false} label="덧써서 알아볼 수 없게">
            <EssayOnSheet no={1} width={300}>
              설날에는{" "}
              <span className={styles.messy}>
                송편<span className={styles.messyOver}>떡국</span>
              </span>
              을 먹는다.
            </EssayOnSheet>
          </Figure>

          <Subtitle2 className={styles.section}>칸이 모자랄 때 — 빈 번호 칸에 이어 쓰기</Subtitle2>
          <Figure ok label="원래 칸 끝 '→ 4번 칸에 계속', 옮긴 칸 맨 앞 '2번 이어서)'">
            <div className={styles.pair}>
              <SheetSide label="앞면">
                <EssayOnSheet no={2} width={330}>
                  전날 밤 일찍 자고 정해진 시간에 일어나 <InkNote>→ 4번 칸에 계속</InkNote>
                </EssayOnSheet>
              </SheetSide>
              <SheetSide label="뒷면">
                <EssayOnSheet no={4} width={300}>
                  <InkNote>2번 이어서)</InkNote> 여유 있게 집을 나선다.
                </EssayOnSheet>
              </SheetSide>
            </div>
          </Figure>

          <Subtitle2 className={styles.section}>너무 많이 틀렸을 때 — 빈 번호 칸에 옮겨 쓰기</Subtitle2>
          <Figure ok label="원래 칸에 크게 X와 '5번 칸에 씀', 옮긴 칸 맨 앞 '3번 답)'">
            <div className={styles.pair}>
              <SheetSide label="앞면">
                <EssayOnSheet no={3} width={330} crossed note="5번 칸에 씀">
                  급식을 빨리 먹고 싶어서
                </EssayOnSheet>
              </SheetSide>
              <SheetSide label="뒷면">
                <EssayOnSheet no={5} width={300}>
                  <InkNote>3번 답)</InkNote> 다투지 않고 모두 안전하게 밥을 받을 수 있기 때문이다.
                </EssayOnSheet>
              </SheetSide>
            </div>
          </Figure>
          <Figure ok={false} label="표시 없이 다른 칸에 쓰기 · 다른 문제의 칸에 쓰기">
            <div className={styles.pair}>
              <SheetSide label="앞면">
                <EssayOnSheet no={3} width={330} />
              </SheetSide>
              <SheetSide label="뒷면">
                <EssayOnSheet no={5} width={300}>
                  다투지 않고 모두 안전하게 밥을 받을 수 있기 때문이다.
                </EssayOnSheet>
              </SheetSide>
            </div>
          </Figure>
        </div>
      );
  }
}

export function LessonCard({ step, title, lesson, onStart }: { step: number; title: string; lesson: Lesson; onStart: () => void }) {
  const styles = useStyles();
  return (
    <Card className={styles.card}>
      <CardHeader header={<Subtitle2>{`${step}단계 · ${title}`}</Subtitle2>} description={<Body1>{lesson.goal}</Body1>} />
      {lesson.demo && <Demo kind={lesson.demo} />}
      <ul className={styles.rules}>
        {lesson.rules.map((rule) => (
          <li key={rule}>
            <Body1>{rule}</Body1>
          </li>
        ))}
      </ul>
      <Button appearance="primary" size="large" onClick={onStart}>
        답안지 쓰기 시작
      </Button>
    </Card>
  );
}
