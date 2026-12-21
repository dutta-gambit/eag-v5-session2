import { runAgent } from "./agent/loop.js";
import { makeChromeAdapter } from "./agent/chrome-adapter.js";
import { byId, KEY_FOR } from "../models.js";

const MODEL_ID = "openrouter:anthropic/claude-haiku-4.5";

const els = {
  tabCount: document.getElementById("tabCount"),
  promptInput: document.getElementById("promptInput"),
  runBtn: document.getElementById("runBtn"),
  examples: document.getElementById("examples"),
  status: document.getElementById("status"),
  trace: document.getElementById("trace"),
  settingsBtn: document.getElementById("settingsBtn"),
  footerText: document.getElementById("footerText"),
};

let running = false;

async function init() {
  const tabs = await chrome.tabs.query({});
  els.tabCount.textContent = `${tabs.length} tabs open`;
  els.footerText.textContent = `Tab Debt Agent v3.0 · ${new Date().getFullYear()}`;

  const entry = byId[MODEL_ID];
  const keyName = KEY_FOR[entry.provider];
  const stored = await chrome.storage.local.get(keyName);
  if (!stored[keyName]) {
    setStatus("No API key yet — click here to add one.", "warn");
    els.status.classList.add("clickable");
    els.status.addEventListener("click", () => chrome.runtime.openOptionsPage());
  }
}

function setStatus(text, kind = "") {
  els.status.textContent = text;
  els.status.className = `status ${kind}`.trim();
}

// ---------- run ----------

els.runBtn.addEventListener("click", run);
els.promptInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") run();
});

els.examples.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.promptInput.value = chip.dataset.prompt;
  run();
});

async function run() {
  if (running) return;

  const prompt = els.promptInput.value.trim();
  if (!prompt) {
    setStatus("Type a request first.", "warn");
    return;
  }

  const entry = byId[MODEL_ID];
  const keyName = KEY_FOR[entry.provider];
  const stored = await chrome.storage.local.get(keyName);
  const apiKey = stored[keyName];

  if (!apiKey) {
    setStatus("No API key — opening settings…", "err");
    chrome.runtime.openOptionsPage();
    return;
  }

  running = true;
  els.runBtn.disabled = true;
  els.runBtn.textContent = "Running…";
  els.trace.innerHTML = "";
  setStatus("Agent running…");

  const ctx = makeChromeAdapter();

  try {
    const result = await runAgent({
      modelId: MODEL_ID,
      apiKey,
      userPrompt: prompt,
      ctx,
      onEvent: (evt) => renderEvent(evt),
    });

    if (result.ok) {
      setStatus(`Done in ${result.steps} LLM call(s), ${result.trace.length} tool call(s).`);
    } else {
      setStatus(result.error || "Agent failed.", "err");
    }
  } catch (err) {
    setStatus(err.message || String(err), "err");
    addEntry("error", "Error", `<div class="entry-error">${esc(err.message || String(err))}</div>`);
  } finally {
    running = false;
    els.runBtn.disabled = false;
    els.runBtn.textContent = "Run";
    // Refresh tab count after actions.
    const tabs = await chrome.tabs.query({});
    els.tabCount.textContent = `${tabs.length} tabs open`;
  }
}

// ---------- render ----------

function renderEvent(evt) {
  if (evt.type === "llm_message") {
    const calls = evt.toolCalls
      .map((c) => `<div class="entry-name">→ ${esc(c.name)}</div><div class="entry-code">${esc(c.arguments)}</div>`)
      .join("");
    const text = evt.text ? `<div class="entry-text">${esc(evt.text)}</div>` : "";
    addEntry("llm", "LLM", `${text}${calls}`, evt.step);
  } else if (evt.type === "tool_result") {
    if (evt.error) {
      addEntry("error", `Tool error: ${evt.name}`, `<div class="entry-error">${esc(evt.error)}</div>`, evt.step);
    } else {
      addEntry(
        "result",
        `Result: ${evt.name}`,
        `<div class="entry-code">${esc(JSON.stringify(evt.result, null, 2))}</div>`,
        evt.step
      );
    }
  } else if (evt.type === "final") {
    addEntry("final", "Final answer", `<div class="entry-text">${esc(evt.text)}</div>`, evt.step);
  } else if (evt.type === "error") {
    addEntry("error", "Error", `<div class="entry-error">${esc(evt.message)}</div>`);
  }
}

function addEntry(kind, title, innerHtml, step) {
  const el = document.createElement("div");
  el.className = "entry";
  const badgeClass = {
    llm: "badge-llm",
    result: "badge-result",
    final: "badge-final",
    error: "badge-error",
  }[kind] || "badge-tool";

  el.innerHTML = `
    <div class="entry-head">
      <span class="entry-badge ${badgeClass}">${esc(kind)}</span>
      <span class="entry-name">${esc(title)}</span>
      ${step ? `<span class="entry-step">step ${step}</span>` : ""}
    </div>
    ${innerHtml}
  `;
  els.trace.appendChild(el);
  el.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

els.settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());

init();
