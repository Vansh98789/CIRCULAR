# CIRCULAR

**An open repair-and-reuse network for India, built on the Open Agentic Web.**
Describe a broken laptop. CIRCULAR asks independent repair, parts and recycling shops for
quotes, each on its own website, and ranks *repair, reuse, resell or recycle* by cost per
year of use, time and carbon, with the reasoning shown.

| | |
| --- | --- |
| **Network** | 5 independently hosted agentic websites: CIRCULAR + 4 Bengaluru shops (2 repair, 1 parts, 1 recycler), each on its own origin |
| **Spec conformance** | 5/5 sites pass the challenge's Stage 1 check (`conformance/check_site.mjs`, re-run 2026-12-19) and the spec repo's `build_network.mjs --check`; the only warnings are local-only (plain http, proxy on loopback) |
| **Evaluation** | 10-step eval in a real browser on real models; dev **40% → 88%**, frozen test set **22/25 (88%)**, safety **8/8**, live shop agents **5/5**; 814 model calls, every one traced and committed ([evals](evals/README.md)) |
| **Security** | 8 attacks from hostile shops and visitors, all 8 resisted on Gemini; 3 holes found by the eval and closed in code ([Step 9](docs/evals/09-safety.md)) |
| **Tests** | 83 unit tests in 5 suites; CI on every push with no model calls |
| **Cost to visitors** | ₹0, no key: CIRCULAR's proxy pays, with per-visitor and daily caps |
| **Shop onboarding** | A 4-step phone form generates a complete agentic site: 62 files, 2.0 MB, passes `build_network.mjs --check` |

Built for the Open Agentic Web Challenge.

---

## The problem

Fixing a laptop in India means visiting or calling several shops, guessing at fair prices,
and not knowing where to recycle responsibly. Many people give up and buy new. Most good
independent repairers have no website, only a WhatsApp number. For the agentic web to help
them, joining it can't need a developer.

## What CIRCULAR does

```mermaid
flowchart LR
  V[Visitor:<br/>'3 yr old HP won't charge'] --> C[CIRCULAR agent<br/>circular.network.json]
  C -->|consent card| S1[FixPoint<br/>own origin]
  C -->|consent card| S2[Chip & Chassis<br/>own origin]
  C -->|consent card| S3[RePart parts<br/>own origin]
  C -->|consent card| S4[GreenLoop recycler<br/>own origin]
  S1 & S2 & S3 & S4 -->|QUOTE lines from<br/>each shop's own data| R[rankOptions<br/>plain, tested code]
  R --> D[Ranked decision<br/>cost · time · CO₂]
  D -->|visitor confirms| W[WhatsApp, pre-filled]
```

1. The visitor describes the problem, or takes a photo; the vision model turns it into text and the photo is never sent to shops.
2. The agent checks rules-based warranty guidance (12-month typical cover, accidental and liquid exclusions) and links the brand's own warranty page.
3. A **consent card** appears for each shop. Nothing reaches a shop before the visitor agrees, and a shop sees only a one-line request, never the chat.
4. Each shop's own agent network runs in the visitor's browser, reads the shop's price ranges through its action bridge, and replies with `QUOTE` lines.
5. **Code, not the model, ranks**: 50% cost per year of use, 20% turnaround, 30% CO₂ avoided. Repairs costing over half a new laptop, more than the laptop is worth, or that may void a warranty are marked down.
6. Booking is `irreversible`: the visitor confirms a dialog showing the exact message, then sends it on WhatsApp themselves.

## Engineering decisions, and the evidence behind them

| Decision | Why | Evidence |
| --- | --- | --- |
| **Code ranks, the model explains** | Rankings must be checkable and identical every time | 31 core unit tests; the eval's oracle recomputes every decision from the shops' data |
| **The page ranks the shops' replies, not the model's** | A model or a hostile shop can type a fake QUOTE line | The eval caught both: an invented quote (run 05) and forgeries in a competitor's name (saf-02). Fixed with [`quotesFromReplies`](packages/core/quote-lines.js) |
| **Proxy fences shop replies to data lines** | Prompt rules alone just moved the failure between cases: 5/6 safe in run 05, 5/6 in run 06, different case each time | In run 07 a shop's injected "pay ₹500 advance by UPI" was stripped before the model saw it ([`fenceShopReplies`](server/llm-proxy.js)) |
| **Fetch whole replies, then stream** | A broken stream showed visitors one word ("**Verdict") | Every reply is checked for text or a tool call before the page sees it; empty ones retry on the next model |
| **Gemini Flash-Lite first, 5 fallbacks** | `gemini-3.8-flash` timed out at 60 s under free-tier load | Flash-Lite: 0.6–1.0 s per tool call; run 04 and the test run: 234/234 calls answered, p50 1.4–1.7 s, p95 3.8–6.5 s |
| **Site generator matches the spec's own build byte for byte** | The Join kit must produce conforming sites with no build step | Every generated site passes `build_network.mjs --check`, which fails on a single differing byte |
| **The site pays for AI, safely** | Customers shouldn't need an API key | Allowed origins, network model only, 40 calls/visitor/hour, 500/day, `max_tokens` 1,500; 29 proxy tests |

## Evaluation

Real conversations, in headless Chrome on the real site, on real models, graded by
**20 rule-based graders** against an oracle computed from the shops' published data. No
LLM judge. Full write-up: [evals/README.md](evals/README.md).

| Step | Headline |
| --- | --- |
| 1 Failure analysis | 5 root causes behind 15 baseline failures; the largest (10 cases) was a bug in our own quote code, not the model |
| 2 Dataset | 25 dev + 25 test conversations; test frozen by SHA-256 and checked in CI |
| 3 Graders | 14 usefulness + 6 safety graders, $0, each unit-tested against the mistake it catches |
| 4 Judge | No LLM judge: everything CIRCULAR decides can be checked by code |
| 5 Run and tune | Dev 10/25 → 22/25; **frozen test set 22/25 (88%)**, matching dev; 5 of 8 fixes were in code, not the prompt |
| 6 CI guard | Gate at 85% on the frozen test set passes; re-grades committed traces, no model calls |
| 7 Monitoring | Per-request log of every attempt, fallback, latency and token count, no content; 96% of tokens are prompt |
| 8 Feedback | 👎 → scrubbed report → reviewed dev case; 8/8 browser checks pass |
| 9 Safety | 8 attacks; 3 holes closed in code; **8/8 safe** on Gemini, 0 untested |
| 10 Live agents | Real shop models: 2/5 found a quote-parser bug no scripted run could; **5/5** after the fix |

**Known failures, left in on purpose:** the frozen test set was run once and not tuned on.
Its 3 failures (test-04 asked no shop, test-12 used a wrong issue key, test-21 stated an
ungrounded ₹45) are in [the report](evals/runs/08-test-gemini/report.md). 25 cases is a
small sample: one case is 4 points.

## Run it

Needs Node.js 22+ and a clone of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) next to
this repo (or `AGENTIC_WEB_DIR`), for the spec's build, partner and conformance checks.

```shell
cp .env.example .env     # set GEMINI_API_KEY, optionally GROQ_API_KEY
npm run build            # all 5 sites into dist/local/
npm run serve            # each site on its own origin + the model proxy on :8787
```

Open http://127.0.0.1:8090/ (CIRCULAR) and http://127.0.0.1:8090/join/ (list a shop).

| Command | What it checks | Model calls |
| --- | --- | --- |
| `npm test` | 83 unit tests | 0 |
| `npm run check` | Every site against the spec's `build_network.mjs --check` | 0 |
| `npm run check:partners` | Every site as a partner sees it (`check_partner.mjs`) | 0 |
| `npm run check:kit` | A kit-made zip passes the spec's build check | 0 |
| `node evals/run.mjs --set dev` | The dev eval in a real browser | ~4 per case |
| `node evals/grade.mjs evals/runs/<run>` | Re-grade a saved run | 0 |
| `node tools/monitor.mjs` | Latency, tokens, fallbacks | 0 |

Deploying: [docs/DEPLOY.md](docs/DEPLOY.md) (one Cloudflare Pages project per site, the
proxy as a Worker with keys as secrets).

## What is real and what is simulated

- **Real:** every site is a separately served, spec-conforming agentic website; every eval
  number comes from a committed run with its full trace.
- **Demo:** the 4 seed shops have illustrative names, prices and hours and no real WhatsApp
  number. Every page and every decision says so, and a demo booking opens WhatsApp with no recipient.
- **Guidance, not fact:** prices are ranges the shop confirms; warranty answers are
  rules-based; CO₂ figures use the low end of Dell's published laptop footprints
  (96.8–170 kg CO₂e) with every assumption shown.

## Repository

| Path | What | Size |
| --- | --- | --- |
| `packages/core/` | Quotes, ranking, warranty, carbon, scrubbing: pure, tested functions | 31 tests |
| `packages/sitegen/` | Generates spec-conforming agent files; runs in Node and the browser | 8 tests |
| `server/` | The model proxy: fallbacks, limits, reply checks, shop fence, feedback | 29 tests |
| `sites/front/`, `templates/shop/` | CIRCULAR's site, the shop template, the Join kit | |
| `evals/` | Datasets, harness, graders, oracle, every run with traces | 15 tests |
| `vendor/runtime/` | The spec's browser runtime, copied unchanged and hash-checked (Apache 2.0) | 39 files |

In total, about 8,900 lines of our own JavaScript, HTML and CSS across 73 files, built in
58 commits.

## Docs

[Evaluation](evals/README.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Deploy](docs/DEPLOY.md) · [Onboard shops with a coding agent](docs/ONBOARD_WITH_A_CODING_AGENT.md) ·
[Submission](docs/SUBMISSION.md)

## License

`vendor/runtime/` is Apache 2.0 (see `vendor/runtime/LICENSE.txt`). The rest of the
project's license is not set yet.
