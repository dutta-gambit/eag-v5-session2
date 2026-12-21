// The agent loop: call the LLM repeatedly, executing tool calls and feeding
// results back, until the model produces a final answer.
//
// Every query carries the full history: user prompt, assistant messages with
// tool_calls, and tool results. That is the "all past interaction" requirement.

import { toolSchemas, executeTool } from "./tools.js";
import { chat } from "../providers/openrouter.js";
import { byId } from "../../models.js";

export const SYSTEM_PROMPT = `You are Tab Debt Agent, an assistant that manages the user's browser tabs.

You have tools. Use them — do not guess about the user's tabs.
- Call list_tabs before referring to any tab id.
- Use find_duplicate_tabs for duplicate detection; do not compare URLs yourself.
- Use get_page_text or estimate_reading_time when you need to know what a tab contains.
- Only call close_tabs when the user asked to close tabs, or for duplicates you found.
- Use group_tabs to organise tabs into named groups.

Work step by step. After each tool result, decide the next action.
When you have enough information, give a short, clear final answer.
Never invent tab ids. If a tool returns an error, read it and correct your call.`;

/**
 * Run the agent loop.
 * @param {object} opts
 * @param {string} opts.modelId
 * @param {string} opts.apiKey
 * @param {string} opts.userPrompt
 * @param {object} opts.ctx - chrome adapter (real or fake)
 * @param {(evt:object)=>void} [opts.onEvent]
 * @param {number} [opts.maxSteps]
 */
export async function runAgent({
  modelId,
  apiKey,
  userPrompt,
  ctx,
  onEvent = () => {},
  maxSteps = 8,
}) {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
  ];

  const trace = [];
  const tools = toolSchemas();

  const entry = byId[modelId];
  if (!entry) throw new Error(`unknown model "${modelId}"`);
  const model = entry.model;

  for (let step = 1; step <= maxSteps; step++) {
    onEvent({ type: "llm_start", step });

    const resp = await chat({ model, apiKey, messages, tools });
    const msg = resp.message;

    // Record the assistant turn (may contain text and/or tool calls).
    messages.push(msg);

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      onEvent({
        type: "llm_message",
        step,
        text: msg.content || "",
        toolCalls: msg.tool_calls.map((c) => ({
          id: c.id,
          name: c.function.name,
          arguments: c.function.arguments,
        })),
      });

      for (const call of msg.tool_calls) {
        const name = call.function.name;
        let args = {};
        try {
          args = JSON.parse(call.function.arguments || "{}");
        } catch {
          args = {};
        }

        onEvent({ type: "tool_call", step, id: call.id, name, args });

        let result;
        let error = null;
        try {
          result = await executeTool(name, args, ctx);
        } catch (e) {
          error = e.message;
          result = { error: e.message };
        }

        const content = JSON.stringify(result);
        messages.push({ role: "tool", tool_call_id: call.id, content });

        onEvent({ type: "tool_result", step, id: call.id, name, result, error });
        trace.push({ step, name, args, result, error });
      }
      continue;
    }

    // No tool calls → final answer.
    const text = msg.content || "";
    onEvent({ type: "final", step, text });
    return {
      ok: true,
      answer: text,
      messages,
      trace,
      steps: step,
      usage: resp.usage,
    };
  }

  onEvent({ type: "error", message: `Reached max steps (${maxSteps}) without a final answer.` });
  return {
    ok: false,
    error: `Reached max steps (${maxSteps}) without a final answer.`,
    messages,
    trace,
    steps: maxSteps,
  };
}
