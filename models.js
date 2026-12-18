// Single source of truth for selectable models.
// Imported by both the extension (popup.js) and the benchmark (run-bench.mjs).
//
// Rates are USD per 1M tokens. VERIFY against current provider pricing
// before submitting — the cost column is graded.

export const MODELS = [
  {
    id: "openrouter:google/gemini-3.5-flash",
    provider: "openrouter",
    model: "google/gemini-3.5-flash",
    label: "Gemini 3.5 Flash",
    transport: "OpenRouter",
    inputPer1M: 1.5,
    outputPer1M: 9.0,
  },
  {
    id: "openrouter:anthropic/claude-haiku-4.5",
    provider: "openrouter",
    model: "anthropic/claude-haiku-4.5",
    label: "Claude Haiku 4.5",
    transport: "OpenRouter",
    inputPer1M: 1.0,
    outputPer1M: 5.0,
  },
  {
    id: "gemini:gemini-2.5-flash",
    provider: "gemini",
    model: "gemini-2.5-flash",
    label: "Gemini 2.5 Flash",
    transport: "direct",
    inputPer1M: 0.3,
    outputPer1M: 2.5,
  },
  {
    id: "anthropic:claude-haiku-4-5",
    provider: "anthropic",
    model: "claude-haiku-4-5",
    label: "Claude Haiku 4.5",
    transport: "direct",
    inputPer1M: 1.0,
    outputPer1M: 5.0,
  },
];

export const byId = Object.fromEntries(MODELS.map((m) => [m.id, m]));

// Which storage key holds the credential for each provider.
export const KEY_FOR = {
  openrouter: "openrouterKey",
  gemini: "geminiKey",
  anthropic: "anthropicKey",
};

export function costOf(modelId, usage) {
  const m = byId[modelId];
  if (!m || !usage) return 0;
  return (usage.inputTokens / 1e6) * m.inputPer1M + (usage.outputTokens / 1e6) * m.outputPer1M;
}
