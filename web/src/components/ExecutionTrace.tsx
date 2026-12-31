import { useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import type { ExecutionTrace as ExecutionTraceType } from "../types";

interface ExecutionTraceProps {
  traces: ExecutionTraceType[];
  repoUrl: string;
  branch: string;
}

export function ExecutionTrace({ traces, repoUrl, branch }: ExecutionTraceProps) {
  const [traceIdx, setTraceIdx] = useState(0);
  const [stepIdx, setStepIdx] = useState(0);

  const trace = traces[Math.min(traceIdx, traces.length - 1)];
  if (!trace || !trace.steps.length) {
    return <div className="panel">No execution traces were generated for this repository.</div>;
  }

  const safeStep = Math.max(0, Math.min(stepIdx, trace.steps.length - 1));
  const step = trace.steps[safeStep];
  const cleanRepoUrl = repoUrl.replace(/\/tree\/.*$/, "");
  const ref = branch && branch !== "default" ? branch : "HEAD";
  const githubHref = `${cleanRepoUrl}/blob/${encodeURIComponent(ref)}/${step.file}`;

  return (
    <div>
      {traces.length > 1 && (
        <div className="filter-bar">
          {traces.map((t, i) => (
            <button
              key={t.action}
              type="button"
              className={i === traceIdx ? "primary" : ""}
              onClick={() => {
                setTraceIdx(i);
                setStepIdx(0);
              }}
            >
              Trace {i + 1}: {t.action}
            </button>
          ))}
        </div>
      )}

      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="why-label">User Action / Command</div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>{trace.action}</div>
          </div>
          <span className="mono" style={{ fontSize: 12, color: "var(--text-dim)" }}>
            HOP {safeStep + 1} / {trace.steps.length}
          </span>
        </div>

        <div className="trace-hops">
          {trace.steps.map((s, i) => (
            <button
              key={`${s.file}-${s.symbol}-${i}`}
              type="button"
              className={`stop-pill ${i === safeStep ? "active" : ""}`}
              onClick={() => setStepIdx(i)}
            >
              {i + 1}. {s.symbol}
            </button>
          ))}
        </div>

        <div className="file-path" style={{ marginBottom: 8 }}>
          <a
            href={githubHref}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "var(--text-muted)" }}
          >
            {step.file} <ExternalLink size={11} />
          </a>{" "}
          → <strong style={{ color: "var(--text)" }}>{step.symbol}</strong>
        </div>

        <div className="hop-grid">
          <div className="hop-box">
            <div className="hop-box-label">Input</div>
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>{step.input}</div>
          </div>
          <div className="hop-box">
            <div className="hop-box-label">Transform</div>
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>{step.transform}</div>
          </div>
          <div className="hop-box">
            <div className="hop-box-label">Output</div>
            <div style={{ fontSize: 13, lineHeight: 1.5 }}>{step.output}</div>
          </div>
        </div>

        <div className="tour-nav">
          <button type="button" disabled={safeStep === 0} onClick={() => setStepIdx(safeStep - 1)}>
            <ArrowLeft size={14} /> Previous Hop
          </button>
          <button
            type="button"
            disabled={safeStep >= trace.steps.length - 1}
            onClick={() => setStepIdx(safeStep + 1)}
          >
            Next Hop <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
