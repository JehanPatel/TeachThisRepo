import { useEffect, useMemo, useRef, useState } from "react";
import { Command, Download, KeyRound, Loader2, Trash2, Upload } from "lucide-react";
import type {
  ApiKeySettings,
  CachedRepoEntry,
  CourseData,
  Difficulty,
  HealthResponse,
  ModelSettings,
  ProviderAttempt,
  ProviderMeta,
} from "./types";
import { ReadingTour } from "./components/ReadingTour";
import { StackXRay } from "./components/StackXRay";
import { ExecutionTrace } from "./components/ExecutionTrace";
import { ActiveRecall } from "./components/ActiveRecall";
import { RebuildBlueprint } from "./components/RebuildBlueprint";
import { ProviderBadge } from "./components/ProviderBadge";
import { ApiKeysModal } from "./components/ApiKeysModal";
import { ArchitectureDiagram } from "./components/ArchitectureDiagram";
import { FileTreeSidebar } from "./components/FileTreeSidebar";
import { CommandPalette, type CommandAction } from "./components/CommandPalette";
import { AskRepoBar } from "./components/AskRepoBar";
import { exportAsHtml, exportAsJson, exportAsMarkdown, parseImportedJson } from "./export";

const STORAGE_KEY = "teachthisrepo:cache:v2";
const KEYS_STORAGE_KEY = "teachthisrepo:keys:v1";
const MODELS_STORAGE_KEY = "teachthisrepo:models:v1";

type TabId = "tour" | "stack" | "trace" | "quiz" | "rebuild";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function repoCacheKey(owner: string, repo: string, branch: string, difficulty: Difficulty): string {
  return `${owner}/${repo}@${branch}#${difficulty}`.toLowerCase();
}

function sameRepoBase(a: CachedRepoEntry, b: CourseData): boolean {
  return (
    a.course.repo.owner.toLowerCase() === b.repo.owner.toLowerCase() &&
    a.course.repo.repo.toLowerCase() === b.repo.repo.toLowerCase() &&
    a.course.repo.branch.toLowerCase() === b.repo.branch.toLowerCase()
  );
}

export default function App() {
  const [urlInput, setUrlInput] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("builder");
  const [activeTab, setActiveTab] = useState<TabId>("tour");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [cache, setCache] = useState<CachedRepoEntry[]>(() => {
    const v2 = loadJson<CachedRepoEntry[]>(STORAGE_KEY, []);
    if (v2.length) return v2;
    return loadJson<CachedRepoEntry[]>("teachthisrepo:cache:v1", []);
  });
  const [course, setCourse] = useState<CourseData | null>(null);
  const [tourIndex, setTourIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [rebuildChecked, setRebuildChecked] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [releveling, setReleveling] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressStage, setProgressStage] = useState("");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorAttempts, setErrorAttempts] = useState<ProviderAttempt[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [apiKeys, setApiKeys] = useState<ApiKeySettings>(() =>
    loadJson<ApiKeySettings>(KEYS_STORAGE_KEY, {})
  );
  const [modelOverrides, setModelOverrides] = useState<ModelSettings>(() =>
    loadJson<ModelSettings>(MODELS_STORAGE_KEY, {})
  );
  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleUpdateProviderMeta = (meta: ProviderMeta) => {
    setCourse((prev) => (prev ? { ...prev, providerMeta: meta } : prev));
  };

  const browserProviders = Object.entries(apiKeys)
    .filter(([, v]) => Boolean(v?.trim()))
    .map(([k]) => k);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: HealthResponse | null) => {
        if (data) setHealth(data);
      })
      .catch(() => {
        // Backend may still be starting up
      });
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Track elapsed timer while loading/releveling (progressPct/stage driven by real SSE for ingest)
  useEffect(() => {
    if (!loading && !releveling) return;
    const startedAt = Date.now();
    setElapsedSec(0);
    if (releveling) {
      setProgressPct(22);
      setProgressStage(`Re-leveling explanations for ${difficulty}…`);
    }
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000);
      if (releveling) {
        setProgressPct((prev) => Math.min(92, prev + (prev < 65 ? 6 : 1.5)));
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [loading, releveling, difficulty]);

  const persistCurrent = (
    nextCourse: CourseData,
    nextTourIdx: number,
    nextQuiz: Record<number, number>,
    nextRebuild: Record<string, boolean>
  ) => {
    const key = repoCacheKey(
      nextCourse.repo.owner,
      nextCourse.repo.repo,
      nextCourse.repo.branch,
      nextCourse.difficulty
    );
    const entry: CachedRepoEntry = {
      key,
      course: nextCourse,
      progress: {
        tourIndex: nextTourIdx,
        quizAnswers: nextQuiz,
        rebuildChecked: nextRebuild,
      },
      savedAt: new Date().toISOString(),
    };
    setCache((prev) => {
      const nextCache = [entry, ...prev.filter((c) => c.key !== key)].slice(0, 24);
      saveJson(STORAGE_KEY, nextCache);
      return nextCache;
    });
  };

  const handleLoadCached = (entry: CachedRepoEntry) => {
    setCourse(entry.course);
    setUrlInput(entry.course.repo.url);
    setDifficulty(entry.course.difficulty);
    setTourIndex(entry.progress.tourIndex || 0);
    setQuizAnswers(entry.progress.quizAnswers || {});
    setRebuildChecked(entry.progress.rebuildChecked || {});
    setErrorMsg(null);
    setErrorAttempts([]);
  };

  const handleDeleteCached = (key: string) => {
    setCache((prev) => {
      const next = prev.filter((c) => c.key !== key);
      saveJson(STORAGE_KEY, next);
      return next;
    });
    if (
      course &&
      repoCacheKey(course.repo.owner, course.repo.repo, course.repo.branch, course.difficulty) ===
        key
    ) {
      setCourse(null);
    }
  };

  const handleIngest = async (e?: React.FormEvent, overrideUrl?: string) => {
    e?.preventDefault();
    const targetUrl = (overrideUrl ?? urlInput).trim();
    if (!targetUrl) {
      setErrorMsg("Enter a public GitHub repository URL.");
      return;
    }

    setLoading(true);
    setProgressPct(5);
    setProgressStage("Connecting to local server…");
    setErrorMsg(null);
    setErrorAttempts([]);

    try {
      const res = await fetch("/api/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          url: targetUrl,
          difficulty,
          apiKeys,
          modelOverrides,
          stream: true,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let doneCourse: CourseData | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() || "";

          for (const chunk of chunks) {
            const dataLine = chunk
              .split("\n")
              .find((l) => l.startsWith("data:"));
            if (!dataLine) continue;
            const raw = dataLine.slice(5).trim();
            if (!raw) continue;

            try {
              const evt = JSON.parse(raw) as {
                type: string;
                pct?: number;
                stage?: string;
                course?: CourseData;
                error?: string;
                attempts?: ProviderAttempt[];
              };
              if (evt.type === "progress") {
                if (typeof evt.pct === "number") setProgressPct(evt.pct);
                if (evt.stage) setProgressStage(evt.stage);
              } else if (evt.type === "done" && evt.course) {
                doneCourse = evt.course;
              } else if (evt.type === "error") {
                setErrorMsg(evt.error || "Failed to generate crash course.");
                if (Array.isArray(evt.attempts)) setErrorAttempts(evt.attempts);
                return;
              }
            } catch {
              // Ignore malformed SSE event chunk
            }
          }
        }

        if (doneCourse) {
          setProgressPct(100);
          setProgressStage("Course ready.");
          setCourse(doneCourse);
          setUrlInput(doneCourse.repo.url);
          setTourIndex(0);
          setQuizAnswers({});
          setRebuildChecked({});
          setActiveTab("tour");
          persistCurrent(doneCourse, 0, {}, {});
        }
        return;
      }

      // Non-SSE JSON fallback
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || `Request failed with HTTP ${res.status}.`);
        if (Array.isArray(data.attempts)) setErrorAttempts(data.attempts);
        return;
      }
      const nextCourse = data as CourseData;
      setProgressPct(100);
      setProgressStage("Course ready.");
      setCourse(nextCourse);
      setUrlInput(nextCourse.repo.url);
      setTourIndex(0);
      setQuizAnswers({});
      setRebuildChecked({});
      setActiveTab("tour");
      persistCurrent(nextCourse, 0, {}, {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Network error contacting local API.");
    } finally {
      setLoading(false);
    }
  };

  const handleDifficultyChange = async (nextLevel: Difficulty) => {
    if (nextLevel === difficulty) return;
    setDifficulty(nextLevel);

    if (!course) return;

    // Instant load from per-difficulty cache if already generated!
    const existing = cache.find(
      (entry) => sameRepoBase(entry, course) && entry.course.difficulty === nextLevel
    );
    if (existing) {
      handleLoadCached(existing);
      return;
    }

    setReleveling(true);
    setErrorMsg(null);
    setErrorAttempts([]);

    try {
      const res = await fetch("/api/relevel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          courseData: course,
          difficulty: nextLevel,
          apiKeys,
          modelOverrides,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || `Re-level failed with HTTP ${res.status}.`);
        if (Array.isArray(data.attempts)) setErrorAttempts(data.attempts);
        return;
      }
      const updated = data as CourseData;
      setCourse(updated);
      persistCurrent(updated, tourIndex, quizAnswers, rebuildChecked);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to re-level explanations.");
    } finally {
      setReleveling(false);
    }
  };

  const handleTourChange = (idx: number) => {
    setTourIndex(idx);
    setActiveTab("tour");
    if (course) persistCurrent(course, idx, quizAnswers, rebuildChecked);
  };

  const handleQuizAnswer = (qi: number, oi: number) => {
    const next = { ...quizAnswers, [qi]: oi };
    setQuizAnswers(next);
    if (course) persistCurrent(course, tourIndex, next, rebuildChecked);
  };

  const handleRebuildToggle = (key: string) => {
    const next = { ...rebuildChecked, [key]: !rebuildChecked[key] };
    setRebuildChecked(next);
    if (course) persistCurrent(course, tourIndex, quizAnswers, next);
  };

  const handleSaveKeys = (nextKeys: ApiKeySettings, nextModels: ModelSettings) => {
    setApiKeys(nextKeys);
    setModelOverrides(nextModels);
    saveJson(KEYS_STORAGE_KEY, nextKeys);
    saveJson(MODELS_STORAGE_KEY, nextModels);
    setErrorMsg(null);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const imported = parseImportedJson(text);
      setCourse(imported);
      setUrlInput(imported.repo.url);
      setDifficulty(imported.difficulty);
      setTourIndex(0);
      setQuizAnswers({});
      setRebuildChecked({});
      setActiveTab("tour");
      setErrorMsg(null);
      persistCurrent(imported, 0, {}, {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to import JSON bundle.");
    }
  };

  const noProvidersConfigured =
    health !== null &&
    health.llmMode !== "cascade" &&
    health.configuredProviders.length === 0 &&
    browserProviders.length === 0;

  // Completion counters for tab strip
  const rebuildTotal = course
    ? course.rebuildBlueprint.reduce((sum, bp) => sum + bp.checklist.length, 0)
    : 0;
  const rebuildDone = course
    ? course.rebuildBlueprint.reduce(
        (sum, bp, bi) => sum + bp.checklist.filter((_, ci) => rebuildChecked[`${bi}:${ci}`]).length,
        0
      )
    : 0;
  const quizAnswered = Object.keys(quizAnswers).length;

  const commandActions = useMemo<CommandAction[]>(() => {
    const actions: CommandAction[] = [
      { id: "open-keys", label: "Configure API Keys & Models", group: "Setup", run: () => setKeysModalOpen(true) },
      { id: "import-json", label: "Import .teachthisrepo.json Bundle", group: "File", run: () => importInputRef.current?.click() },
    ];
    if (course) {
      actions.push(
        { id: "ask-repo", label: "Ask This Repo (Q&A)", group: "Ask", run: () => setAskOpen(true) },
        { id: "tab-tour", label: "Go to Reading Tour", group: "Tab", run: () => setActiveTab("tour") },
        { id: "tab-stack", label: "Go to Stack X-Ray", group: "Tab", run: () => setActiveTab("stack") },
        { id: "tab-trace", label: "Go to Execution Trace", group: "Tab", run: () => setActiveTab("trace") },
        { id: "tab-quiz", label: "Go to Quiz & Challenge", group: "Tab", run: () => setActiveTab("quiz") },
        { id: "tab-rebuild", label: "Go to Rebuild Smaller", group: "Tab", run: () => setActiveTab("rebuild") },
        { id: "exp-md", label: "Export Markdown (.md)", group: "Export", run: () => exportAsMarkdown(course) },
        { id: "exp-html", label: "Export Standalone HTML (.html)", group: "Export", run: () => exportAsHtml(course) },
        { id: "exp-json", label: "Export Shareable JSON (.json)", group: "Export", run: () => exportAsJson(course) },
        ...course.readingTour.map((s, i) => ({
          id: `stop-${i}`,
          label: `${i + 1}. ${s.title} (${s.file})`,
          group: "Stop",
          run: () => handleTourChange(i),
        }))
      );
    }
    cache.forEach((entry) => {
      actions.push({
        id: `cache-${entry.key}`,
        label: `${entry.course.repo.owner}/${entry.course.repo.repo} (${entry.course.difficulty})`,
        group: "Recent",
        run: () => handleLoadCached(entry),
      });
    });
    return actions;
  }, [course, cache]);

  return (
    <div className="app-shell">
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: "none" }}
        onChange={handleImportFile}
      />

      <header className="topbar">
        <div className="wordmark">TeachThisRepo</div>

        <form className="url-form" onSubmit={(e) => handleIngest(e)}>
          <input
            type="url"
            placeholder="https://github.com/owner/repo"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            aria-label="GitHub repository URL"
          />
          <button type="submit" className="primary" disabled={loading || releveling}>
            {loading ? (
              <>
                <Loader2 size={14} className="spin" /> Teaching…
              </>
            ) : (
              "Teach Me"
            )}
          </button>
        </form>

        <div className="controls-row">
          <div className="difficulty-dial" role="group" aria-label="Difficulty level">
            {(["beginner", "builder", "architect"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                className={difficulty === lvl ? "active" : ""}
                disabled={releveling || loading}
                onClick={() => handleDifficultyChange(lvl)}
              >
                {lvl[0].toUpperCase() + lvl.slice(1)}
              </button>
            ))}
          </div>

          <ProviderBadge
            health={health}
            activeMeta={course?.providerMeta}
            browserProviders={browserProviders}
          />

          <button type="button" onClick={() => setKeysModalOpen(true)}>
            <KeyRound size={13} />
            API Keys{browserProviders.length > 0 ? ` (${browserProviders.length})` : ""}
          </button>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
          >
            <Command size={13} />
            <span className="mono" style={{ fontSize: 11 }}>
              Ctrl+K
            </span>
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="Import a saved .teachthisrepo.json course"
          >
            <Upload size={13} /> Import
          </button>

          <div className="provider-badge-wrap">
            <button
              type="button"
              disabled={!course}
              onClick={() => setExportOpen((v) => !v)}
            >
              <Download size={13} /> Export
            </button>
            {exportOpen && course && (
              <div className="popover" style={{ width: 210 }}>
                <button
                  type="button"
                  style={{ width: "100%", marginBottom: 6 }}
                  onClick={() => {
                    exportAsMarkdown(course);
                    setExportOpen(false);
                  }}
                >
                  Download .md
                </button>
                <button
                  type="button"
                  style={{ width: "100%", marginBottom: 6 }}
                  onClick={() => {
                    exportAsHtml(course);
                    setExportOpen(false);
                  }}
                >
                  Download .html
                </button>
                <button
                  type="button"
                  style={{ width: "100%" }}
                  onClick={() => {
                    exportAsJson(course);
                    setExportOpen(false);
                  }}
                >
                  Download .json
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {noProvidersConfigured && (
        <div className="banner">
          <div>
            <strong>Setup required:</strong> Add a free-tier LLM API key right here in the browser
            (Gemini, Groq, Cerebras, OpenRouter, or Mistral). Stored only in{" "}
            <code>localStorage</code>.
          </div>
          <button type="button" className="primary" onClick={() => setKeysModalOpen(true)}>
            <KeyRound size={13} /> Add API Key
          </button>
        </div>
      )}

      {(loading || releveling) && (
        <div className="progress-banner" role="status" aria-live="polite">
          <div className="progress-meta">
            <span className="progress-stage">
              <Loader2 size={12} className="spin" /> {progressStage}
            </span>
            <span className="mono">
              {Math.round(progressPct)}% · {elapsedSec.toFixed(1)}s
            </span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="banner error">
          <div>
            <strong>Error:</strong> {errorMsg}
            {errorAttempts.length > 0 && (
              <div style={{ marginTop: 6, fontSize: 12, color: "var(--text-muted)" }} className="mono">
                {errorAttempts.map((a, i) => (
                  <div key={i} style={{ marginTop: 2 }}>
                    {a.provider}/{a.model}: {a.status} ({a.latencyMs}ms)
                    {a.error ? ` — ${a.error}` : ""}
                  </div>
                ))}
              </div>
            )}
          </div>
          <button type="button" onClick={() => setErrorMsg(null)}>
            Dismiss
          </button>
        </div>
      )}

      <div className="workspace">
        <aside className="recent-drawer">
          <h3>Recent Repos</h3>
          {cache.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-dim)" }}>
              Cached locally in <span className="mono">localStorage</span>.
            </div>
          ) : (
            cache.map((entry) => {
              const isActive =
                course !== null &&
                repoCacheKey(
                  course.repo.owner,
                  course.repo.repo,
                  course.repo.branch,
                  course.difficulty
                ) === entry.key;
              return (
                <div key={entry.key} style={{ display: "flex", gap: 4 }}>
                  <button
                    type="button"
                    className={`recent-item ${isActive ? "active" : ""}`}
                    onClick={() => handleLoadCached(entry)}
                  >
                    <span className="recent-name">
                      {entry.course.repo.owner}/{entry.course.repo.repo}
                    </span>
                    <span className="recent-meta">
                      {entry.course.difficulty} · {entry.course.readingTour.length} stops
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove cached repo"
                    style={{ padding: "6px 7px" }}
                    onClick={() => handleDeleteCached(entry.key)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })
          )}

          {course && (
            <FileTreeSidebar
              files={course.contextSnapshot?.fileTree || []}
              entryPoint={course.overview.entryPoint}
              stops={course.readingTour}
              activeStopIndex={tourIndex}
              repoUrl={course.repo.url}
              branch={course.repo.branch}
              onSelectStop={handleTourChange}
            />
          )}
        </aside>

        <main className="main-pane">
          {!course ? (
            <div className="empty-state">
              <h2>Turn any public GitHub repo into a guided crash course.</h2>
              <p>
                Paste a repository URL above. TeachThisRepo fetches the tarball in a single HTTP request,
                extracts manifests and entry points deterministically with zero tokens, and builds a
                structured reading tour, stack breakdown, execution trace, quiz, and 3-file rebuild plan.
              </p>
              <div className="example-links">
                {[
                  "https://github.com/JehanPatel/BrowserSelfHealer",
                  "https://github.com/JehanPatel/Palantir-OSINT",
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    className="mono"
                    onClick={() => {
                      setUrlInput(sample);
                      handleIngest(undefined, sample);
                    }}
                  >
                    {sample.replace("https://github.com/", "")}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <section className="course-header">
                <div className="course-title-row">
                  <h1 className="course-title">
                    {course.repo.owner}/{course.repo.repo} — {course.overview.title}
                  </h1>
                  <span className="course-meta">
                    {course.repo.keptFileCount} files
                    {course.repo.estimatedTokens
                      ? ` · ~${(course.repo.estimatedTokens / 1000).toFixed(1)}k tokens`
                      : ""}
                    {course.repo.coreFilesCount ? ` · ${course.repo.coreFilesCount} core files` : ""}
                    {` · entry: ${course.overview.entryPoint}`}
                    {releveling ? " · re-leveling…" : ""}
                  </span>
                </div>
                <p className="course-summary">{course.overview.summary}</p>
                <div className="mental-model">
                  <strong
                    className="mono"
                    style={{ fontSize: 11, textTransform: "uppercase", color: "var(--text-dim)" }}
                  >
                    Mental Model:{" "}
                  </strong>
                  {course.overview.mentalModel}
                </div>

                <ArchitectureDiagram
                  entryPoint={course.overview.entryPoint}
                  stops={course.readingTour}
                  activeStopIndex={tourIndex}
                  onSelectStop={handleTourChange}
                />
              </section>

              <nav className="tab-strip" aria-label="Course sections">
                {(
                  [
                    ["tour", `Reading Tour ${course.readingTour.length ? `${tourIndex + 1}/${course.readingTour.length}` : ""}`],
                    ["stack", `Stack X-Ray ${course.stackXRay.length ? `(${course.stackXRay.length})` : ""}`],
                    ["trace", `Execution Trace ${course.executionTrace.length ? `(${course.executionTrace.length})` : ""}`],
                    ["quiz", `Quiz & Challenge ${course.quiz.length ? `${quizAnswered}/${course.quiz.length}` : ""}`],
                    ["rebuild", `Rebuild Smaller ${rebuildTotal ? `${rebuildDone}/${rebuildTotal}` : ""}`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`tab-btn ${activeTab === id ? "active" : ""}`}
                    onClick={() => setActiveTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              <div className="tab-content">
                <AskRepoBar
                  course={course}
                  apiKeys={apiKeys}
                  modelOverrides={modelOverrides}
                  open={askOpen}
                  onToggle={setAskOpen}
                  onProviderMeta={handleUpdateProviderMeta}
                />

                {activeTab === "tour" && (
                  <ReadingTour
                    stops={course.readingTour}
                    activeIndex={tourIndex}
                    repoUrl={course.repo.url}
                    repoName={`${course.repo.owner}/${course.repo.repo}`}
                    branch={course.repo.branch}
                    difficulty={course.difficulty}
                    apiKeys={apiKeys}
                    modelOverrides={modelOverrides}
                    onChangeIndex={handleTourChange}
                    onProviderMeta={handleUpdateProviderMeta}
                  />
                )}
                {activeTab === "stack" && (
                  <StackXRay
                    items={course.stackXRay}
                    languages={course.languages}
                    languageCounts={course.repo.languages}
                    modules={course.modules}
                    detectedDependencies={course.repo.detectedDependencies}
                  />
                )}
                {activeTab === "trace" && (
                  <ExecutionTrace
                    traces={course.executionTrace}
                    repoUrl={course.repo.url}
                    branch={course.repo.branch}
                  />
                )}
                {activeTab === "quiz" && (
                  <ActiveRecall
                    quiz={course.quiz}
                    miniChallenge={course.miniChallenge}
                    answers={quizAnswers}
                    repoUrl={course.repo.url}
                    branch={course.repo.branch}
                    onAnswer={handleQuizAnswer}
                  />
                )}
                {activeTab === "rebuild" && (
                  <RebuildBlueprint
                    items={course.rebuildBlueprint}
                    checked={rebuildChecked}
                    onToggle={handleRebuildToggle}
                  />
                )}
              </div>
            </>
          )}
        </main>
      </div>

      <ApiKeysModal
        open={keysModalOpen}
        initialKeys={apiKeys}
        initialModels={modelOverrides}
        onSave={handleSaveKeys}
        onClose={() => setKeysModalOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        actions={commandActions}
        onClose={() => setPaletteOpen(false)}
      />
    </div>
  );
}
