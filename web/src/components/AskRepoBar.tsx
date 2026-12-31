import { useState } from "react";
import { Loader2, MessageSquare, Send, X } from "lucide-react";
import type { ApiKeySettings, CourseData, ModelSettings, ProviderMeta } from "../types";

interface AskRepoBarProps {
  course: CourseData;
  apiKeys: ApiKeySettings;
  modelOverrides: ModelSettings;
  open: boolean;
  onToggle: (open: boolean) => void;
  onProviderMeta: (meta: ProviderMeta) => void;
}

interface QAEntry {
  question: string;
  answer: string;
  provider?: string;
}

const STARTERS = [
  "Where does execution start?",
  "How does data flow end-to-end?",
  "What are the main risks or edge cases?",
];

export function AskRepoBar({
  course,
  apiKeys,
  modelOverrides,
  open,
  onToggle,
  onProviderMeta,
}: AskRepoBarProps) {
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<QAEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError(null);
    setQuestion("");

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          courseData: course,
          apiKeys,
          modelOverrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Request failed (${res.status}).`);
        return;
      }
      if (data.providerMeta) onProviderMeta(data.providerMeta as ProviderMeta);
      setHistory((prev) => [
        {
          question: trimmed,
          answer: data.answer || "No answer returned.",
          provider: data.providerMeta
            ? `${data.providerMeta.provider}/${data.providerMeta.model}`
            : undefined,
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        className="ask-fab"
        onClick={() => onToggle(true)}
        title="Ask a follow-up question about this repo"
      >
        <MessageSquare size={13} /> Ask This Repo
      </button>
    );
  }

  return (
    <section className="ask-drawer" aria-label="Ask This Repo">
      <div className="ask-drawer-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <MessageSquare size={13} /> Ask {course.repo.owner}/{course.repo.repo}
        </span>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span className="mono" style={{ fontSize: 10, color: "var(--text-dim)" }}>
            uses cached context (no re-download)
          </span>
          <button type="button" onClick={() => onToggle(false)} style={{ padding: 4 }} aria-label="Close Ask panel">
            <X size={13} />
          </button>
        </div>
      </div>

      <form
        className="ask-form"
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask anything about this repository…"
          disabled={loading}
        />
        <button type="submit" className="primary" disabled={loading || !question.trim()}>
          {loading ? <Loader2 size={13} className="spin" /> : <Send size={13} />}
          Ask
        </button>
      </form>

      <div className="ask-starters">
        {STARTERS.map((s) => (
          <button key={s} type="button" disabled={loading} onClick={() => submitQuestion(s)}>
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
          Error: {error}
        </div>
      )}

      {history.length > 0 && (
        <div className="ask-history">
          {history.map((entry, idx) => (
            <div className="ask-entry" key={`${entry.question}-${idx}`}>
              <div className="ask-q">Q: {entry.question}</div>
              <div className="ask-a">{entry.answer}</div>
              {entry.provider && (
                <div className="mono" style={{ fontSize: 10, color: "var(--text-dim)", marginTop: 4 }}>
                  via {entry.provider}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
