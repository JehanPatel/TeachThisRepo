import type { RebuildBlueprintItem } from "../types";

interface RebuildBlueprintProps {
  items: RebuildBlueprintItem[];
  checked: Record<string, boolean>;
  onToggle: (key: string) => void;
}

export function RebuildBlueprint({ items, checked, onToggle }: RebuildBlueprintProps) {
  const totalTasks = items.reduce((sum, bp) => sum + bp.checklist.length, 0);
  const doneTasks = items.reduce(
    (sum, bp, bi) =>
      sum + bp.checklist.filter((_, ci) => checked[`${bi}:${ci}`]).length,
    0
  );

  return (
    <div>
      <div className="panel" style={{ marginBottom: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>Weekend 3-File Rebuild Checklist</div>
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            The smallest version of this repo you can build from scratch to lock in the architecture.
          </div>
        </div>
        <span className="mono" style={{ fontSize: 13 }}>
          {doneTasks}/{totalTasks} done
        </span>
      </div>

      <div className="blueprint-grid">
        {items.map((bp, bi) => (
          <div className="panel" key={`${bp.file}-${bi}`}>
            <div className="panel-header">
              <span className="mono" style={{ fontWeight: 600 }}>
                {bi + 1}. {bp.file}
              </span>
            </div>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
              {bp.purpose}
            </p>
            <div>
              {bp.checklist.map((step, ci) => {
                const key = `${bi}:${ci}`;
                return (
                  <label className="check-item" key={key}>
                    <input
                      type="checkbox"
                      checked={Boolean(checked[key])}
                      onChange={() => onToggle(key)}
                    />
                    <span
                      style={{
                        textDecoration: checked[key] ? "line-through" : "none",
                        color: checked[key] ? "var(--text-dim)" : "var(--text)",
                      }}
                    >
                      {step}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
