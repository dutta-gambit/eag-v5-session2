// Gemini Flash adapter — streaming with native responseSchema enforcement.
import { readSSE } from "./sse.js";

const MODEL = "gemini-2.5-flash";
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:streamGenerateContent`;

// Gemini's responseSchema is an OpenAPI subset: uppercase types, and it
// rejects keywords it doesn't know. Strip to the safe subset.
export function toGeminiSchema(schema) {
  const out = {};
  if (schema.type) out.type = schema.type.toUpperCase();
  if (schema.enum) out.enum = schema.enum;
  if (schema.description) out.description = schema.description;
  if (schema.required) out.required = schema.required;
  if (schema.properties) {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = toGeminiSchema(v);
    }
  }
  if (schema.items) out.items = toGeminiSchema(schema.items);
  return out;
}

export const gemini = {
  id: "gemini",
  label: "Gemini 2.5 Flash",
  model: MODEL,

  async *stream({ apiKey, prompt, schema, signal }) {
    const url = `${ENDPOINT}?alt=sse&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
          responseSchema: toGeminiSchema(schema),
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini ${res.status}: ${await safeText(res)}`);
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

      if (json.usageMetadata) usage = json.usageMetadata;

      const parts = json.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        if (typeof part.text === "string") {
          text += part.text;
          yield { type: "delta", text: part.text };
        }
      }

      const finish = json.candidates?.[0]?.finishReason;
      if (finish && finish !== "STOP") {
        yield { type: "warning", text: `finishReason: ${finish}` };
      }
    }

    yield {
      type: "done",
      text,
      usage: usage
        ? {
            inputTokens: usage.promptTokenCount ?? 0,
            outputTokens: usage.candidatesTokenCount ?? 0,
          }
        : null,
    };
  },
};

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 400);
  } catch {
    return "<no body>";
  }
}
