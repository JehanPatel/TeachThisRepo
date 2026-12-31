import type { ProviderAttempt, ProviderMeta } from "./types.js";

export interface ProviderConfig {
  name: string;
  apiKey: string;
  endpoint: string;
  model: string;
  fallbackModels?: string[];
  extraHeaders?: Record<string, string>;
}

export interface LLMResult {
  text: string;
  meta: ProviderMeta;
}

export class AllProvidersFailedError extends Error {
  attempts: ProviderAttempt[];
  constructor(message: string, attempts: ProviderAttempt[]) {
    super(message);
    this.name = "AllProvidersFailedError";
    this.attempts = attempts;
  }
}

export interface ApiKeyOverrides {
  gemini?: string;
  groq?: string;
  cerebras?: string;
  openrouter?: string;
  mistral?: string;
}

export interface ModelOverrides {
  gemini?: string;
  groq?: string;
  cerebras?: string;
  openrouter?: string;
  mistral?: string;
}

export class NoProvidersConfiguredError extends Error {
  constructor() {
    super(
      "No LLM API keys are configured. Click \"API Keys\" in the top bar to add a free-tier key (Gemini, Groq, Cerebras, OpenRouter, or Mistral)."
    );
    this.name = "NoProvidersConfiguredError";
  }
}

export function getConfiguredProviders(
  overrides?: ApiKeyOverrides,
  modelOverrides?: ModelOverrides
): ProviderConfig[] {
  const providers: ProviderConfig[] = [];

  const geminiKey = overrides?.gemini?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    providers.push({
      name: "gemini",
      apiKey: geminiKey,
      endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      model: modelOverrides?.gemini?.trim() || process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash-lite",
      fallbackModels: ["gemini-2.5-flash", "gemini-3-flash", "gemini-3.1-flash-lite"],
    });
  }

  const groqKey = overrides?.groq?.trim() || process.env.GROQ_API_KEY?.trim();
  if (groqKey) {
    providers.push({
      name: "groq",
      apiKey: groqKey,
      endpoint: "https://api.groq.com/openai/v1/chat/completions",
      model: modelOverrides?.groq?.trim() || process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b",
      fallbackModels: ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    });
  }

  const cerebrasKey = overrides?.cerebras?.trim() || process.env.CEREBRAS_API_KEY?.trim();
  if (cerebrasKey) {
    providers.push({
      name: "cerebras",
      apiKey: cerebrasKey,
      endpoint: "https://api.cerebras.ai/v1/chat/completions",
      model: modelOverrides?.cerebras?.trim() || process.env.CEREBRAS_MODEL?.trim() || "llama3.1-8b",
      fallbackModels: ["llama-3.3-70b"],
    });
  }

  const openrouterKey = overrides?.openrouter?.trim() || process.env.OPENROUTER_API_KEY?.trim();
  if (openrouterKey) {
    providers.push({
      name: "openrouter",
      apiKey: openrouterKey,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model:
        modelOverrides?.openrouter?.trim() ||
        process.env.OPENROUTER_MODEL?.trim() ||
        "meta-llama/llama-3.3-70b-instruct:free",
      fallbackModels: ["openrouter/free"],
      extraHeaders: {
        "HTTP-Referer": "http://localhost:5173",
        "X-Title": "TeachThisRepo",
      },
    });
  }

  const mistralKey = overrides?.mistral?.trim() || process.env.MISTRAL_API_KEY?.trim();
  if (mistralKey) {
    providers.push({
      name: "mistral",
      apiKey: mistralKey,
      endpoint: "https://api.mistral.ai/v1/chat/completions",
      model: modelOverrides?.mistral?.trim() || process.env.MISTRAL_MODEL?.trim() || "mistral-small-latest",
      fallbackModels: ["open-mistral-nemo"],
    });
  }

  return providers;
}

const MODELS_ENDPOINTS: Record<keyof ApiKeyOverrides, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai/models",
  groq: "https://api.groq.com/openai/v1/models",
  cerebras: "https://api.cerebras.ai/v1/models",
  openrouter: "https://openrouter.ai/api/v1/models",
  mistral: "https://api.mistral.ai/v1/models",
};

export interface KeyTestResult {
  ok: boolean;
  provider: string;
  status: number | string;
  message: string;
  latencyMs: number;
  sampleModels?: string[];
}

export async function testProviderKey(
  provider: keyof ApiKeyOverrides,
  apiKey: string
): Promise<KeyTestResult> {
  const endpoint = MODELS_ENDPOINTS[provider];
  const trimmed = apiKey.trim();
  if (!endpoint || !trimmed) {
    return {
      ok: false,
      provider,
      status: 400,
      message: "Missing provider or API key.",
      latencyMs: 0,
    };
  }

  const start = Date.now();
  try {
    const res = await fetch(endpoint, {
      method: "GET",
      signal: AbortSignal.timeout(12_000),
      headers: {
        Authorization: `Bearer ${trimmed}`,
        ...(provider === "openrouter"
          ? { "HTTP-Referer": "http://localhost:5173", "X-Title": "TeachThisRepo" }
          : {}),
      },
    });
    const latencyMs = Date.now() - start;

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        ok: false,
        provider,
        status: res.status,
        message: text.slice(0, 180) || res.statusText,
        latencyMs,
      };
    }

    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ id?: string }>;
    };
    const sampleModels = Array.isArray(data.data)
      ? data.data
          .map((m) => (typeof m.id === "string" ? m.id.replace(/^models\//, "") : ""))
          .filter(Boolean)
          .slice(0, 15)
      : [];

    return {
      ok: true,
      provider,
      status: res.status,
      message: sampleModels.length
        ? `Key works (${sampleModels.length}+ models available)`
        : "Key verified successfully",
      latencyMs,
      sampleModels,
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      status: "network_error",
      message: err instanceof Error ? err.message : String(err),
      latencyMs: Date.now() - start,
    };
  }
}

type CascadeFn = (
  prompt: string,
  options?: { system?: string; temperature?: number }
) => Promise<{
  text?: string;
  content?: string;
  provider?: string;
  model?: string;
  attempts?: ProviderAttempt[];
}>;

let cascadeProbeDone = false;
let cachedCascadeModule: Record<string, unknown> | null = null;
let cachedCascadePackageName: string | null = null;

async function dynamicImportOptional(specifier: string): Promise<Record<string, unknown>> {
  // Use Function constructor so TypeScript does not fail when the optional package isn't installed.
  const loader = new Function("m", "return import(m);") as (m: string) => Promise<Record<string, unknown>>;
  return loader(specifier);
}

export async function detectCascadePackage(): Promise<{
  available: boolean;
  packageName: string | null;
}> {
  if (cascadeProbeDone) {
    return {
      available: cachedCascadeModule !== null,
      packageName: cachedCascadePackageName,
    };
  }
  cascadeProbeDone = true;

  const pkgName = process.env.FREE_TIER_CASCADE_PACKAGE?.trim();
  if (!pkgName) {
    return { available: false, packageName: null };
  }

  try {
    const mod = await dynamicImportOptional(pkgName);
    cachedCascadeModule = mod;
    cachedCascadePackageName = pkgName;
    return { available: true, packageName: pkgName };
  } catch {
    cachedCascadeModule = null;
    cachedCascadePackageName = null;
    return { available: false, packageName: null };
  }
}

export async function getLLMHealth(): Promise<{
  llmMode: "cascade" | "direct";
  configuredProviders: string[];
  cascadePackage: string | null;
}> {
  const cascade = await detectCascadePackage();
  const configuredProviders = getConfiguredProviders().map((p) => p.name);
  return {
    llmMode: cascade.available ? "cascade" : "direct",
    configuredProviders,
    cascadePackage: cascade.packageName,
  };
}

function extractCascadeFn(mod: Record<string, unknown>): CascadeFn | null {
  for (const key of ["cascade", "complete", "chatCompletion", "generate", "default"]) {
    const candidate = mod[key];
    if (typeof candidate === "function") {
      return candidate as CascadeFn;
    }
  }
  return null;
}

export async function generateCompletion(
  systemPrompt: string,
  userPrompt: string,
  apiKeys?: ApiKeyOverrides,
  modelOverrides?: ModelOverrides,
  onProgress?: (stage: string) => void
): Promise<LLMResult> {
  const cascade = await detectCascadePackage();

  if (cascade.available && cachedCascadeModule) {
    const fn = extractCascadeFn(cachedCascadeModule);
    if (fn) {
      const start = Date.now();
      onProgress?.("Calling free-tier-cascade…");
      try {
        const res = await fn(userPrompt, { system: systemPrompt, temperature: 0.2 });
        const text = typeof res === "string" ? res : res?.text || res?.content || "";
        if (text) {
          return {
            text,
            meta: {
              mode: "cascade",
              provider: res?.provider || "free-tier-cascade",
              model: res?.model || "auto",
              attempts: res?.attempts || [
                {
                  provider: res?.provider || "free-tier-cascade",
                  model: res?.model || "auto",
                  status: 200,
                  latencyMs: Date.now() - start,
                },
              ],
            },
          };
        }
      } catch {
        // Fall through to direct fetch adapter if cascade package errors
      }
    }
  }

  const providers = getConfiguredProviders(apiKeys, modelOverrides);
  if (providers.length === 0) {
    throw new NoProvidersConfiguredError();
  }

  const attempts: ProviderAttempt[] = [];

  for (const provider of providers) {
    const modelsToTry = Array.from(new Set([provider.model, ...(provider.fallbackModels || [])]));

    for (const model of modelsToTry) {
      const start = Date.now();
      onProgress?.(`Calling ${provider.name} / ${model}…`);
      try {
        const response = await fetch(provider.endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(90_000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${provider.apiKey}`,
            ...(provider.extraHeaders || {}),
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: userPrompt },
            ],
          }),
        });

        const latencyMs = Date.now() - start;

        if (!response.ok) {
          const errBody = await response.text().catch(() => "");
          attempts.push({
            provider: provider.name,
            model,
            status: response.status,
            error: errBody.slice(0, 240) || response.statusText,
            latencyMs,
          });
          // Try another model on the same provider for model/capacity/size errors
          if (
            response.status === 404 ||
            response.status === 400 ||
            response.status === 503 ||
            response.status === 429 ||
            response.status === 413
          ) {
            continue;
          }
          // For auth/billing errors (401/402/403), move on to the next provider immediately
          break;
        }

        const data = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (!text) {
          attempts.push({
            provider: provider.name,
            model,
            status: "empty_response",
            error: "Provider returned an empty message.",
            latencyMs,
          });
          break;
        }

        attempts.push({
          provider: provider.name,
          model,
          status: 200,
          latencyMs,
        });

        return {
          text,
          meta: {
            mode: "direct",
            provider: provider.name,
            model,
            attempts,
          },
        };
      } catch (err) {
        const isTimeout =
          err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        attempts.push({
          provider: provider.name,
          model,
          status: isTimeout ? "timeout" : "network_error",
          error: isTimeout
            ? `${provider.name}/${model} timed out after 90s`
            : err instanceof Error
              ? err.message
              : String(err),
          latencyMs: Date.now() - start,
        });
        if (isTimeout) continue;
        break;
      }
    }
  }

  throw new AllProvidersFailedError("All configured LLM providers failed.", attempts);
}

export function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) return fenced[1].trim();
  // Also try extracting the outermost JSON object if extra prose leaked
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export async function generateJsonCompletion<T>(
  systemPrompt: string,
  userPrompt: string,
  apiKeys?: ApiKeyOverrides,
  modelOverrides?: ModelOverrides,
  onProgress?: (stage: string) => void
): Promise<{ data: T; meta: ProviderMeta }> {
  const first = await generateCompletion(systemPrompt, userPrompt, apiKeys, modelOverrides, onProgress);
  try {
    const cleaned = stripMarkdownFences(first.text);
    const data = JSON.parse(cleaned) as T;
    return { data, meta: first.meta };
  } catch {
    onProgress?.("Retrying for strict JSON formatting…");
    // One retry asking strictly for valid JSON
    const retryPrompt = `${userPrompt}\n\nIMPORTANT: Your previous response could not be parsed as JSON. Return ONLY valid, raw JSON matching the exact schema—no markdown fences, no commentary.`;
    const second = await generateCompletion(systemPrompt, retryPrompt, apiKeys, modelOverrides, onProgress);
    const cleaned = stripMarkdownFences(second.text);
    const data = JSON.parse(cleaned) as T;
    return {
      data,
      meta: {
        ...second.meta,
        attempts: [...first.meta.attempts, ...second.meta.attempts],
      },
    };
  }
}
