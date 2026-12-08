import type { PracticeSet } from "@omr-practice/shared";

const CIRCLED = ["①", "②", "③", "④", "⑤"];

/** 시험지 — 학교 출제원안지 양식처럼 (안내문, 문항 [배점], 논술형 1>, 1-1., ∘ 답란) */
export function ExamPaper({ set }: { set: PracticeSet }) {
  return (
    <article className="paper">
      <h2>
        {set.semester}학기 {set.round}차 지필평가 연습 · {set.subject}
      </h2>
      <ol className="intro">
        {set.intro.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>

      {set.choices.map((q) => (
        <section key={q.no} className="question">
          <div>
            <b>{q.no}.</b> {q.text} [{q.points}점]
          </div>
          <div className="options">
            {q.options.map((option, i) => (
              <span key={i}>
                {CIRCLED[i]} {option}
              </span>
            ))}
          </div>
        </section>
      ))}

      {set.essays.map((essay) => (
        <section key={essay.no} className="question">
          <div className="essay-head">
            논술형 {essay.no}&gt; {essay.text}
          </div>
          {essay.parts?.map((part) => (
            <div key={part.label} className="part">
              {part.label}. {part.text}
            </div>
          ))}
          {essay.items &&
            Array.from({ length: essay.items }, (_, i) => (
              <div key={i} className="blank-line">
                ∘
              </div>
            ))}
        </section>
      ))}
    </article>
  );
}
