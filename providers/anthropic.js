// Claude Haiku adapter — streaming via the Messages API.
// Browser calls need the dangerous-direct-browser-access header.
import { readSSE } from "./sse.js";

const MODEL = "claude-haiku-4-5";
const ENDPOINT = "https://api.anthropic.com/v1/messages";

export const anthropic = {
  id: "anthropic",
  label: "Claude Haiku 4.5",
  model: MODEL,

  async *stream({ apiKey, prompt, signal }) {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2048,
        temperature: 0.2,
        stream: true,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!res.ok) {
      throw new Error(`Claude ${res.status}: ${await safeText(res)}`);
    }

    let text = "";
    let usage = { inputTokens: 0, outputTokens: 0 };

    for await (const data of readSSE(res)) {
      let json;
      try {
        json = JSON.parse(data);
      } catch {
        continue;
      }

      switch (json.type) {
        case "message_start":
          usage.inputTokens = json.message?.usage?.input_tokens ?? 0;
          break;

        case "content_block_delta": {
          const delta = json.delta;
          if (delta?.type === "text_delta" && typeof delta.text === "string") {
            text += delta.text;
            yield { type: "delta", text: delta.text };
          }
          break;
        }

        case "message_delta":
          if (json.usage?.output_tokens != null) {
            usage.outputTokens = json.usage.output_tokens;
          }
          break;

        case "error":
          throw new Error(`Claude stream error: ${json.error?.message || "unknown"}`);

        default:
          break;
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
