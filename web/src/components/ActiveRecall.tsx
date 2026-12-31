import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import type { MiniChallenge, QuizQuestion } from "../types";

interface ActiveRecallProps {
  quiz: QuizQuestion[];
  miniChallenge?: MiniChallenge;
  answers: Record<number, number>;
  repoUrl: string;
  branch: string;
  onAnswer: (qIndex: number, optionIndex: number) => void;
}

export function ActiveRecall({
  quiz,
  miniChallenge,
  answers,
  repoUrl,
  branch,
  onAnswer,
}: ActiveRecallProps) {
  const [showHint, setShowHint] = useState(false);
  const [copiedChallenge, setCopiedChallenge] = useState(false);

  const cleanRepoUrl = repoUrl.replace(/\/tree\/.*$/, "");
  const ref = branch && branch !== "default" ? branch : "HEAD";
  const fileHref = (path: string) => `${cleanRepoUrl}/blob/${encodeURIComponent(ref)}/${path}`;

  const handleCopyChallenge = () => {
    if (!miniChallenge) return;
    const md = `# ${miniChallenge.title} (${miniChallenge.type})\n\n${miniChallenge.prompt}\n\nTarget files: ${miniChallenge.targetFiles.join(", ")}\nHint: ${miniChallenge.hint}`;
    navigator.clipboard?.writeText(md).then(() => {
      setCopiedChallenge(true);
      setTimeout(() => setCopiedChallenge(false), 1500);
    });
  };

  const answeredCount = Object.keys(answers).length;
  const correctCount = quiz.reduce(
    (acc, q, i) => (answers[i] === q.answerIndex ? acc + 1 : acc),
    0
  );

  return (
    <div className="quiz-grid">
      <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
          ACTIVE RECALL PROGRESS
        </span>
        <span className="mono" style={{ fontSize: 13 }}>
          {answeredCount}/{quiz.length} answered · {correctCount} correct
        </span>
      </div>

      {quiz.map((q, qi) => {
        const picked = answers[qi];
        const hasAnswered = picked !== undefined;
        return (
          <div className="panel" key={`${q.question}-${qi}`}>
            <div className="panel-header">
              <span className="mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>
                QUESTION {qi + 1}
              </span>
              <a
                href={fileHref(q.fileRef)}
                target="_blank"
                rel="noreferrer"
                className="file-path"
                style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              >
                {q.fileRef} <ExternalLink size={11} />
              </a>
            </div>

            <div style={{ fontSize: 15, fontWeight: 500, lineHeight: 1.45 }}>{q.question}</div>

            <div className="option-list">
              {q.options.map((opt, oi) => {
                let cls = "option-btn";
                if (hasAnswered) {
                  if (oi === q.answerIndex) cls += " correct";
                  else if (oi === picked && picked !== q.answerIndex) cls += " wrong";
                }
                return (
                  <button
                    key={oi}
                    type="button"
                    className={cls}
                    onClick={() => onAnswer(qi, oi)}
                  >
                    <span className="mono" style={{ color: "var(--text-dim)" }}>
                      {String.fromCharCode(65 + oi)}.
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {hasAnswered && (
              <div className="why-box">
                <div className="why-label">
                  {picked === q.answerIndex ? "Correct" : "Review"} · {q.fileRef}
                </div>
                <div>{q.explanation}</div>
              </div>
            )}
          </div>
        );
      })}

      {miniChallenge && (
        <div className="panel">
          <div className="panel-header">
            <span className="tag">{miniChallenge.type}</span>
            <span className="file-path">{miniChallenge.targetFiles.join(", ")}</span>
          </div>
          <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>{miniChallenge.title}</h3>
          <p style={{ margin: "0 0 12px", fontSize: 14, color: "var(--text-muted)", lineHeight: 1.55 }}>
            {miniChallenge.prompt}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" onClick={() => setShowHint((v) => !v)}>
              {showHint ? "Hide Hint" : "Reveal Hint"}
            </button>
            <button type="button" onClick={handleCopyChallenge}>
              {copiedChallenge ? (
                <>
                  <Check size={12} /> Copied
                </>
              ) : (
                <>
                  <Copy size={12} /> Copy Challenge
                </>
              )}
            </button>
          </div>
          {showHint && (
            <div className="why-box">
              <div className="why-label">Hint</div>
              <div>{miniChallenge.hint}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
