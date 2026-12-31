import { useState, useRef, useEffect } from "react";
import type { HealthResponse, ProviderMeta } from "../types";

interface ProviderBadgeProps {
  health: HealthResponse | null;
  activeMeta?: ProviderMeta;
  browserProviders?: string[];
}

export function ProviderBadge({ health, activeMeta, browserProviders = [] }: ProviderBadgeProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const mergedProviders = Array.from(
    new Set([...browserProviders, ...(health?.configuredProviders || [])])
  );
  const mode = activeMeta?.mode || health?.llmMode || "direct";
  const provider = activeMeta?.provider || mergedProviders[0] || "unconfigured";
  const hasFailover = (activeMeta?.attempts || []).some(
    (a) => a.status === 429 || a.status === 503 || (typeof a.status === "number" && a.status >= 400)
  );
  const noKeys = !activeMeta && health !== null && mergedProviders.length === 0 && health.llmMode !== "cascade";

  return (
    <div className="provider-badge-wrap" ref={ref}>
      <button
        type="button"
        className="provider-badge"
        onClick={() => setOpen((v) => !v)}
        title="Inspect LLM backend mode and failover attempts"
      >
        <span className={`dot ${noKeys ? "warn" : ""}`} />
        <span>
          {mode} · {noKeys ? "no keys" : provider}
          {hasFailover ? " (failover)" : ""}
        </span>
      </button>

      {open && (
        <div className="popover">
          <div className="popover-title">LLM Backend Status</div>
          <div style={{ color: "var(--text-muted)", marginBottom: 8 }}>
            Mode: <span className="mono">{mode}</span>
            {health?.cascadePackage ? ` (${health.cascadePackage})` : ""}
            <br />
            Configured:{" "}
            <span className="mono">
              {mergedProviders.length ? mergedProviders.join(", ") : "none"}
            </span>
          </div>

          {activeMeta ? (
            <>
              <div className="popover-title" style={{ marginTop: 10 }}>
                Last Request Attempts ({activeMeta.attempts.length})
              </div>
              {activeMeta.attempts.map((attempt, idx) => (
                <div className="attempt-row" key={`${attempt.provider}-${idx}`}>
                  <span>
                    {attempt.provider} / {attempt.model}
                  </span>
                  <span>
                    {attempt.status} · {attempt.latencyMs}ms
                  </span>
                </div>
              ))}
            </>
          ) : (
            <div style={{ color: "var(--text-dim)", fontSize: 11 }}>
              No course generated yet in this session.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
