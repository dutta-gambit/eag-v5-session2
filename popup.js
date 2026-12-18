import { runTriage } from "./triage.js";
import { MODELS, byId, KEY_FOR, costOf } from "./models.js";

const els = {
  tabCount: document.getElementById("tabCount"),
  modelSelect: document.getElementById("modelSelect"),
  triageBtn: document.getElementById("triageBtn"),
  status: document.getElementById("status"),
  streamWrap: document.getElementById("streamWrap"),
  stream: document.getElementById("stream"),
  streamMeta: document.getElementById("streamMeta"),
  result: document.getElementById("result"),
  errorBox: document.getElementById("errorBox"),
  settingsBtn: document.getElementById("settingsBtn"),
  footerText: document.getElementById("footerText"),
};

let tabs = [];
let schema = null;
let controller = null;

// ---------- init ----------

async function init() {
  tabs = await chrome.tabs.query({});
  els.tabCount.textContent = `${tabs.length} tabs open`;
  els.footerText.textContent = `Tab Debt AI v2.0 · ${new Date().getFullYear()}`;

  schema = await fetch(chrome.runtime.getURL("schema.json")).then((r) => r.json());

  // Populate the model dropdown from the shared model list.
  els.modelSelect.innerHTML = "";
  for (const m of MODELS) {
    const opt = document.createElement("option");
    opt.value = m.id;
    opt.textContent = `${m.label} · ${m.transport}`;
    els.modelSelect.appendChild(opt);
  }

  const { modelId } = await chrome.storage.local.get("modelId");
  if (modelId && byId[modelId]) els.modelSelect.value = modelId;

  const keys = await chrome.storage.local.get(Object.values(KEY_FOR));
  if (!Object.values(keys).some(Boolean)) {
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

els.triageBtn.addEventListener("click", async () => {
  if (controller) {
    controller.abort();
    return;
  }

  const modelId = els.modelSelect.value;
  const entry = byId[modelId];
  if (!entry) {
    setStatus("Pick a model first.", "err");
    return;
  }

  const keyName = KEY_FOR[entry.provider];
  const stored = await chrome.storage.local.get(keyName);
  const apiKey = stored[keyName];

  if (!apiKey) {
    setStatus(`No API key for ${entry.transport} — opening settings…`, "err");
    chrome.runtime.openOptionsPage();
    return;
  }

  if (tabs.length === 0) {
    setStatus("No tabs to triage.", "warn");
    return;
  }

  await chrome.storage.local.set({ modelId });

  els.result.hidden = true;
  els.errorBox.hidden = true;
  els.streamWrap.hidden = false;
  els.stream.textContent = "";
  els.streamMeta.textContent = "0 chars";
  els.triageBtn.textContent = "Stop";
  els.triageBtn.classList.remove("btn-primary");
  setStatus("Streaming…");

  controller = new AbortController();
  let chars = 0;
  const t0 = performance.now();

  try {
    const result = await runTriage({
      modelId,
      apiKey,
      tabs,
      schema,
      signal: controller.signal,
      onEvent: (evt) => {
        if (evt.type === "delta") {
          chars += evt.text.length;
          els.stream.textContent += evt.text;
          els.stream.scrollTop = els.stream.scrollHeight;
          const secs = ((performance.now() - t0) / 1000).toFixed(1);
          els.streamMeta.textContent = `${chars} chars · ${secs}s`;
        } else if (evt.type === "retry") {
          setStatus(`Validation failed — retrying once with the error message.`, "warn");
          els.stream.textContent += `\n\n--- retry ---\n`;
        } else if (evt.type === "warning") {
          setStatus(evt.text, "warn");
        }
      },
    });

    if (result.ok) {
      renderPlan(result);
      const note = result.attempts === 2 ? " (recovered on retry)" : "";
      setStatus(`Valid plan in ${result.latencyMs}ms${note}.`);
    } else {
      showError("Plan failed validation after 2 attempts.", result.errors);
      setStatus("Invalid output after retry.", "err");
    }
  } catch (err) {
    if (err.name === "AbortError") {
      setStatus("Stopped.");
    } else {
      showError(err.message || String(err), []);
      setStatus("Request failed.", "err");
    }
  } finally {
    controller = null;
    els.triageBtn.textContent = "Triage my tabs";
    els.triageBtn.classList.add("btn-primary");
  }
});

// ---------- render ----------

function renderPlan(result) {
  const { plan, usage, latencyMs, attempts } = result;
  const byId = new Map(tabs.map((t) => [t.id, t]));

  const cost = estimateCost(plan, usage);

  els.result.innerHTML = "";
  els.result.hidden = false;

  // Summary
  els.result.appendChild(
    card("Summary", `<p class="summary-text">${esc(plan.summary)}</p>`)
  );

  // Groups
  const groupsHtml = plan.groups
    .map(
      (g) => `
      <div class="group-item">
        <div class="group-name">${esc(g.name)}</div>
        <div class="group-reason">${esc(g.reason)}</div>
        <div class="group-ids">${g.tabIds
          .map((id) => esc(byId.get(id)?.title?.slice(0, 40) || `#${id}`))
          .join(" · ")}</div>
      </div>`
    )
    .join("");
  els.result.appendChild(card(`Groups (${plan.groups.length})`, groupsHtml));

  // Close suggestions
  if (plan.close.length) {
    const closeHtml = plan.close
      .map(
        (c) => `
      <div class="close-item">
        <span class="close-id">#${c.tabId}</span>
        <span class="close-reason">${esc(c.reason)}</span>
      </div>`
      )
      .join("");
    els.result.appendChild(card(`Safe to close (${plan.close.length})`, closeHtml));
  }

  // Focus plan
  const focusHtml = plan.focusPlan
    .map(
      (s) => `
      <div class="step">
        <span class="step-num">${s.step}</span>
        <span class="step-text">${esc(s.action)}</span>
      </div>`
    )
    .join("");
  els.result.appendChild(card("Focus plan", focusHtml));

  // Meta
  const meta = document.createElement("div");
  meta.className = "meta-row";
  meta.innerHTML = `
    <span>Latency <b>${latencyMs}ms</b></span>
    <span>Attempts <b>${attempts}</b></span>
    <span>In <b>${usage?.inputTokens ?? "?"}</b></span>
    <span>Out <b>${usage?.outputTokens ?? "?"}</b></span>
    <span>Cost <b>${cost}</b></span>
  `;
  els.result.appendChild(meta);
}

function card(title, innerHtml) {
  const el = document.createElement("div");
  el.className = "card";
  el.innerHTML = `<div class="card-title">${esc(title)}</div>${innerHtml}`;
  return el;
}

function showError(message, errors) {
  els.errorBox.hidden = false;
  const list = errors?.length
    ? `<pre>${esc(errors.map((e) => `${e.path}: ${e.message}`).join("\n"))}</pre>`
    : "";
  els.errorBox.innerHTML = `<div>${esc(message)}</div>${list}`;
}

function estimateCost(plan, usage) {
  if (!usage) return "n/a";
  const usd = costOf(els.modelSelect.value, usage);
  return `$${usd.toFixed(6)}`;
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
