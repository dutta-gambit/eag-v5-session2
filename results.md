# Baseline results

Generated 2026-12-18 by `bench/run-bench.mjs`.

## Summary

| Model | Transport | Runs | Success | Valid JSON | p50 latency | Avg cost/run |
|---|---|---|---|---|---|---|
| Gemini 3.5 Flash | OpenRouter | 10 | 10/10 (100%) | 100% | 7840ms | $0.017683 |
| Claude Haiku 4.5 | OpenRouter | 10 | 10/10 (100%) | 100% | 2950ms | $0.002623 |

## Per-fixture detail

| Model | Fixture | Success | Attempts | Latency | In tok | Out tok | Cost | Note |
|---|---|---|---|---|---|---|---|---|
| Gemini 3.5 Flash | duplicates-heavy | ✅ | 1 | 7586ms | 484 | 1701 | $0.016035 |  |
| Gemini 3.5 Flash | research-session | ✅ | 1 | 8842ms | 553 | 1924 | $0.018145 |  |
| Gemini 3.5 Flash | shopping-comparison | ✅ | 1 | 7235ms | 563 | 1728 | $0.016397 |  |
| Gemini 3.5 Flash | active-work | ✅ | 1 | 7355ms | 560 | 1881 | $0.017769 |  |
| Gemini 3.5 Flash | news-doomscroll | ✅ | 1 | 8599ms | 534 | 2038 | $0.019143 |  |
| Gemini 3.5 Flash | learning-mixed | ✅ | 1 | 7371ms | 556 | 1802 | $0.017052 |  |
| Gemini 3.5 Flash | travel-planning | ✅ | 1 | 9208ms | 528 | 2151 | $0.020151 |  |
| Gemini 3.5 Flash | single-tab | ✅ | 1 | 5736ms | 430 | 1200 | $0.011445 |  |
| Gemini 3.5 Flash | many-domains | ✅ | 1 | 9907ms | 569 | 2428 | $0.022705 |  |
| Gemini 3.5 Flash | video-binge | ✅ | 1 | 7840ms | 528 | 1911 | $0.017991 |  |
| Claude Haiku 4.5 | duplicates-heavy | ✅ | 1 | 2918ms | 500 | 452 | $0.002760 |  |
| Claude Haiku 4.5 | research-session | ✅ | 1 | 3251ms | 574 | 431 | $0.002729 |  |
| Claude Haiku 4.5 | shopping-comparison | ✅ | 1 | 2758ms | 590 | 369 | $0.002435 |  |
| Claude Haiku 4.5 | active-work | ✅ | 1 | 2905ms | 573 | 382 | $0.002483 |  |
| Claude Haiku 4.5 | news-doomscroll | ✅ | 1 | 2950ms | 562 | 454 | $0.002832 |  |
| Claude Haiku 4.5 | learning-mixed | ✅ | 1 | 3445ms | 574 | 504 | $0.003094 |  |
| Claude Haiku 4.5 | travel-planning | ✅ | 1 | 2944ms | 558 | 426 | $0.002688 |  |
| Claude Haiku 4.5 | single-tab | ✅ | 1 | 1885ms | 444 | 197 | $0.001429 |  |
| Claude Haiku 4.5 | many-domains | ✅ | 1 | 3831ms | 584 | 532 | $0.003244 |  |
| Claude Haiku 4.5 | video-binge | ✅ | 1 | 3183ms | 547 | 398 | $0.002537 |  |

## Notes

- **Success** = the model returned a plan that passed both structural schema validation and the semantic check that every `tabId` exists in the input.
- **Attempts** = 1 means it was valid first try; 2 means it failed validation and recovered on the single retry.
- **Latency** is wall-clock time for the full streamed response, measured in-process.
- **Cost** uses the rates in `pricing.json` — verify those against current provider pricing before submitting.
