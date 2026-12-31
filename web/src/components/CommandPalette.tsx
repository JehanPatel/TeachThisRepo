import { useEffect, useState, useRef } from "react";
import { Search } from "lucide-react";

export interface CommandAction {
  id: string;
  label: string;
  group: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  actions: CommandAction[];
  onClose: () => void;
}

export function CommandPalette({ open, actions, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const filtered = q
    ? actions.filter(
        (a) =>
          a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q)
      )
    : actions;

  const safeIdx = Math.max(0, Math.min(selected, Math.max(0, filtered.length - 1)));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(filtered.length - 1, s + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (e.key === "Enter" && filtered[safeIdx]) {
      e.preventDefault();
      filtered[safeIdx].run();
      onClose();
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="cmd-palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="cmd-input-row">
          <Search size={14} style={{ color: "var(--text-dim)" }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelected(0);
            }}
            placeholder="Jump to tab, tour stop, cached repo, or action…"
          />
          <span className="tag">ESC</span>
        </div>

        <div className="cmd-list">
          {filtered.length === 0 ? (
            <div style={{ padding: 14, fontSize: 13, color: "var(--text-dim)" }}>
              No matching commands.
            </div>
          ) : (
            filtered.map((action, idx) => (
              <button
                key={action.id}
                type="button"
                className={`cmd-item ${idx === safeIdx ? "active" : ""}`}
                onMouseEnter={() => setSelected(idx)}
                onClick={() => {
                  action.run();
                  onClose();
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  <span className="tag">{action.group}</span>
                  <span>{action.label}</span>
                </span>
                {action.shortcut && (
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
                    {action.shortcut}
                  </span>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
