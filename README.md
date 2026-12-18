# Tab Debt AI

A Chrome extension (Manifest V3) that sends your open tabs to an LLM and gets back a **schema-validated triage plan** — grouped tabs, safe-to-close suggestions, and an ordered focus plan — streamed token by token.

Session 2 assignment for EAG V4. Builds on the Session 1 extension (`tab-debt-tracker`).

---

## What it does

1. Reads your open tabs.
2. Streams a prompt to **Gemini 3.5 Flash** or **Claude Haiku 4.5** (via OpenRouter, or direct).
3. Renders tokens live as they arrive.
4. Validates the finished JSON against `schema.json` **and** checks every `tabId` actually exists.
5. On failure, retries **once**, feeding the validator's error message back to the model.
6. Renders the plan: summary, groups, close list, focus plan, plus latency/tokens/cost.

---

## Requirements coverage

| Assignment requirement | Where |
|---|---|
| Open the Session 1 extension | This repo extends it; `tab-debt-tracker/` is the original |
| Connect to Gemini Flash or Claude Haiku | `providers/gemini.js`, `providers/anthropic.js` |
| Add streaming | `providers/sse.js` + `yield { type: "delta" }` in both adapters |
| JSON follows a schema | `schema.json` (draft-07) |
| Validate every reply | `schema.js` — `validate()` + `validateAgainstTabs()` |
| Retry once including the error message | `triage.js` — `runTriage()` |
| Baseline task set on two models | `bench/fixtures.json` (10 fixtures) |
| Record success, valid-JSON rate, latency, cost | `bench/run-bench.mjs` → `results.md` |
| Results table in the repo | `results.md` |

---

## Install

```bash
git clone <your-repo-url>
cd tab-debt-ai
```

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select this folder
4. Click the extension → **⚙** → paste your API keys → **Save**

Get keys:
- Gemini: <https://aistudio.google.com/apikey>
- Anthropic: <https://console.anthropic.com/settings/keys>

---

## Run the benchmark

```bash
export GEMINI_API_KEY=...
export ANTHROPIC_API_KEY=...
npm run bench
```

Writes `results.md` with a summary table and per-fixture detail. Runs 10 fixtures × 2 models = 20 calls.

---

## Tests

```bash
npm test
```

12 tests covering the validator (types, required, additionalProperties, minItems, integer ids), the semantic tab-id check, and JSON extraction from fenced/prose-wrapped responses.

---

## Architecture

```mermaid
flowchart LR
    A[popup.js<br/>tab list] --> B[triage.js<br/>prompt + orchestrate]
    B --> C[providers/gemini.js]
    B --> D[providers/anthropic.js]
    C --> E[sse.js<br/>stream parser]
    D --> E
    E --> F[schema.js<br/>validate]
    F -->|invalid| G[retry once<br/>+ error text]
    G --> F
    F -->|valid| H[render plan]
    I[bench/run-bench.mjs] --> B
    I --> J[results.md]
```

### Files

```
tab-debt-ai/
├── manifest.json          # MV3, host_permissions for both APIs
├── popup.html/css/js      # UI: provider picker, live stream, rendered plan
├── options.html/js        # API key storage
├── background.js          # Badge with tab count
├── triage.js              # Prompt, orchestration, retry logic
├── schema.json            # JSON Schema (draft-07)
├── schema.js              # Dependency-free validator
├── pricing.json           # Token rates for cost calc
├── providers/
│   ├── sse.js             # SSE reader (handles split chunks)
│   ├── gemini.js          # Gemini streaming + responseSchema
│   └── anthropic.js       # Claude streaming
├── bench/
│   ├── fixtures.json      # 10 tab-set fixtures
│   └── run-bench.mjs      # Benchmark → results.md
└── test/schema.test.js    # 12 tests
```

---

## Design notes

**Why a hand-written validator instead of Ajv?** No build step, no bundler, and the extension stays loadable-unpacked with zero tooling. The tradeoff is a draft-07 subset — documented at the top of `schema.js`.

**Why validate tab IDs separately?** JSON Schema can't express "this integer must be one of the IDs I sent." A model that hallucinates `tabId: 999` produces structurally valid but useless output. `validateAgainstTabs()` catches that, and the retry message tells the model exactly which ID was wrong.

**Why retry with the error text?** The assignment asks for it, and it works: most failures are a missing field or an invented ID, both of which the model fixes when told precisely what broke.

**Security caveat:** keys live in `chrome.storage.local` and are sent directly from the browser. Fine for a local assignment; a production extension would proxy through a backend so the key never reaches the client.

---

## Demo video

See `teleprompter.html` for the shot-by-shot script.

---

## License

MIT
