// Triage orchestrator: prompt -> stream -> validate -> (retry once) -> plan.
import { validate, validateAgainstTabs, formatErrors } from "./schema.js";
import { gemini } from "./providers/gemini.js";
import { anthropic } from "./providers/anthropic.js";
import { openrouter } from "./providers/openrouter.js";
import { byId } from "./models.js";

export const PROVIDERS = { gemini, anthropic, openrouter };

// Render the schema into a compact, unambiguous shape spec for the prompt.
// Deriving this from schema.json means the prompt can never drift from the
// validator — the usual cause of "the model returns the wrong shape".
export function describeSchema(schema, indent = 0) {
  const pad = "  ".repeat(indent);
  const lines = [];

  if (schema.type === "object") {
    const required = new Set(schema.required || []);
    for (const [key, child] of Object.entries(schema.properties || {})) {
      const mark = required.has(key) ? "" : " (optional)";
      const desc = child.description ? ` — ${child.description}` : "";
      if (child.type === "object") {
        lines.push(`${pad}${key}${mark}:${desc}`);
        lines.push(describeSchema(child, indent + 1));
      } else if (child.type === "array") {
        const bounds = [];
        if (child.minItems != null) bounds.push(`min ${child.minItems}`);
        if (child.maxItems != null) bounds.push(`max ${child.maxItems}`);
        const boundStr = bounds.length ? ` [${bounds.join(", ")}]` : "";
        lines.push(`${pad}${key}${mark}: array${boundStr}${desc}`);
        if (child.items?.type === "object") {
          lines.push(`${pad}  each item is an object:`);
          lines.push(describeSchema(child.items, indent + 2));
        } else if (child.items) {
          lines.push(`${pad}  each item: ${scalarSpec(child.items)}`);
        }
      } else {
        lines.push(`${pad}${key}${mark}: ${scalarSpec(child)}${desc}`);
      }
    }
  }

  return lines.join("\n");
}

function scalarSpec(s) {
  const bits = [s.type];
  if (s.enum) bits.push(`one of ${JSON.stringify(s.enum)}`);
  if (s.minLength != null) bits.push(`minLength ${s.minLength}`);
  if (s.maxLength != null) bits.push(`maxLength ${s.maxLength}`);
  if (s.minimum != null) bits.push(`min ${s.minimum}`);
  if (s.maximum != null) bits.push(`max ${s.maximum}`);
  return bits.join(", ");
}

export function buildPrompt(tabs, schema) {
  const list = tabs
    .map((t) => `${t.id}\t${t.title || "(untitled)"}\t${t.url}`)
    .join("\n");

  const shape = schema ? describeSchema(schema) : "";

  return `You are a tab-triage assistant. The user has ${tabs.length} browser tabs open.

Tabs are given as: id<TAB>title<TAB>url

${list}

Return a single JSON object with EXACTLY this shape:

${shape}

Field guidance:
- summary: one or two sentences on the overall state of these tabs.
- groups: thematic groups. "name" is a short label, "tabIds" are the ids in that group,
  "reason" explains why they belong together.
- close: tabs safe to close. Be conservative — never suggest closing tabs that look like
  active work (editors, docs being read, forms, dashboards). Duplicates of the same URL
  are always safe to close.
- focusPlan: ordered steps. Each step is an OBJECT with an integer "step" and a string
  "action". Do not return plain strings here.

Rules:
- Every tabId must be an integer id that appears in the list above. Never invent ids.
- Every tab should appear in at most one group.
- Return only JSON. No markdown fences, no commentary.`;
}

/**
 * Run triage with streaming.
 * @param {object} opts
 * @param {string} opts.modelId - a key from models.js, e.g. "openrouter:google/gemini-3.5-flash"
 * @param {string} opts.apiKey
 * @param {Array} opts.tabs
 * @param {object} opts.schema
 * @param {(evt:object)=>void} [opts.onEvent] - receives delta/warning/retry events
 * @param {AbortSignal} [opts.signal]
 */
export async function runTriage({ modelId, apiKey, tabs, schema, onEvent = () => {}, signal }) {
  const entry = byId[modelId];
  if (!entry) throw new Error(`unknown model "${modelId}"`);

  const provider = PROVIDERS[entry.provider];
  if (!provider) throw new Error(`no adapter for provider "${entry.provider}"`);

  const basePrompt = buildPrompt(tabs, schema);
  const startedAt = performance.now();

  const attempt = async (prompt, attemptNumber) => {
    let text = "";
    let usage = null;

    for await (const evt of provider.stream({
      apiKey,
      prompt,
      schema,
      model: entry.model,
      signal,
    })) {
      if (evt.type === "delta") {
        text += evt.text;
        onEvent({ type: "delta", text: evt.text, attempt: attemptNumber });
      } else if (evt.type === "warning") {
        onEvent({ type: "warning", text: evt.text, attempt: attemptNumber });
      } else if (evt.type === "done") {
        text = evt.text || text;
        usage = evt.usage;
      }
    }

    return { text, usage };
  };

  // ---- attempt 1 ----
  const first = await attempt(basePrompt, 1);
  const firstCheck = checkPlan(first.text, tabs, schema);

  if (firstCheck.ok) {
    return finish(firstCheck.plan, first.usage, startedAt, 1, null);
  }

  // ---- retry once, including the validator's error message ----
  onEvent({
    type: "retry",
    attempt: 1,
    errors: firstCheck.errors,
    message: formatErrors(firstCheck.errors),
  });

  const retryPrompt = `${basePrompt}

Your previous reply failed validation with these errors:
${formatErrors(firstCheck.errors)}

Previous reply:
${first.text.slice(0, 2000)}

Return corrected JSON only.`;

  const second = await attempt(retryPrompt, 2);
  const secondCheck = checkPlan(second.text, tabs, schema);

  if (secondCheck.ok) {
    return finish(secondCheck.plan, second.usage, startedAt, 2, firstCheck.errors);
  }

  return {
    ok: false,
    attempts: 2,
    errors: secondCheck.errors,
    raw: second.text,
    usage: second.usage,
    latencyMs: Math.round(performance.now() - startedAt),
  };
}

function checkPlan(text, tabs, schema) {
  const parsed = extractJson(text);
  if (!parsed.ok) {
    return { ok: false, errors: [{ path: "$", message: parsed.error }] };
  }

  const structural = validate(parsed.value, schema);
  if (!structural.valid) return { ok: false, errors: structural.errors };

  const semantic = validateAgainstTabs(parsed.value, tabs);
  if (!semantic.valid) return { ok: false, errors: semantic.errors };

  return { ok: true, plan: parsed.value };
}

// Models sometimes wrap JSON in fences despite instructions.
export function extractJson(text) {
  const trimmed = text.trim();

  const direct = tryParse(trimmed);
  if (direct.ok) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) {
    const inner = tryParse(fenced[1].trim());
    if (inner.ok) return inner;
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const sliced = tryParse(trimmed.slice(start, end + 1));
    if (sliced.ok) return sliced;
  }

  return { ok: false, error: "response is not valid JSON" };
}

function tryParse(s) {
  try {
    return { ok: true, value: JSON.parse(s) };
  } catch (e) {
    return { ok: false, error: `JSON parse error: ${e.message}` };
  }
}

function finish(plan, usage, startedAt, attempts, firstErrors) {
  return {
    ok: true,
    plan,
    usage,
    attempts,
    recoveredFrom: firstErrors,
    latencyMs: Math.round(performance.now() - startedAt),
  };
}
