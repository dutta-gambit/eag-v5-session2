#!/usr/bin/env node
// Baseline benchmark: runs every fixture through both models and writes results.md.
//
// Usage:
//   GEMINI_API_KEY=... ANTHROPIC_API_KEY=... node bench/run-bench.mjs
//
// Requires Node 18+ (global fetch). No dependencies.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { runTriage } from "../triage.js";
import { MODELS, costOf } from "../models.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

// Load .env if present (no dependency needed).
await loadDotEnv(join(root, ".env"));

const ENV_FOR = {
  openrouter: "OPENROUTER_API_KEY",
  gemini: "GEMINI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
};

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

const fixtures = JSON.parse(await readFile(join(__dirname, "fixtures.json"), "utf8"));
const schema = JSON.parse(await readFile(join(root, "schema.json"), "utf8"));

// Which models can we actually run? Only those whose key is present.
// Prefer OpenRouter entries when an OpenRouter key exists.
const hasOpenRouter = Boolean(process.env.OPENROUTER_API_KEY);
const selected = MODELS.filter((m) => {
  if (hasOpenRouter) return m.provider === "openrouter";
  return Boolean(process.env[ENV_FOR[m.provider]]);
});

if (selected.length === 0) {
  console.error(
    "No API keys found. Put OPENROUTER_API_KEY (or GEMINI_API_KEY / ANTHROPIC_API_KEY) in .env"
  );
  process.exit(1);
}

console.log(
  `Running ${fixtures.length} fixtures × ${selected.length} model(s): ` +
    selected.map((m) => m.label).join(", ") +
    "\n"
);

const rows = [];

for (const entry of selected) {
  const apiKey = process.env[ENV_FOR[entry.provider]];

  for (const fixture of fixtures) {
    process.stdout.write(`  ${entry.label.padEnd(18)} ${fixture.name.padEnd(22)} `);

    let result;
    try {
      result = await runTriage({
        modelId: entry.id,
        apiKey,
        tabs: fixture.tabs,
        schema,
      });
    } catch (err) {
      console.log(`ERROR ${err.message.slice(0, 60)}`);
      rows.push({
        model: entry.label,
        fixture: fixture.name,
        success: false,
        validJson: false,
        attempts: 0,
        latencyMs: 0,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        note: err.message.slice(0, 80),
      });
      continue;
    }

    const cost = costOf(entry.id, result.usage);
    rows.push({
      model: entry.label,
      fixture: fixture.name,
      success: result.ok,
      validJson: result.ok,
      attempts: result.attempts,
      latencyMs: result.latencyMs,
      inputTokens: result.usage?.inputTokens ?? 0,
      outputTokens: result.usage?.outputTokens ?? 0,
      costUsd: cost,
      note: result.ok
        ? result.attempts === 2
          ? "recovered on retry"
          : ""
        : (result.errors?.[0]?.message || "").slice(0, 60),
    });

    console.log(
      `${result.ok ? "ok  " : "FAIL"} ${String(result.latencyMs).padStart(5)}ms ` +
        `attempts=${result.attempts} $${cost.toFixed(6)}`
    );
  }
}

// ---- aggregate ----
const summary = selected.map((entry) => {
  const rs = rows.filter((r) => r.model === entry.label);
  const ok = rs.filter((r) => r.success).length;
  const latencies = rs.filter((r) => r.success).map((r) => r.latencyMs).sort((a, b) => a - b);
  const p50 = latencies.length ? latencies[Math.floor(latencies.length / 2)] : 0;
  const totalCost = rs.reduce((s, r) => s + r.costUsd, 0);
  return {
    model: entry.label,
    transport: entry.transport,
    runs: rs.length,
    success: ok,
    successRate: rs.length ? (ok / rs.length) * 100 : 0,
    validJsonRate: rs.length ? (rs.filter((r) => r.validJson).length / rs.length) * 100 : 0,
    p50,
    totalCost,
    avgCost: rs.length ? totalCost / rs.length : 0,
  };
});

// ---- write results.md ----
const md = buildMarkdown(rows, summary);
await writeFile(join(root, "results.md"), md, "utf8");

console.log("\nWrote results.md\n");
console.log(md);

// ---- helpers ----

function buildMarkdown(rows, summary) {
  const date = new Date().toISOString().slice(0, 10);

  const summaryTable = [
    "| Model | Transport | Runs | Success | Valid JSON | p50 latency | Avg cost/run |",
    "|---|---|---|---|---|---|---|",
    ...summary.map(
      (s) =>
        `| ${s.model} | ${s.transport} | ${s.runs} | ${s.success}/${s.runs} (${s.successRate.toFixed(0)}%) | ` +
        `${s.validJsonRate.toFixed(0)}% | ${s.p50}ms | $${s.avgCost.toFixed(6)} |`
    ),
  ].join("\n");

  const detailTable = [
    "| Model | Fixture | Success | Attempts | Latency | In tok | Out tok | Cost | Note |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.model} | ${r.fixture} | ${r.success ? "✅" : "❌"} | ${r.attempts} | ` +
        `${r.latencyMs}ms | ${r.inputTokens} | ${r.outputTokens} | $${r.costUsd.toFixed(6)} | ${r.note || ""} |`
    ),
  ].join("\n");

  return `# Baseline results

Generated ${date} by \`bench/run-bench.mjs\`.

## Summary

${summaryTable}

## Per-fixture detail

${detailTable}

## Notes

- **Success** = the model returned a plan that passed both structural schema validation and the semantic check that every \`tabId\` exists in the input.
- **Attempts** = 1 means it was valid first try; 2 means it failed validation and recovered on the single retry.
- **Latency** is wall-clock time for the full streamed response, measured in-process.
- **Cost** uses the rates in \`pricing.json\` — verify those against current provider pricing before submitting.
`;
}
