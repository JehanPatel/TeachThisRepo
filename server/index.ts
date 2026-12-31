import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { fetchAndUnpackRepo } from "./github.js";
import { analyzeRepository } from "./analyze.js";
import {
  AllProvidersFailedError,
  NoProvidersConfiguredError,
  generateCompletion,
  generateJsonCompletion,
  getLLMHealth,
  testProviderKey,
  type ApiKeyOverrides,
  type ModelOverrides,
} from "./llm.js";
import type {
  CourseData,
  CourseOverview,
  Difficulty,
  DistilledRepo,
  ExecutionTrace,
  LanguageInsight,
  MiniChallenge,
  ModuleInsight,
  QuizQuestion,
  ReadingTourStop,
  RebuildBlueprintItem,
  StackXRayItem,
} from "./types.js";

function loadEnvFile(): void {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  try {
    const content = readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore unreadable .env
  }
}

loadEnvFile();

interface LLMCoursePayload {
  overview: CourseOverview;
  languages?: LanguageInsight[];
  modules?: ModuleInsight[];
  readingTour: ReadingTourStop[];
  stackXRay: StackXRayItem[];
  executionTrace: ExecutionTrace[];
  quiz: QuizQuestion[];
  miniChallenge: MiniChallenge;
  rebuildBlueprint: RebuildBlueprintItem[];
}

function normalizeDifficulty(input: unknown): Difficulty {
  if (input === "beginner" || input === "builder" || input === "architect") {
    return input;
  }
  return "builder";
}

function difficultyGuidance(difficulty: Difficulty): string {
  switch (difficulty) {
    case "beginner":
      return "Audience: Beginner developer. Avoid dense jargon, explain concepts with concrete analogies, spell out what every file and library does in plain English, and keep explanations warm and encouraging.";
    case "builder":
      return "Audience: Working builder / intermediate engineer. Focus on practical architecture, how modules wire together, key trade-offs, and how to modify or extend the codebase quickly.";
    case "architect":
      return "Audience: Senior architect. Focus on system boundaries, data flow invariants, failure modes, dependency surface area, scalability trade-offs, and what abstractions were intentionally avoided.";
  }
}

const SYSTEM_PROMPT = `You are TeachThisRepo, a concise senior software engineer creating an interactive, guided crash course for a GitHub repository.
You MUST respond with valid JSON ONLY — no markdown fences, no commentary before or after the JSON object.
Ground every file path, symbol, dependency, and code snippet strictly in the repository data provided. Do NOT invent files or libraries that are not present.`;

function buildIngestPrompt(distilled: DistilledRepo, difficulty: Difficulty): string {
  const fileBlocks = distilled.coreFiles
    .slice(0, 12)
    .map((f) => {
      const numbered = f.content
        .split(/\r?\n/)
        .slice(0, 90)
        .map((line, i) => `${i + 1}: ${line}`)
        .join("\n");
      return `=== FILE: ${f.path} ===\n${numbered}`;
    })
    .join("\n\n");

  return `${difficultyGuidance(difficulty)}

Repository: ${distilled.owner}/${distilled.repo} (branch: ${distilled.branch})
Languages: ${JSON.stringify(distilled.languages)}
Detected entry points: ${JSON.stringify(distilled.entryPoints)}
Manifests: ${JSON.stringify(distilled.manifests)}
Scripts: ${JSON.stringify(distilled.scripts)}
Dependencies: ${JSON.stringify(distilled.dependencies.slice(0, 25))}
File tree (${distilled.fileTree.length} files):
${distilled.fileTree.slice(0, 60).join("\n")}

Core source files (line numbers included for reference):
${fileBlocks}

Return a JSON object with this EXACT shape:
{
  "overview": {
    "title": "Short crisp title for this repo",
    "summary": "2-3 sentence summary of what it does",
    "mentalModel": "1-2 sentence core mental model to hold in your head",
    "entryPoint": "exact path to the primary entry file"
  },
  "languages": [
    {
      "language": "TypeScript",
      "whyUsed": "Why this language fits this repository's goals",
      "docsUrl": "https://www.typescriptlang.org/docs/"
    }
  ],
  "modules": [
    {
      "name": "package or local module name",
      "kind": "package" | "local",
      "purpose": "Short description of what this module provides",
      "docsUrl": "Official docs or package URL if public package"
    }
  ],
  "readingTour": [
    {
      "file": "exact/path/to/file",
      "startLine": 1,
      "endLine": 25,
      "title": "Stop title",
      "explanation": "What this section does",
      "whyItMatters": "Why you should read this file next",
      "codeSnippet": "Exact 5-25 line snippet copied from the file above (without line numbers)"
    }
  ],
  "stackXRay": [
    {
      "name": "tool or dependency name",
      "role": "Plain-English role in this repo",
      "category": "core" | "glue" | "tooling",
      "whyUsed": "Why the author chose it here",
      "whatWasSkipped": "Common heavier alternative the author skipped",
      "docsUrl": "Official documentation URL for this tool"
    }
  ],
  "executionTrace": [
    {
      "action": "A common user action or command",
      "steps": [
        {
          "file": "exact/path",
          "symbol": "function or handler name",
          "input": "What enters this step",
          "transform": "What happens inside",
          "output": "What comes out"
        }
      ]
    }
  ],
  "quiz": [
    {
      "question": "Repo-specific recall question",
      "options": ["A", "B", "C", "D"],
      "answerIndex": 0,
      "explanation": "Why this option is right",
      "fileRef": "exact/path/to/file"
    }
  ],
  "miniChallenge": {
    "type": "break-and-fix" | "add-a-feature",
    "title": "Short challenge title",
    "prompt": "Small, concrete exercise tailored to this repo",
    "hint": "Actionable hint pointing to the right file/symbol",
    "targetFiles": ["exact/path"]
  },
  "rebuildBlueprint": [
    {
      "file": "minimal-file-name",
      "purpose": "Role in a tiny weekend rebuild",
      "checklist": ["Step 1", "Step 2", "Step 3"]
    }
  ]
}

Requirements:
- languages: cover the primary coding languages detected, why each was used, and an official docs/learning URL.
- modules: list key detected packages and major local modules/directories (up to 12 items) with official resource links where applicable.
- readingTour: 5 to 8 ordered stops in the exact best reading order.
- stackXRay: cover the most important detected dependencies/tools (up to 10 items), including official docsUrl links.
- executionTrace: 1 to 2 realistic traces, each with 3 to 6 steps.
- quiz: 3 to 5 multiple-choice questions with 4 options each.
- rebuildBlueprint: exactly 3 minimal core files needed to recreate a tiny version from scratch.`;
}

function buildRelevelPrompt(courseData: CourseData, difficulty: Difficulty): string {
  return `${difficultyGuidance(difficulty)}

Rewrite the explanations, titles, and tone of the following crash course for the new difficulty level: "${difficulty}".
Preserve the exact repo facts, file paths, line ranges, code snippets, and answer indices (keep the same JSON schema).
Repository: ${courseData.repo.owner}/${courseData.repo.repo}

Existing course JSON:
${JSON.stringify({
  overview: courseData.overview,
  languages: courseData.languages,
  modules: courseData.modules,
  readingTour: courseData.readingTour,
  stackXRay: courseData.stackXRay,
  executionTrace: courseData.executionTrace,
  quiz: courseData.quiz,
  miniChallenge: courseData.miniChallenge,
  rebuildBlueprint: courseData.rebuildBlueprint,
})}

Return ONLY the updated JSON object with keys: overview, languages, modules, readingTour, stackXRay, executionTrace, quiz, miniChallenge, rebuildBlueprint.`;
}

const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "no-referrer");
});

app.use("/api/*", cors());

app.onError((err, c) => {
  console.error("[TeachThisRepo] Unhandled server error:", err.message);
  return c.json({ error: "Internal server error." }, 500);
});

app.get("/api/health", async (c) => {
  const health = await getLLMHealth();
  return c.json({
    status: "ok",
    ...health,
  });
});

app.post("/api/test-key", async (c) => {
  let body: { provider?: keyof ApiKeyOverrides; apiKey?: string };
  try {
    body = (await c.req.json()) as { provider?: keyof ApiKeyOverrides; apiKey?: string };
  } catch {
    return c.json({ ok: false, message: "Invalid JSON body." }, 400);
  }

  if (!body.provider || !body.apiKey?.trim()) {
    return c.json({ ok: false, message: "Provider and API key are required." }, 400);
  }

  const result = await testProviderKey(body.provider, body.apiKey);
  return c.json(result, result.ok ? 200 : 200);
});

app.post("/api/ingest", async (c) => {
  let body: {
    url?: string;
    difficulty?: unknown;
    apiKeys?: ApiKeyOverrides;
    modelOverrides?: ModelOverrides;
    stream?: boolean;
  };
  try {
    body = (await c.req.json()) as {
      url?: string;
      difficulty?: unknown;
      apiKeys?: ApiKeyOverrides;
      modelOverrides?: ModelOverrides;
      stream?: boolean;
    };
  } catch {
    return c.json({ error: "Invalid JSON request body." }, 400);
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  const difficulty = normalizeDifficulty(body.difficulty);
  const apiKeys = body.apiKeys && typeof body.apiKeys === "object" ? body.apiKeys : undefined;
  const modelOverrides =
    body.modelOverrides && typeof body.modelOverrides === "object" ? body.modelOverrides : undefined;
  const wantsSSE = Boolean(body.stream) || (c.req.header("accept") || "").includes("text/event-stream");

  if (!url) {
    return c.json({ error: "Please provide a public GitHub repository URL." }, 400);
  }

  const runPipeline = async (
    emit?: (event: { type: string; [key: string]: unknown }) => Promise<void>
  ): Promise<CourseData> => {
    await emit?.({ type: "progress", pct: 12, stage: "Fetching repository tarball (1 HTTP request)…" });
    const archive = await fetchAndUnpackRepo(url);

    await emit?.({
      type: "progress",
      pct: 34,
      stage: `Unpacked ${archive.totalFilesScanned} files, filtered ${archive.droppedNoiseCount} noise files…`,
    });
    const distilled = analyzeRepository(archive);

    const prompt = buildIngestPrompt(distilled, difficulty);
    const estimatedTokens = Math.ceil((SYSTEM_PROMPT.length + prompt.length) / 4);
    const coreFilesCount = Math.min(12, distilled.coreFiles.length);

    await emit?.({
      type: "progress",
      pct: 48,
      stage: `Analyzed ${distilled.keptFileCount} files (~${(estimatedTokens / 1000).toFixed(1)}k tokens across ${coreFilesCount} core files)…`,
      estimatedTokens,
      coreFilesCount,
    });

    const { data, meta } = await generateJsonCompletion<LLMCoursePayload>(
      SYSTEM_PROMPT,
      prompt,
      apiKeys,
      modelOverrides,
      (stage) => {
        void emit?.({ type: "progress", pct: 68, stage, estimatedTokens, coreFilesCount });
      }
    );

    await emit?.({ type: "progress", pct: 96, stage: "Finalizing course & caching locally…" });

    return {
      repo: {
        owner: distilled.owner,
        repo: distilled.repo,
        branch: distilled.branch,
        url: distilled.url,
        keptFileCount: distilled.keptFileCount,
        totalFilesScanned: distilled.totalFilesScanned,
        estimatedTokens,
        coreFilesCount,
        languages: distilled.languages,
        detectedDependencies: distilled.dependencies,
        entryPoints: distilled.entryPoints,
      },
      difficulty,
      generatedAt: new Date().toISOString(),
      overview: data.overview,
      languages: Array.isArray(data.languages) ? data.languages : [],
      modules: Array.isArray(data.modules) ? data.modules : [],
      readingTour: Array.isArray(data.readingTour) ? data.readingTour : [],
      stackXRay: Array.isArray(data.stackXRay) ? data.stackXRay : [],
      executionTrace: Array.isArray(data.executionTrace) ? data.executionTrace : [],
      quiz: Array.isArray(data.quiz) ? data.quiz : [],
      miniChallenge: data.miniChallenge,
      rebuildBlueprint: Array.isArray(data.rebuildBlueprint) ? data.rebuildBlueprint : [],
      providerMeta: meta,
      contextSnapshot: {
        fileTree: distilled.fileTree.slice(0, 120),
        manifests: distilled.manifests,
        scripts: distilled.scripts,
        coreFiles: distilled.coreFiles.slice(0, 12).map((f) => ({
          path: f.path,
          snippet: f.content.slice(0, 1800),
        })),
      },
    };
  };

  if (wantsSSE) {
    return streamSSE(c, async (stream) => {
      const emit = async (payload: { type: string; [key: string]: unknown }) => {
        await stream.writeSSE({ data: JSON.stringify(payload) });
      };
      try {
        const courseData = await runPipeline(emit);
        await emit({ type: "done", course: courseData });
      } catch (err) {
        if (err instanceof NoProvidersConfiguredError) {
          await emit({ type: "error", error: err.message, code: "NO_PROVIDERS" });
        } else if (err instanceof AllProvidersFailedError) {
          await emit({
            type: "error",
            error: err.message,
            code: "ALL_PROVIDERS_FAILED",
            attempts: err.attempts,
          });
        } else {
          await emit({
            type: "error",
            error: err instanceof Error ? err.message : "Failed to generate crash course.",
          });
        }
      }
    });
  }

  try {
    const courseData = await runPipeline();
    return c.json(courseData);
  } catch (err) {
    if (err instanceof NoProvidersConfiguredError) {
      return c.json({ error: err.message, code: "NO_PROVIDERS" }, 503);
    }
    if (err instanceof AllProvidersFailedError) {
      return c.json(
        {
          error: err.message,
          code: "ALL_PROVIDERS_FAILED",
          attempts: err.attempts,
        },
        502
      );
    }
    const message = err instanceof Error ? err.message : "Failed to generate crash course.";
    const status = message.includes("not found")
      ? 404
      : message.includes("Only public") ||
          message.includes("Invalid URL") ||
          message.includes("Please enter") ||
          message.includes("must include")
        ? 400
        : 502;
    return c.json({ error: message }, status);
  }
});

app.post("/api/relevel", async (c) => {
  let body: {
    courseData?: CourseData;
    difficulty?: unknown;
    apiKeys?: ApiKeyOverrides;
    modelOverrides?: ModelOverrides;
  };
  try {
    body = (await c.req.json()) as {
      courseData?: CourseData;
      difficulty?: unknown;
      apiKeys?: ApiKeyOverrides;
      modelOverrides?: ModelOverrides;
    };
  } catch {
    return c.json({ error: "Invalid JSON request body." }, 400);
  }

  if (!body.courseData || !body.courseData.repo) {
    return c.json({ error: "Missing courseData in request body." }, 400);
  }

  const difficulty = normalizeDifficulty(body.difficulty);
  const apiKeys = body.apiKeys && typeof body.apiKeys === "object" ? body.apiKeys : undefined;
  const modelOverrides =
    body.modelOverrides && typeof body.modelOverrides === "object" ? body.modelOverrides : undefined;

  try {
    const prompt = buildRelevelPrompt(body.courseData, difficulty);
    const { data, meta } = await generateJsonCompletion<LLMCoursePayload>(
      SYSTEM_PROMPT,
      prompt,
      apiKeys,
      modelOverrides
    );

    const updated: CourseData = {
      ...body.courseData,
      difficulty,
      generatedAt: new Date().toISOString(),
      overview: data.overview || body.courseData.overview,
      languages: Array.isArray(data.languages) ? data.languages : body.courseData.languages || [],
      modules: Array.isArray(data.modules) ? data.modules : body.courseData.modules || [],
      readingTour: Array.isArray(data.readingTour) ? data.readingTour : body.courseData.readingTour,
      stackXRay: Array.isArray(data.stackXRay) ? data.stackXRay : body.courseData.stackXRay,
      executionTrace: Array.isArray(data.executionTrace) ? data.executionTrace : body.courseData.executionTrace,
      quiz: Array.isArray(data.quiz) ? data.quiz : body.courseData.quiz,
      miniChallenge: data.miniChallenge || body.courseData.miniChallenge,
      rebuildBlueprint: Array.isArray(data.rebuildBlueprint)
        ? data.rebuildBlueprint
        : body.courseData.rebuildBlueprint,
      providerMeta: meta,
    };

    return c.json(updated);
  } catch (err) {
    if (err instanceof NoProvidersConfiguredError) {
      return c.json({ error: err.message, code: "NO_PROVIDERS" }, 503);
    }
    if (err instanceof AllProvidersFailedError) {
      return c.json(
        {
          error: err.message,
          code: "ALL_PROVIDERS_FAILED",
          attempts: err.attempts,
        },
        502
      );
    }
    const message = err instanceof Error ? err.message : "Failed to re-level crash course.";
    return c.json({ error: message }, 502);
  }
});

app.post("/api/ask", async (c) => {
  let body: {
    question?: string;
    courseData?: CourseData;
    apiKeys?: ApiKeyOverrides;
    modelOverrides?: ModelOverrides;
  };
  try {
    body = (await c.req.json()) as {
      question?: string;
      courseData?: CourseData;
      apiKeys?: ApiKeyOverrides;
      modelOverrides?: ModelOverrides;
    };
  } catch {
    return c.json({ error: "Invalid JSON request body." }, 400);
  }

  const question = body.question?.trim();
  if (!question || !body.courseData?.repo) {
    return c.json({ error: "Both question and courseData are required." }, 400);
  }

  const { repo, overview, difficulty, contextSnapshot, readingTour } = body.courseData;
  const filesContext = (contextSnapshot?.coreFiles || [])
    .slice(0, 8)
    .map((f) => `=== ${f.path} ===\n${f.snippet.slice(0, 1200)}`)
    .join("\n\n");

  const systemPrompt = `You are TeachThisRepo answering a focused follow-up question about ${repo.owner}/${repo.repo}.
${difficultyGuidance(difficulty)}
Answer concisely (3-6 sentences or short bullet points) using ONLY the repository context below. Reference exact file paths when relevant.`;

  const userPrompt = `Repo: ${repo.owner}/${repo.repo} (branch: ${repo.branch})
Summary: ${overview.summary}
Entry point: ${overview.entryPoint}
Tour files: ${readingTour.map((s) => s.file).join(", ")}
Scripts: ${JSON.stringify(contextSnapshot?.scripts || {})}
Dependencies: ${(repo.detectedDependencies || []).slice(0, 25).map((d) => d.name).join(", ")}

Core file snippets:
${filesContext}

User question: ${question}`;

  try {
    const result = await generateCompletion(
      systemPrompt,
      userPrompt,
      body.apiKeys,
      body.modelOverrides
    );
    return c.json({ answer: result.text, providerMeta: result.meta });
  } catch (err) {
    if (err instanceof NoProvidersConfiguredError) {
      return c.json({ error: err.message, code: "NO_PROVIDERS" }, 503);
    }
    if (err instanceof AllProvidersFailedError) {
      return c.json({ error: err.message, code: "ALL_PROVIDERS_FAILED", attempts: err.attempts }, 502);
    }
    return c.json({ error: err instanceof Error ? err.message : "Failed to answer question." }, 502);
  }
});

app.post("/api/explain-line", async (c) => {
  let body: {
    file?: string;
    lineNumber?: number;
    lineContent?: string;
    contextSnippet?: string;
    repoName?: string;
    difficulty?: unknown;
    apiKeys?: ApiKeyOverrides;
    modelOverrides?: ModelOverrides;
  };
  try {
    body = (await c.req.json()) as typeof body;
  } catch {
    return c.json({ error: "Invalid JSON request body." }, 400);
  }

  if (!body.file || body.lineContent === undefined) {
    return c.json({ error: "file and lineContent are required." }, 400);
  }

  const difficulty = normalizeDifficulty(body.difficulty);
  const systemPrompt = `You are TeachThisRepo explaining a single line of code.
${difficultyGuidance(difficulty)}
Respond in 1 to 3 concise, plain-English sentences. Do NOT repeat the entire snippet or add markdown headings.`;

  const userPrompt = `Repository: ${body.repoName || "unknown"}
File: ${body.file}
Target line (#${body.lineNumber ?? "?"}): ${body.lineContent}

Surrounding snippet:
${(body.contextSnippet || "").slice(0, 2000)}

Explain what this specific line does and why it matters here.`;

  try {
    const result = await generateCompletion(
      systemPrompt,
      userPrompt,
      body.apiKeys,
      body.modelOverrides
    );
    return c.json({ explanation: result.text, providerMeta: result.meta });
  } catch (err) {
    if (err instanceof NoProvidersConfiguredError) {
      return c.json({ error: err.message, code: "NO_PROVIDERS" }, 503);
    }
    if (err instanceof AllProvidersFailedError) {
      return c.json({ error: err.message, code: "ALL_PROVIDERS_FAILED", attempts: err.attempts }, 502);
    }
    return c.json({ error: err instanceof Error ? err.message : "Failed to explain line." }, 502);
  }
});

const webDistDir = resolve(process.cwd(), "web", "dist");
if (existsSync(webDistDir)) {
  app.use("/*", serveStatic({ root: "./web/dist" }));
  app.get("*", (c) => {
    const indexPath = resolve(webDistDir, "index.html");
    if (existsSync(indexPath)) {
      return c.html(readFileSync(indexPath, "utf8"));
    }
    return c.text("Build not found. Run npm run build first.", 404);
  });
}

const port = Number(process.env.PORT || 3001);
console.log(
  `TeachThisRepo listening on http://localhost:${port}${existsSync(webDistDir) ? " (serving web/dist)" : " (API only)"}`
);
serve({ fetch: app.fetch, port, hostname: "0.0.0.0" });
