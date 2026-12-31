import { useState } from "react";
import { ExternalLink } from "lucide-react";
import type {
  DetectedDependency,
  LanguageInsight,
  ModuleInsight,
  StackXRayItem,
} from "../types";

interface StackXRayProps {
  items: StackXRayItem[];
  languages?: LanguageInsight[];
  languageCounts?: Record<string, number>;
  modules?: ModuleInsight[];
  detectedDependencies?: DetectedDependency[];
}

function safeUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getRegistryUrl(dep: DetectedDependency): string | null {
  const src = dep.source.toLowerCase();
  if (src.endsWith("package.json")) {
    return `https://www.npmjs.com/package/${encodeURIComponent(dep.name)}`;
  }
  if (src.endsWith("requirements.txt") || src.endsWith("pyproject.toml")) {
    return `https://pypi.org/project/${encodeURIComponent(dep.name)}/`;
  }
  if (src.endsWith("go.mod")) {
    return `https://pkg.go.dev/${dep.name}`;
  }
  if (src.endsWith("cargo.toml")) {
    return `https://crates.io/crates/${encodeURIComponent(dep.name)}`;
  }
  return null;
}

export function StackXRay({
  items,
  languages = [],
  languageCounts = {},
  modules = [],
  detectedDependencies = [],
}: StackXRayProps) {
  const [filter, setFilter] = useState<"all" | "core" | "glue" | "tooling">("all");

  const visible = filter === "all" ? items : items.filter((item) => item.category === filter);

  const countEntries = Object.entries(languageCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {/* Languages & Why Used */}
      {(languages.length > 0 || countEntries.length > 0) && (
        <section className="panel">
          <div className="panel-header">
            <span style={{ fontWeight: 600, fontSize: 15 }}>Languages Used & Why</span>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
              {countEntries.map(([lang, count]) => `${lang} (${count})`).join(" · ")}
            </span>
          </div>

          {languages.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {languages.map((lang, idx) => {
                const href = safeUrl(lang.docsUrl);
                const fileCount = languageCounts[lang.language];
                return (
                  <div
                    key={`${lang.language}-${idx}`}
                    style={{
                      border: "1px solid var(--border)",
                      background: "var(--bg)",
                      padding: "10px 12px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 4,
                      }}
                    >
                      <span className="mono" style={{ fontWeight: 600, fontSize: 13 }}>
                        {lang.language}
                        {fileCount ? ` · ${fileCount} files` : ""}
                      </span>
                      {href && (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="mono"
                          style={{
                            fontSize: 11,
                            color: "var(--text-muted)",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          Docs <ExternalLink size={11} />
                        </a>
                      )}
                    </div>
                    <div style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.5 }}>
                      {lang.whyUsed}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {countEntries.map(([lang, count]) => `${lang}: ${count} files`).join(" · ")}
            </div>
          )}
        </section>
      )}

      {/* Stack X-Ray Table */}
      <section>
        <div className="filter-bar">
          {(["all", "core", "glue", "tooling"] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              className={filter === cat ? "primary" : ""}
              onClick={() => setFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {visible.length === 0 ? (
          <div className="panel" style={{ color: "var(--text-muted)" }}>
            No tools matched this category.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tool</th>
                  <th>Category</th>
                  <th>Plain-English Role</th>
                  <th>Why Used Here</th>
                  <th>What the Author Skipped</th>
                  <th>Resource</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item, idx) => {
                  const href = safeUrl(item.docsUrl);
                  return (
                    <tr key={`${item.name}-${idx}`}>
                      <td className="mono" style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
                        {item.name}
                      </td>
                      <td>
                        <span className="tag">{item.category}</span>
                      </td>
                      <td>{item.role}</td>
                      <td style={{ color: "var(--text-muted)" }}>{item.whyUsed}</td>
                      <td style={{ color: "var(--text-dim)" }}>{item.whatWasSkipped}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noreferrer"
                            className="mono"
                            style={{
                              fontSize: 11,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            Link <ExternalLink size={11} />
                          </a>
                        ) : (
                          <span style={{ color: "var(--text-dim)" }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modules & Detected Dependencies */}
      {(modules.length > 0 || detectedDependencies.length > 0) && (
        <section className="panel">
          <div className="panel-header">
            <span style={{ fontWeight: 600, fontSize: 15 }}>Modules & Dependencies</span>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
              {modules.length > 0 ? `${modules.length} key modules · ` : ""}
              {detectedDependencies.length} detected packages
            </span>
          </div>

          {modules.length > 0 && (
            <div style={{ marginBottom: detectedDependencies.length > 0 ? 16 : 0, overflowX: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Type</th>
                    <th>Purpose</th>
                    <th>Resource</th>
                  </tr>
                </thead>
                <tbody>
                  {modules.map((mod, idx) => {
                    const href = safeUrl(mod.docsUrl);
                    return (
                      <tr key={`${mod.name}-${idx}`}>
                        <td className="mono" style={{ fontWeight: 600 }}>
                          {mod.name}
                        </td>
                        <td>
                          <span className="tag">{mod.kind}</span>
                        </td>
                        <td style={{ color: "var(--text-muted)" }}>{mod.purpose}</td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="mono"
                              style={{
                                fontSize: 11,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              Docs <ExternalLink size={11} />
                            </a>
                          ) : (
                            <span style={{ color: "var(--text-dim)" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {detectedDependencies.length > 0 && (
            <div>
              <div className="why-label" style={{ marginBottom: 8 }}>
                All Detected Manifest Packages
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {detectedDependencies.map((dep, idx) => {
                  const href = getRegistryUrl(dep);
                  const label = `${dep.name}${dep.version && dep.version !== "*" ? ` @ ${dep.version}` : ""}`;
                  return href ? (
                    <a
                      key={`${dep.scope}-${dep.name}-${idx}`}
                      href={href}
                      target="_blank"
                      rel="noreferrer"
                      className="tag"
                      style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4 }}
                      title={`${dep.scope} dependency from ${dep.source}`}
                    >
                      {label} <ExternalLink size={10} />
                    </a>
                  ) : (
                    <span
                      key={`${dep.scope}-${dep.name}-${idx}`}
                      className="tag"
                      title={`${dep.scope} dependency from ${dep.source}`}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
