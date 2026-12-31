import { useState, useEffect } from "react";
import { Check, Eye, EyeOff, Loader2, X } from "lucide-react";
import type { ApiKeySettings, ModelSettings } from "../types";

interface ApiKeysModalProps {
  open: boolean;
  initialKeys: ApiKeySettings;
  initialModels: ModelSettings;
  onSave: (keys: ApiKeySettings, models: ModelSettings) => void;
  onClose: () => void;
}

interface TestState {
  loading: boolean;
  ok?: boolean;
  status?: number | string;
  message?: string;
  latencyMs?: number;
  sampleModels?: string[];
}

const PROVIDERS: Array<{
  id: keyof ApiKeySettings;
  label: string;
  placeholder: string;
  defaultModel: string;
  hintUrl: string;
}> = [
  {
    id: "gemini",
    label: "Google Gemini",
    placeholder: "AIza...",
    defaultModel: "gemini-2.5-flash-lite",
    hintUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    label: "Groq",
    placeholder: "gsk_...",
    defaultModel: "openai/gpt-oss-120b",
    hintUrl: "https://console.groq.com/keys",
  },
  {
    id: "cerebras",
    label: "Cerebras",
    placeholder: "csk-...",
    defaultModel: "llama3.1-8b",
    hintUrl: "https://cloud.cerebras.ai",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    placeholder: "sk-or-...",
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    hintUrl: "https://openrouter.ai/keys",
  },
  {
    id: "mistral",
    label: "Mistral",
    placeholder: "...",
    defaultModel: "mistral-small-latest",
    hintUrl: "https://console.mistral.ai/api-keys",
  },
];

export function ApiKeysModal({
  open,
  initialKeys,
  initialModels,
  onSave,
  onClose,
}: ApiKeysModalProps) {
  const [draftKeys, setDraftKeys] = useState<ApiKeySettings>(initialKeys);
  const [draftModels, setDraftModels] = useState<ModelSettings>(initialModels);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [tests, setTests] = useState<Record<string, TestState>>({});

  useEffect(() => {
    if (open) {
      setDraftKeys(initialKeys);
      setDraftModels(initialModels);
      setTests({});
    }
  }, [open, initialKeys, initialModels]);

  if (!open) return null;

  const handleTest = async (id: keyof ApiKeySettings) => {
    const apiKey = draftKeys[id]?.trim();
    if (!apiKey) {
      setTests((prev) => ({
        ...prev,
        [id]: { loading: false, ok: false, message: "Paste an API key first." },
      }));
      return;
    }

    setTests((prev) => ({ ...prev, [id]: { loading: true } }));
    try {
      const res = await fetch("/api/test-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: id, apiKey }),
      });
      const data = await res.json();
      setTests((prev) => ({
        ...prev,
        [id]: {
          loading: false,
          ok: Boolean(data.ok),
          status: data.status,
          message: data.message,
          latencyMs: data.latencyMs,
          sampleModels: data.sampleModels,
        },
      }));
    } catch (err) {
      setTests((prev) => ({
        ...prev,
        [id]: {
          loading: false,
          ok: false,
          message: err instanceof Error ? err.message : "Network error testing key.",
        },
      }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKeys: ApiKeySettings = {};
    const cleanedModels: ModelSettings = {};
    for (const p of PROVIDERS) {
      const val = draftKeys[p.id]?.trim();
      if (val) cleanedKeys[p.id] = val;
      const model = draftModels[p.id]?.trim();
      if (model) cleanedModels[p.id] = model;
    }
    onSave(cleanedKeys, cleanedModels);
    onClose();
  };

  const handleClearAll = () => {
    setDraftKeys({});
    setDraftModels({});
    setTests({});
    onSave({}, {});
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Configure API Keys">
      <div className="modal-card">
        <div className="panel-header" style={{ marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>API Keys & Models</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              Stored locally in your browser (<span className="mono">localStorage</span>). No terminal or{" "}
              <span className="mono">.env</span> needed.
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close modal" style={{ padding: 6 }}>
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="keys-form">
          {PROVIDERS.map((p) => {
            const isShown = Boolean(visible[p.id]);
            const testState = tests[p.id];
            return (
              <div className="key-field" key={p.id}>
                <div className="key-field-head">
                  <label htmlFor={`key-${p.id}`}>{p.label}</label>
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
                    <a href={p.hintUrl} target="_blank" rel="noreferrer">
                      get key
                    </a>
                  </span>
                </div>

                <div className="key-input-row">
                  <input
                    id={`key-${p.id}`}
                    type={isShown ? "text" : "password"}
                    value={draftKeys[p.id] || ""}
                    onChange={(e) => setDraftKeys((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder={p.placeholder}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    onClick={() => setVisible((prev) => ({ ...prev, [p.id]: !prev[p.id] }))}
                    aria-label={isShown ? `Hide ${p.label} key` : `Show ${p.label} key`}
                    style={{ padding: "6px 9px" }}
                  >
                    {isShown ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTest(p.id)}
                    disabled={testState?.loading}
                    style={{ whiteSpace: "nowrap" }}
                  >
                    {testState?.loading ? <Loader2 size={12} className="spin" /> : "Test"}
                  </button>
                </div>

                <div className="key-model-row">
                  <span className="mono" style={{ fontSize: 11, color: "var(--text-dim)" }}>
                    model:
                  </span>
                  <input
                    type="text"
                    list={`models-${p.id}`}
                    value={draftModels[p.id] || ""}
                    onChange={(e) => setDraftModels((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder={p.defaultModel}
                    spellCheck={false}
                  />
                  {testState?.sampleModels && testState.sampleModels.length > 0 && (
                    <datalist id={`models-${p.id}`}>
                      {testState.sampleModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  )}
                </div>

                {testState && !testState.loading && (
                  <div
                    className="mono"
                    style={{
                      fontSize: 11,
                      color: testState.ok ? "var(--text)" : "var(--text-muted)",
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                    }}
                  >
                    {testState.ok && <Check size={12} />}
                    <span>
                      {testState.ok ? "OK" : `ERR ${testState.status || ""}`}
                      {testState.latencyMs ? ` (${testState.latencyMs}ms)` : ""}: {testState.message}
                    </span>
                  </div>
                )}
              </div>
            );
          })}

          <div className="modal-note">
            Add one or more keys. When a provider hits a rate limit (<span className="mono">429</span>/
            <span className="mono">503</span>), TeachThisRepo automatically tries the next configured key.
            Leave model blank to use the default free-tier model.
          </div>

          <div className="modal-footer">
            <button type="button" onClick={handleClearAll}>
              Clear All
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Save Keys
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
