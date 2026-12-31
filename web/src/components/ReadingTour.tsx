import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Copy, ExternalLink, Loader2, X } from "lucide-react";
import type {
  ApiKeySettings,
  Difficulty,
  ModelSettings,
  ProviderMeta,
  ReadingTourStop,
} from "../types";
import { highlightLine } from "../highlight";

interface ReadingTourProps {
  stops: ReadingTourStop[];
  activeIndex: number;
  repoUrl: string;
  repoName: string;
  branch: string;
  difficulty: Difficulty;
  apiKeys: ApiKeySettings;
  modelOverrides: ModelSettings;
  onChangeIndex: (idx: number) => void;
  onProviderMeta?: (meta: ProviderMeta) => void;
}

export function ReadingTour({
  stops,
  activeIndex,
  repoUrl,
  repoName,
  branch,
  difficulty,
  apiKeys,
  modelOverrides,
  onChangeIndex,
  onProviderMeta,
}: ReadingTourProps) {
  const [copied, setCopied] = useState(false);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [lineError, setLineError] = useState<string | null>(null);
  const [lineCache, setLineCache] = useState<Record<string, string>>({});

  const safeIndex = Math.max(0, Math.min(activeIndex, stops.length - 1));
  const stop = stops[safeIndex];

  useEffect(() => {
    setCopied(false);
    setSelectedLine(null);
    setLineError(null);
  }, [safeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" && safeIndex < stops.length - 1) {
        onChangeIndex(safeIndex + 1);
      } else if (e.key === "ArrowLeft" && safeIndex > 0) {
        onChangeIndex(safeIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [safeIndex, stops.length, onChangeIndex]);

  if (!stop) {
    return <div className="panel">No reading tour stops were generated for this repository.</div>;
  }

  const lines = (stop.codeSnippet || "").split(/\r?\n/);
  const startLine = Number.isFinite(stop.startLine) && stop.startLine > 0 ? stop.startLine : 1;
  const endLine =
    Number.isFinite(stop.endLine) && stop.endLine >= startLine
      ? stop.endLine
      : startLine + lines.length - 1;
  const cleanRepoUrl = repoUrl.replace(/\/tree\/.*$/, "");
  const ref = branch && branch !== "default" ? branch : "HEAD";
  const githubHref = `${cleanRepoUrl}/blob/${encodeURIComponent(ref)}/${stop.file}#L${startLine}-L${endLine}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(stop.codeSnippet || "").then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const handleExplainLine = async (lineOffset: number) => {
    const absLine = startLine + lineOffset;
    const text = lines[lineOffset] || "";
    if (!text.trim()) return;

    setSelectedLine(absLine);
    setLineError(null);

    const cacheKey = `${repoName}:${stop.file}:${absLine}:${difficulty}`;
    if (lineCache[cacheKey]) {
      return;
    }

    setExplaining(true);
    try {
      const res = await fetch("/api/explain-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          file: stop.file,
          lineNumber: absLine,
          lineContent: text,
          contextSnippet: stop.codeSnippet,
          repoName,
          difficulty,
          apiKeys,
          modelOverrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLineError(data.error || `Request failed (${res.status}).`);
        return;
      }
      if (data.providerMeta) onProviderMeta?.(data.providerMeta as ProviderMeta);
      setLineCache((prev) => ({
        ...prev,
        [cacheKey]: data.explanation || "No explanation returned.",
      }));
    } catch (err) {
      setLineError(err instanceof Error ? err.message : "Network error explaining line.");
    } finally {
      setExplaining(false);
    }
  };

  const activeCacheKey =
    selectedLine !== null ? `${repoName}:${stop.file}:${selectedLine}:${difficulty}` : null;
  const activeExplanation = activeCacheKey ? lineCache[activeCacheKey] : null;

  return (
    <div>
      <div className="tour-stepper" aria-label="Reading tour stops">
        {stops.map((s, idx) => (
          <button
            key={`${s.file}-${idx}`}
            type="button"
            className={`stop-pill ${idx === safeIndex ? "active" : ""}`}
            onClick={() => onChangeIndex(idx)}
          >
            {idx + 1}. {s.title.length > 24 ? `${s.title.slice(0, 24)}…` : s.title}
          </button>
        ))}
      </div>

      <div className="tour-layout">
        <div className="panel">
          <div className="panel-header">
            <span className="mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>
              STOP {safeIndex + 1} / {stops.length}
            </span>
            <a
              href={githubHref}
              target="_blank"
              rel="noreferrer"
              className="file-path"
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
              title="Open lines on GitHub"
            >
              {stop.file} · L{startLine}–{endLine} <ExternalLink size={11} />
            </a>
          </div>

          <h3 style={{ margin: "0 0 10px", fontSize: 17, fontWeight: 600 }}>{stop.title}</h3>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "var(--text-muted)" }}>
            {stop.explanation}
          </p>

          <div className="why-box">
            <div className="why-label">Why this file next?</div>
            <div>{stop.whyItMatters}</div>
          </div>

          <div className="tour-nav">
            <button
              type="button"
              disabled={safeIndex === 0}
              onClick={() => onChangeIndex(safeIndex - 1)}
            >
              <ArrowLeft size={14} /> Previous
            </button>
            <span className="mono">Use ← / → keys</span>
            <button
              type="button"
              disabled={safeIndex >= stops.length - 1}
              onClick={() => onChangeIndex(safeIndex + 1)}
            >
              Next <ArrowRight size={14} />
            </button>
          </div>
        </div>

        <div className="code-frame">
          <div className="code-frame-bar">
            <a
              href={githubHref}
              target="_blank"
              rel="noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                color: "var(--text-muted)",
                textDecoration: "none",
              }}
            >
              <span>{stop.file}</span>
              <ExternalLink size={11} />
            </a>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 10, color: "var(--text-dim)" }}>click any line to explain</span>
              <span>
                L{startLine}–{endLine}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                style={{ padding: "2px 7px", fontSize: 11 }}
                title="Copy snippet"
              >
                {copied ? (
                  <>
                    <Check size={11} /> Copied
                  </>
                ) : (
                  <>
                    <Copy size={11} /> Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <pre className="code-block">
            {lines.map((line, i) => {
              const absLine = startLine + i;
              const isSelected = selectedLine === absLine;
              return (
                <div
                  key={i}
                  className={`code-line clickable ${isSelected ? "selected" : ""}`}
                  onClick={() => handleExplainLine(i)}
                  title={line.trim() ? "Click to explain this line" : undefined}
                >
                  <span className="line-num">{absLine}</span>
                  <span className="line-text">{highlightLine(line)}</span>
                </div>
              );
            })}
          </pre>

          {selectedLine !== null && (
            <div className="line-explain-box">
              <div className="line-explain-head">
                <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
                  LINE {selectedLine} EXPLANATION
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedLine(null)}
                  style={{ padding: 2 }}
                  aria-label="Close line explanation"
                >
                  <X size={12} />
                </button>
              </div>
              {explaining && !activeExplanation && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-muted)" }}>
                  <Loader2 size={12} className="spin" /> Explaining line {selectedLine}…
                </div>
              )}
              {lineError && (
                <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Error: {lineError}
                </div>
              )}
              {activeExplanation && (
                <div style={{ fontSize: 13, lineHeight: 1.55, color: "var(--text)" }}>
                  {activeExplanation}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
