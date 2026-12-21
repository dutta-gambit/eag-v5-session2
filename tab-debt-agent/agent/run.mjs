#!/usr/bin/env node
// CLI runner: runs the agent against fixtures and writes LLM logs to logs/.
// Uses the fake chrome adapter so runs are reproducible without a browser.
//
// Usage:
//   OPENROUTER_API_KEY=... node agent/run.mjs
//   (or put OPENROUTER_API_KEY in ../.env)

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { runAgent } from "./loop.js";
import { makeFakeChrome } from "./fake-chrome.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");
const repoRoot = join(root, "..");

await loadDotEnv(join(repoRoot, ".env"));

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error("No OPENROUTER_API_KEY found. Put it in ../.env or export it.");
  process.exit(1);
}

const MODEL_ID = "openrouter:anthropic/claude-haiku-4.5";
const MODEL = "anthropic/claude-haiku-4.5";

const fixtures = JSON.parse(await readFile(join(root, "fixtures/fixtures.json"), "utf8"));
const fixture = fixtures["messy-tabs"];

const EXAMPLES = [
  {
    slug: "01-duplicates",
    prompt: "Find any duplicate tabs and close the extras. Tell me what you closed.",
  },
  {
    slug: "02-reading-time",
    prompt: "Which of my tabs will take the longest to read? Give me the top 3 with estimated minutes.",
  },
  {
    slug: "03-group-by-topic",
    prompt: "Group my tabs by topic into named tab groups.",
  },
];

await mkdir(join(root, "logs"), { recursive: true });

for (const ex of EXAMPLES) {
  console.log(`\n=== ${ex.slug} ===`);
  console.log(`prompt: ${ex.prompt}`);

  const ctx = makeFakeChrome(fixture);
  const events = [];

  const result = await runAgent({
    modelId: MODEL_ID,
    apiKey,
    userPrompt: ex.prompt,
    ctx,
    onEvent: (evt) => {
      events.push(evt);
      if (evt.type === "tool_call") {
        console.log(`  [step ${evt.step}] tool_call ${evt.name}(${JSON.stringify(evt.args)})`);
      } else if (evt.type === "tool_result") {
        const summary = evt.error ? `ERROR: ${evt.error}` : JSON.stringify(evt.result).slice(0, 120);
        console.log(`  [step ${evt.step}] tool_result ${evt.name} -> ${summary}`);
      } else if (evt.type === "final") {
        console.log(`  [step ${evt.step}] FINAL: ${evt.text.slice(0, 200)}`);
      }
    },
  });

  const md = renderLog(ex, result, events, ctx._state());
  const path = join(root, "logs", `${ex.slug}.md`);
  await writeFile(path, md, "utf8");
  console.log(`  wrote ${path}`);
}

console.log("\nDone.");

// ---------- helpers ----------

async function loadDotEnv(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && value && !process.env[key]) process.env[key] = value;
  }
}

function renderLog(ex, result, events, state) {
  const lines = [];
  lines.push(`# Example: ${ex.slug}`);
  lines.push("");
  lines.push(`**Model:** \`${MODEL}\`  `);
  lines.push(`**Prompt:** ${ex.prompt}`);
  lines.push("");
  lines.push(`**Result:** ${result.ok ? "success" : "failed"} · ${result.steps} LLM call(s) · ${result.trace.length} tool call(s)`);
  lines.push("");
  lines.push("## Reasoning chain");
  lines.push("");

  let step = 0;
  for (const evt of events) {
    if (evt.type === "llm_message") {
      step = evt.step;
      lines.push(`### Step ${step} — LLM response`);
      if (evt.text) lines.push(`> ${evt.text}`);
      for (const c of evt.toolCalls) {
        lines.push(`- **tool_call** \`${c.name}\` — args: \`${c.arguments}\``);
      }
      lines.push("");
    } else if (evt.type === "tool_result") {
      lines.push(`### Step ${evt.step} — tool result: \`${evt.name}\``);
      if (evt.error) {
        lines.push(`**ERROR:** ${evt.error}`);
      } else {
        lines.push("```json");
        lines.push(JSON.stringify(evt.result, null, 2));
        lines.push("```");
      }
      lines.push("");
    } else if (evt.type === "final") {
      lines.push(`### Step ${evt.step} — Final answer`);
      lines.push("");
      lines.push(evt.text);
      lines.push("");
    }
  }

  lines.push("## Final browser state");
  lines.push("");
  lines.push(`- Tabs remaining: ${state.tabs.length}`);
  lines.push(`- Tab groups created: ${state.groups.length}`);
  if (state.groups.length) {
    for (const g of state.groups) {
      lines.push(`  - "${g.name}" (${g.color}) → tab ids ${g.tabIds.join(", ")}`);
    }
  }
  lines.push("");
  lines.push("## Tools used");
  lines.push("");
  const used = [...new Set(result.trace.map((t) => t.name))];
  lines.push(used.length ? used.map((u) => `- \`${u}\``).join("\n") : "- (none)");
  lines.push("");

  return lines.join("\n");
}
