export type Difficulty = "beginner" | "builder" | "architect";

export interface RepoRef {
  owner: string;
  repo: string;
  branch?: string;
  url: string;
}

export interface RepoFile {
  path: string;
  content: string;
  size: number;
}

export interface DetectedDependency {
  name: string;
  version: string;
  source: string;
  scope: "runtime" | "dev";
}

export interface DistilledRepo {
  owner: string;
  repo: string;
  branch: string;
  url: string;
  totalFilesScanned: number;
  keptFileCount: number;
  droppedNoiseCount: number;
  fileTree: string[];
  manifests: string[];
  entryPoints: string[];
  languages: Record<string, number>;
  dependencies: DetectedDependency[];
  scripts: Record<string, string>;
  coreFiles: RepoFile[];
}

export interface CourseOverview {
  title: string;
  summary: string;
  mentalModel: string;
  entryPoint: string;
}

export interface ReadingTourStop {
  file: string;
  startLine: number;
  endLine: number;
  title: string;
  explanation: string;
  whyItMatters: string;
  codeSnippet: string;
}

export interface StackXRayItem {
  name: string;
  role: string;
  category: "core" | "glue" | "tooling";
  whyUsed: string;
  whatWasSkipped: string;
  docsUrl?: string;
}

export interface LanguageInsight {
  language: string;
  whyUsed: string;
  docsUrl: string;
}

export interface ModuleInsight {
  name: string;
  kind: "package" | "local";
  purpose: string;
  docsUrl?: string;
}

export interface ExecutionStep {
  file: string;
  symbol: string;
  input: string;
  transform: string;
  output: string;
}

export interface ExecutionTrace {
  action: string;
  steps: ExecutionStep[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  fileRef: string;
}

export interface MiniChallenge {
  type: "break-and-fix" | "add-a-feature";
  title: string;
  prompt: string;
  hint: string;
  targetFiles: string[];
}

export interface RebuildBlueprintItem {
  file: string;
  purpose: string;
  checklist: string[];
}

export interface ProviderAttempt {
  provider: string;
  model: string;
  status: number | string;
  error?: string;
  latencyMs: number;
}

export interface ProviderMeta {
  mode: "cascade" | "direct";
  provider: string;
  model: string;
  attempts: ProviderAttempt[];
}

export interface CourseData {
  repo: {
    owner: string;
    repo: string;
    branch: string;
    url: string;
    keptFileCount: number;
    totalFilesScanned: number;
    estimatedTokens?: number;
    coreFilesCount?: number;
    languages: Record<string, number>;
    detectedDependencies: DetectedDependency[];
    entryPoints: string[];
  };
  difficulty: Difficulty;
  generatedAt: string;
  overview: CourseOverview;
  languages: LanguageInsight[];
  modules: ModuleInsight[];
  readingTour: ReadingTourStop[];
  stackXRay: StackXRayItem[];
  executionTrace: ExecutionTrace[];
  quiz: QuizQuestion[];
  miniChallenge: MiniChallenge;
  rebuildBlueprint: RebuildBlueprintItem[];
  providerMeta: ProviderMeta;
  contextSnapshot: {
    fileTree: string[];
    manifests: string[];
    scripts: Record<string, string>;
    coreFiles: Array<{ path: string; snippet: string }>;
  };
}

export interface HealthResponse {
  status: "ok";
  llmMode: "cascade" | "direct";
  configuredProviders: string[];
  cascadePackage: string | null;
}
