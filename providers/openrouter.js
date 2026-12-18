// OpenRouter adapter — one key, many models, OpenAI-compatible streaming.
import { readSSE } from "./sse.js";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

export const openrouter = {
  id: "openrouter",
  label: "OpenRouter",

  async *stream({ apiKey, prompt, model, signal }) {
    if (!model) throw new Error("openrouter requires a model id");

    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "X-Title": "Tab Debt AI",
      },
      body: JSON.stringify({
        model,
        stream: true,
        stream_options: { include_usage: true },
        temperature: 0.2,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenRouter ${res.status}: ${await safeText(res)}`);
    }

    let text = "";
    let usage = null;

    for await (const data of readSSE(res)) {
      let json;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }

      if (json.error) {
        throw new Error(`OpenRouter error: ${json.error.message || "unknown"}`);
      }

      if (json.usage) {
        usage = {
          inputTokens: json.usage.prompt_tokens ?? 0,
          outputTokens: json.usage.completion_tokens ?? 0,
        };
      }

      const delta = json.choices?.[0]?.delta?.content;
      if (typeof delta === "string" && delta.length) {
        text += delta;
        yield { type: "delta", text: delta };
      }

      const finish = json.choices?.[0]?.finish_reason;
      if (finish && finish !== "stop") {
        yield { type: "warning", text: `finish_reason: ${finish}` };
      }
    }

    yield { type: "done", text, usage };
  },
};

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 400);
  } catch {
    return "<no body>";
  }
}
