// OpenRouter chat adapter with tool-calling support (non-streaming).
// Used by the agent loop. One key, many models.

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export async function chat({ apiKey, model, messages, tools, signal }) {
  if (!model) throw new Error("openrouter requires a model id");

  const body = {
    model,
    messages,
    temperature: 0.2,
  };
  if (tools && tools.length) {
    body.tools = tools;
    body.tool_choice = "auto";
  }

  const res = await fetch(ENDPOINT, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
      "X-Title": "Tab Debt Agent",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter ${res.status}: ${await safeText(res)}`);
  }

  const json = await res.json();
  if (json.error) {
    throw new Error(`OpenRouter error: ${json.error.message || "unknown"}`);
  }

  const choice = json.choices?.[0];
  return {
    message: choice?.message ?? { role: "assistant", content: "" },
    finishReason: choice?.finish_reason,
    usage: json.usage
      ? {
          inputTokens: json.usage.prompt_tokens ?? 0,
          outputTokens: json.usage.completion_tokens ?? 0,
        }
      : null,
  };
}

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 400);
  } catch {
    return "<no body>";
  }
}
