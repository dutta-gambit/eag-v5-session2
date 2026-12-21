# Tab Debt Agent

An **agentic** Chrome extension (Manifest V3). An LLM loops over custom tools to inspect, group, and clean up your browser tabs — and the UI shows the full reasoning chain: every tool call and every tool result.

Session 3 assignment for EAG V4. Builds on Session 1 (`tab-debt-tracker`) and Session 2 (`tab-debt-ai`).

---

## How it works

```
user prompt
   ↓
LLM call 1 ──► tool_call list_tabs ──► tool result
   ↓ (full history carried)
LLM call 2 ──► tool_call find_duplicate_tabs ──► tool result
   ↓ (full history carried)
LLM call 3 ──► tool_call close_tabs ──► tool result
   ↓
LLM call 4 ──► final answer
```

Each LLM call carries **all** past interaction: the user prompt, every assistant message with its `tool_calls`, and every tool result. The loop stops when the model returns a message with no tool calls.

---

## Tools

Six custom tools, each with a clear name, a described JSON Schema, and a helpful error message.

| Tool | Parameters | What it does | Why the LLM can't do it alone |
|---|---|---|---|
| `list_tabs` | `{domain?}` | Lists open tabs: id, title, url, domain, pinned, audible | No access to browser state |
| `find_duplicate_tabs` | `{}` | Deterministic duplicate detection (normalizes URL, strips `#hash` and trailing `/`) | Would hallucinate which URLs match |
| `get_page_text` | `{tabId, maxChars?}` | Extracts readable page text via `chrome.scripting` | Can't see page content |
| `estimate_reading_time` | `{tabId}` | Word count ÷ 200 wpm → minutes | Calculation over real content |
| `close_tabs` | `{tabIds: number[]}` | Closes tabs, returns count | Action on the browser |
| `group_tabs` | `{tabIds, name, color?}` | Creates a named tab group | Action on the browser |

### Error messages

Tools fail loudly with actionable messages, e.g.:

- `Tab 42 not found. Call list_tabs to get valid ids.`
- `Unknown tab id(s): 99. Call list_tabs to get valid ids.`
- `Cannot read chrome:// pages (tab 3).`
- `tabIds must be a non-empty array of integers.`

The agent reads the error and corrects its next call.

---

## Examples and which tools each used

Full transcripts are in [`logs/`](logs/).

| Example | Prompt | Tools used | LLM calls |
|---|---|---|---|
| [01-duplicates](logs/01-duplicates.md) | "Find any duplicate tabs and close the extras." | `find_duplicate_tabs` → `close_tabs` | 3 |
| [02-reading-time](logs/02-reading-time.md) | "Which of my tabs will take the longest to read?" | `list_tabs` → `estimate_reading_time` (×10) | 3 |
| [03-group-by-topic](logs/03-group-by-topic.md) | "Group my tabs by topic into named tab groups." | `list_tabs` → `group_tabs` (×5) | 3 |

Each example exercises a different subset of tools.

---

## Install

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this folder (`tab-debt-agent`)
4. Click the extension → **⚙** → paste your OpenRouter key → **Save**

---

## Run the CLI (regenerate logs)

The CLI uses a **fake chrome adapter** so runs are reproducible without a browser. The same `agent/tools.js` runs in both the CLI and the extension — only the adapter differs.

```bash
# from tab-debt-agent/
node agent/run.mjs
```

Reads `OPENROUTER_API_KEY` from `../.env` (or the environment). Writes `logs/*.md`.

---

## Architecture

```mermaid
flowchart LR
    P[popup.js<br/>prompt + trace UI] --> L[agent/loop.js<br/>multi-call loop]
    L --> T[agent/tools.js<br/>6 tool defs + executors]
    T --> C[agent/chrome-adapter.js<br/>real chrome.*]
    T --> F[agent/fake-chrome.js<br/>CLI fixtures]
    L --> O[providers/openrouter.js<br/>chat + tool_calls]
    R[agent/run.mjs] --> L
    R --> G[logs/*.md]
```

### Files

```
tab-debt-agent/
├── manifest.json              # MV3: tabs, storage, scripting, tabGroups
├── popup.html/css/js          # prompt input + reasoning-chain timeline
├── options.html/js            # API key storage
├── background.js              # badge with tab count
├── agent/
│   ├── tools.js               # 6 tool definitions + executors
│   ├── loop.js                # the agent loop + trace events
│   ├── chrome-adapter.js      # real chrome.* adapter (extension)
│   ├── fake-chrome.js         # fake adapter (CLI)
│   └── run.mjs                # CLI runner → logs/
├── providers/openrouter.js    # chat with tool_calls
├── fixtures/fixtures.json     # reproducible tab set
└── logs/                      # committed LLM logs
```

---

## Design notes

**One tool implementation, two adapters.** `tools.js` never touches `chrome.*` directly — it calls a `ctx` object. The extension passes the real adapter; the CLI passes a fake one. That's why the committed logs are reproducible and why the same code path is tested in both places.

**The trace is the reasoning chain.** `loop.js` emits `llm_message`, `tool_call`, `tool_result`, and `final` events. The popup renders each as a timeline entry. Nothing is hidden — the user sees every tool call and its result, not just the final answer.

**Errors are data, not crashes.** A tool throwing becomes a `{ error }` tool result that the model sees and can recover from. The loop only fails if it hits `maxSteps` without a final answer.

**Model:** Claude Haiku 4.5 via OpenRouter — fast, cheap, reliable tool calling.

---

## License

MIT
