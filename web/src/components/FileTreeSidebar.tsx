import { useState } from "react";
import { ChevronDown, ChevronRight, FileCode2, Folder } from "lucide-react";
import type { ReadingTourStop } from "../types";

interface FileTreeSidebarProps {
  files: string[];
  entryPoint: string;
  stops: ReadingTourStop[];
  activeStopIndex: number;
  repoUrl: string;
  branch: string;
  onSelectStop: (idx: number) => void;
}

export function FileTreeSidebar({
  files,
  entryPoint,
  stops,
  activeStopIndex,
  repoUrl,
  branch,
  onSelectStop,
}: FileTreeSidebarProps) {
  const [open, setOpen] = useState(false);

  if (!files.length) return null;

  const stopIndexByFile = new Map<string, number>();
  stops.forEach((s, i) => {
    if (!stopIndexByFile.has(s.file)) {
      stopIndexByFile.set(s.file, i);
    }
  });

  const cleanRepoUrl = repoUrl.replace(/\/tree\/.*$/, "");
  const ref = branch && branch !== "default" ? branch : "HEAD";

  return (
    <div className="tree-section">
      <button
        type="button"
        className="tree-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} />
          <span>File Tree</span>
        </span>
        <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
          {files.length}
        </span>
      </button>

      {open && (
        <div className="tree-list">
          {files.slice(0, 80).map((file) => {
            const stopIdx = stopIndexByFile.get(file);
            const isEntry = file === entryPoint;
            const isActive = stopIdx !== undefined && stopIdx === activeStopIndex;
            const githubHref = `${cleanRepoUrl}/blob/${encodeURIComponent(ref)}/${file}`;

            if (stopIdx !== undefined) {
              return (
                <button
                  key={file}
                  type="button"
                  className={`tree-item ${isActive ? "active" : ""}`}
                  onClick={() => onSelectStop(stopIdx)}
                  title={`Jump to Reading Tour Stop #${stopIdx + 1}`}
                >
                  <FileCode2 size={12} style={{ flexShrink: 0 }} />
                  <span className="tree-name">{file}</span>
                  <span className="tree-badge">{isEntry ? "E" : `#${stopIdx + 1}`}</span>
                </button>
              );
            }

            return (
              <a
                key={file}
                href={githubHref}
                target="_blank"
                rel="noreferrer"
                className="tree-item link"
                title={`Open ${file} on GitHub`}
              >
                <FileCode2 size={12} style={{ flexShrink: 0, opacity: 0.5 }} />
                <span className="tree-name">{file}</span>
              </a>
            );
          })}
          {files.length > 80 && (
            <div style={{ padding: "4px 8px", fontSize: 11, color: "var(--text-dim)" }}>
              + {files.length - 80} more files
            </div>
          )}
        </div>
      )}
    </div>
  );
}
