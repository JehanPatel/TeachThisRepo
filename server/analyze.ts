import type { DetectedDependency, DistilledRepo, RepoFile } from "./types.js";
import type { IngestedArchive } from "./github.js";

const MAX_CORE_FILES_CHARS = 18_000;
const MAX_SINGLE_CORE_FILE_CHARS = 4_000;

const ENTRY_BASENAMES = [
  "index.ts",
  "index.tsx",
  "index.js",
  "index.jsx",
  "index.mjs",
  "main.ts",
  "main.tsx",
  "main.js",
  "main.py",
  "main.go",
  "main.rs",
  "app.ts",
  "app.tsx",
  "app.js",
  "app.py",
  "server.ts",
  "server.js",
  "server.py",
  "cli.ts",
  "cli.js",
  "cli.py",
  "lib.rs",
  "__main__.py",
];

const EXT_TO_LANG: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".go": "Go",
  ".rs": "Rust",
  ".java": "Java",
  ".kt": "Kotlin",
  ".rb": "Ruby",
  ".php": "PHP",
  ".cs": "C#",
  ".cpp": "C++",
  ".c": "C",
  ".h": "C/C++",
  ".swift": "Swift",
  ".css": "CSS",
  ".html": "HTML",
  ".json": "JSON",
  ".yaml": "YAML",
  ".yml": "YAML",
  ".toml": "TOML",
  ".md": "Markdown",
  ".sh": "Shell",
  ".sql": "SQL",
};

function isManifestFile(path: string): boolean {
  const lower = path.toLowerCase();
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  if (
    base === "package.json" ||
    base === "requirements.txt" ||
    base === "pyproject.toml" ||
    base === "go.mod" ||
    base === "cargo.toml" ||
    base === "dockerfile" ||
    base === "docker-compose.yml" ||
    base === "docker-compose.yaml" ||
    base === "readme.md" ||
    base === "tsconfig.json" ||
    base.startsWith("vite.config.")
  ) {
    return true;
  }
  if (lower.startsWith(".github/workflows/") && (lower.endsWith(".yml") || lower.endsWith(".yaml"))) {
    return true;
  }
  return false;
}

function parsePackageJson(file: RepoFile): {
  deps: DetectedDependency[];
  scripts: Record<string, string>;
  entryHints: string[];
} {
  const deps: DetectedDependency[] = [];
  const scripts: Record<string, string> = {};
  const entryHints: string[] = [];

  try {
    const pkg = JSON.parse(file.content) as Record<string, unknown>;
    const rawDeps = pkg.dependencies as Record<string, string> | undefined;
    const rawDevDeps = pkg.devDependencies as Record<string, string> | undefined;
    const rawScripts = pkg.scripts as Record<string, string> | undefined;

    if (rawDeps && typeof rawDeps === "object") {
      for (const [name, version] of Object.entries(rawDeps)) {
        deps.push({ name, version: String(version), source: file.path, scope: "runtime" });
      }
    }
    if (rawDevDeps && typeof rawDevDeps === "object") {
      for (const [name, version] of Object.entries(rawDevDeps)) {
        deps.push({ name, version: String(version), source: file.path, scope: "dev" });
      }
    }
    if (rawScripts && typeof rawScripts === "object") {
      for (const [name, cmd] of Object.entries(rawScripts)) {
        scripts[name] = String(cmd);
      }
    }

    if (typeof pkg.main === "string") entryHints.push(pkg.main.replace(/^\.\//, ""));
    if (typeof pkg.module === "string") entryHints.push(pkg.module.replace(/^\.\//, ""));
    if (typeof pkg.bin === "string") entryHints.push(pkg.bin.replace(/^\.\//, ""));
    if (pkg.bin && typeof pkg.bin === "object") {
      for (const v of Object.values(pkg.bin as Record<string, unknown>)) {
        if (typeof v === "string") entryHints.push(v.replace(/^\.\//, ""));
      }
    }
  } catch {
    // Ignore malformed JSON manifest
  }

  return { deps, scripts, entryHints };
}

function parseRequirementsTxt(file: RepoFile): DetectedDependency[] {
  const deps: DetectedDependency[] = [];
  for (const rawLine of file.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("-")) continue;
    const match = line.match(/^([A-Za-z0-9_.\-\[\]]+)\s*(.*)$/);
    if (match) {
      deps.push({
        name: match[1],
        version: match[2].trim() || "*",
        source: file.path,
        scope: "runtime",
      });
    }
  }
  return deps;
}

function parseGoMod(file: RepoFile): DetectedDependency[] {
  const deps: DetectedDependency[] = [];
  let inRequireBlock = false;
  for (const rawLine of file.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("//")) continue;
    if (line.startsWith("require (")) {
      inRequireBlock = true;
      continue;
    }
    if (inRequireBlock && line === ")") {
      inRequireBlock = false;
      continue;
    }
    if (inRequireBlock) {
      const [name, version] = line.split(/\s+/);
      if (name && version) {
        deps.push({ name, version, source: file.path, scope: "runtime" });
      }
    } else if (line.startsWith("require ")) {
      const parts = line.slice(8).trim().split(/\s+/);
      if (parts[0] && parts[1]) {
        deps.push({ name: parts[0], version: parts[1], source: file.path, scope: "runtime" });
      }
    }
  }
  return deps;
}

function parseCargoToml(file: RepoFile): DetectedDependency[] {
  const deps: DetectedDependency[] = [];
  let section: "none" | "runtime" | "dev" = "none";
  for (const rawLine of file.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      if (line === "[dependencies]") section = "runtime";
      else if (line === "[dev-dependencies]") section = "dev";
      else section = "none";
      continue;
    }
    if (section === "none") continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx > 0) {
      const name = line.slice(0, eqIdx).trim();
      const val = line.slice(eqIdx + 1).trim();
      const versionMatch = val.match(/["']([^"']+)["']/);
      deps.push({
        name,
        version: versionMatch ? versionMatch[1] : val.slice(0, 30),
        source: file.path,
        scope: section,
      });
    }
  }
  return deps;
}

function parsePyprojectToml(file: RepoFile): DetectedDependency[] {
  const deps: DetectedDependency[] = [];
  let inDeps = false;
  for (const rawLine of file.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^dependencies\s*=\s*\[/.test(line)) {
      inDeps = !line.includes("]");
      const inlineMatches = line.matchAll(/["']([A-Za-z0-9_.\-\[\]]+)([^"']*)["']/g);
      for (const m of inlineMatches) {
        deps.push({ name: m[1], version: m[2].trim() || "*", source: file.path, scope: "runtime" });
      }
      continue;
    }
    if (inDeps) {
      if (line.startsWith("]")) {
        inDeps = false;
        continue;
      }
      const match = line.match(/["']([A-Za-z0-9_.\-\[\]]+)([^"']*)["']/);
      if (match) {
        deps.push({ name: match[1], version: match[2].trim() || "*", source: file.path, scope: "runtime" });
      }
    }
  }
  return deps;
}

function scoreFileImportance(file: RepoFile, entrySet: Set<string>, manifestSet: Set<string>): number {
  const lower = file.path.toLowerCase();
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  const depth = file.path.split("/").length - 1;

  let score = 0;
  if (entrySet.has(file.path)) score += 100;
  if (base === "readme.md" && depth === 0) score += 90;
  if (manifestSet.has(file.path)) score += 80 - depth * 5;
  if (ENTRY_BASENAMES.includes(base)) score += 50 - depth * 8;
  if (lower.startsWith("src/") || lower.startsWith("server/") || lower.startsWith("lib/") || lower.startsWith("app/")) {
    score += 30 - depth * 4;
  }
  if (lower.includes(".test.") || lower.includes(".spec.") || lower.includes("__tests__")) {
    score -= 25;
  }
  if (file.size > 0 && file.size <= 15_000) score += 10;
  return score;
}

export function analyzeRepository(archive: IngestedArchive): DistilledRepo {
  const fileTree = archive.files.map((f) => f.path).sort();
  const manifests: string[] = [];
  const manifestSet = new Set<string>();
  const dependencies: DetectedDependency[] = [];
  const scripts: Record<string, string> = {};
  const entryHints = new Set<string>();
  const languages: Record<string, number> = {};

  for (const file of archive.files) {
    const base = file.path.slice(file.path.lastIndexOf("/") + 1).toLowerCase();
    const dot = base.lastIndexOf(".");
    if (dot >= 0) {
      const ext = base.slice(dot);
      const lang = EXT_TO_LANG[ext];
      if (lang) {
        languages[lang] = (languages[lang] || 0) + 1;
      }
    }

    if (isManifestFile(file.path)) {
      manifests.push(file.path);
      manifestSet.add(file.path);

      if (base === "package.json") {
        const parsed = parsePackageJson(file);
        dependencies.push(...parsed.deps);
        if (Object.keys(scripts).length === 0) {
          Object.assign(scripts, parsed.scripts);
        } else {
          for (const [k, v] of Object.entries(parsed.scripts)) {
            scripts[`${file.path}:${k}`] = v;
          }
        }
        for (const h of parsed.entryHints) entryHints.add(h);
      } else if (base === "requirements.txt") {
        dependencies.push(...parseRequirementsTxt(file));
      } else if (base === "go.mod") {
        dependencies.push(...parseGoMod(file));
      } else if (base === "cargo.toml") {
        dependencies.push(...parseCargoToml(file));
      } else if (base === "pyproject.toml") {
        dependencies.push(...parsePyprojectToml(file));
      }
    }
  }

  // Detect entry points
  const entryPoints: string[] = [];
  const entrySet = new Set<string>();
  for (const file of archive.files) {
    const lower = file.path.toLowerCase();
    const base = lower.slice(lower.lastIndexOf("/") + 1);
    const matchesHint = [...entryHints].some((hint) => lower === hint.toLowerCase());
    if (matchesHint || ENTRY_BASENAMES.includes(base)) {
      entryPoints.push(file.path);
      entrySet.add(file.path);
    }
  }

  entryPoints.sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));

  // Deduplicate dependencies by name + scope
  const seenDeps = new Set<string>();
  const uniqueDeps: DetectedDependency[] = [];
  for (const dep of dependencies) {
    const key = `${dep.scope}:${dep.name}`;
    if (!seenDeps.has(key)) {
      seenDeps.add(key);
      uniqueDeps.push(dep);
    }
  }

  // Select top core files within char budget
  const ranked = [...archive.files].sort(
    (a, b) => scoreFileImportance(b, entrySet, manifestSet) - scoreFileImportance(a, entrySet, manifestSet)
  );

  const coreFiles: RepoFile[] = [];
  let totalChars = 0;
  for (const file of ranked) {
    if (totalChars >= MAX_CORE_FILES_CHARS) break;
    const content =
      file.content.length > MAX_SINGLE_CORE_FILE_CHARS
        ? `${file.content.slice(0, MAX_SINGLE_CORE_FILE_CHARS)}\n... [truncated]`
        : file.content;
    if (totalChars + content.length > MAX_CORE_FILES_CHARS && coreFiles.length >= 4) {
      continue;
    }
    coreFiles.push({ path: file.path, content, size: file.size });
    totalChars += content.length;
  }

  return {
    owner: archive.ref.owner,
    repo: archive.ref.repo,
    branch: archive.branchUsed,
    url: archive.ref.url,
    totalFilesScanned: archive.totalFilesScanned,
    keptFileCount: archive.files.length,
    droppedNoiseCount: archive.droppedNoiseCount,
    fileTree,
    manifests,
    entryPoints: entryPoints.slice(0, 8),
    languages,
    dependencies: uniqueDeps,
    scripts,
    coreFiles,
  };
}
