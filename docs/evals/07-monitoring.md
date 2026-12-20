# Step 7: Monitoring

**What it proves:** every request is traceable.

## At a glance

Two complete runs: dev run 04 ([report](monitor-run-04.md)) and the frozen test run
([report](monitor-run-08-test.md)), 234 calls over 50 conversations.

| | Run 04 (dev) | Test run |
| --- | --- | --- |
| Answered | **119/119 (100%)** | **115/115 (100%)** |
| Latency per call | p50 **1.7 s**, p95 **6.5 s**, max 27.0 s | p50 **1.4 s**, p95 **3.8 s**, max 31.5 s |
| Per conversation | 5 calls, 22,285 tokens, 12 s of model time | 5 calls, 21,407 tokens, 11 s of model time |
| Prompt share | **96%** (4,061 of 4,221 at the median) | **96%** (4,029 of 4,197) |
| Answered by a fallback | 13 of 119 (11%), 8 by Groq | 10 of 115 (9%), 2 by Groq |
| Answered by Flash-Lite | 89% | 91% |

| Always | |
| --- | --- |
| Logged per request | Every attempt (model, outcome, ms), tokens, fenced shop replies |
| Never logged | The conversation, the key, the visitor's address; a test checks all three |

## What is recorded

Every chat request through CIRCULAR's model proxy produces one JSON line. Its shape, with
illustrative values (the numbers in the report below are real):

```json
{"ts":"2026-12-18T14:02:11.402Z","origin":"https://circular-india.pages.dev","status":200,"ms":1612,
 "vision":false,"provider":"gemini","model":"models/gemini-3.5-flash-lite","fallbacks":1,
 "attempts":[{"provider":"gemini","model":"models/gemini-3.5-flash-lite","outcome":"down","ms":30001},
             {"provider":"gemini","model":"models/gemini-flash-lite-latest","outcome":"ok","ms":1580}],
 "tokens":{"prompt":4144,"completion":116,"total":4260}}
```

- **Every attempt**, not just the one that answered: which provider and model, how it
  ended (`ok`, `rate`, `down`, `key`, `provider`), and how long it took. A request that
  fell back from an overloaded model to the next shows both.
- **Tokens** come from the provider's own usage count. The proxy asks for whole replies,
  which is what makes that count available (a stream can't be checked or counted until it
  ends).
- **Never** the conversation, the key or the visitor's address. A test checks that none of
  them appear in the entry ([`tests/proxy.test.mjs`](../../tests/proxy.test.mjs)).

Where it goes:

| Where | Log | Read it with |
| --- | --- | --- |
| This computer | `dist/monitor/requests-<env>.jsonl` | `node tools/monitor.mjs` |
| Cloudflare Worker | The Worker's log (`type: "circular_request"`) | `npx wrangler tail --config server/wrangler.toml --format json` |
| An eval run | Each case's trace | `node tools/monitor.mjs evals/runs/<run>` |

## The report

`node tools/monitor.mjs` turns a log into: requests and status codes, success rate,
latency per call (p50, p95, max), tokens per call, calls and tokens per conversation, how
often a fallback was needed, and which models answered. From the two runs above:

| Metric | Run 04 | Test run |
| --- | --- | --- |
| Requests | 119, all 200 | 115, all 200 |
| Latency per call | p50 1,668 ms, p95 6,484 ms, max 26,992 ms | p50 1,446 ms, p95 3,795 ms, max 31,533 ms |
| Tokens per call | p50 4,221, p95 7,440 (prompt p50 4,061) | p50 4,197, p95 7,603 (prompt p50 4,029) |
| Per conversation | 5 calls, 22,285 tokens, 12 s | 5 calls, 21,407 tokens, 11 s |
| Who answered | Flash-Lite 89%, Flash-Lite latest 3%, Groq 7%, 3.8 Flash 1% | Flash-Lite 91%, Flash-Lite latest 3%, 3.8 Flash 3%, Groq 2% |

## What the numbers changed

- **Prompt tokens are the cost.** About 96% of tokens are the prompt (4,029 of 4,197 at
  the test run's median), mostly the agent's instructions and tool schemas resent on each
  call. That is why `max_tokens` is capped at 1,500 (providers count it against the
  per-minute limit as soon as a request starts) and why the front agent's instructions are
  held under 5,000 characters.
- **Free-tier limits, in conversations.** At about 22,000 tokens a conversation, Groq's 8,000
  tokens per minute fit about one conversation every 3 minutes per model. That is why
  Groq is the fallback, not the first choice, and why the proxy tries 6 models in order.
- **The tail comes from slow attempts on any model.** In run 04, 6 of the 8 slowest calls
  were Flash-Lite itself, including the 27.0 s maximum (dev-18) and three calls of
  8.6–11.1 s in one conversation (dev-11). In the test run the three slowest were
  fallbacks: Groq gpt-oss-120b 31.5 s (test-21), Gemini 3.8 Flash 29.0 s and 19.7 s
  (test-15, test-08). Flash-Lite's median in the test run was 1.4 s over 105 calls, so a
  call over 5 s is rare on the main model and common on the slower ones. The per-attempt
  timeout (30 s) bounds the worst case. `node tools/slow-calls.mjs evals/runs/<run>` lists
  them.

Next: [Step 8, feedback loop](08-feedback.md)
