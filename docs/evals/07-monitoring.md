# Step 7: Monitoring

**What it proves:** every request is traceable.

## At a glance

From eval run 04 ([report](monitor-run-04.md)), 83 calls over 17 conversations:

| | |
| --- | --- |
| Answered | **83/83 (100%)**, all HTTP 200 |
| Latency per call | p50 **1.7 s**, p95 **6.5 s**, max 27.0 s |
| Per conversation | 5 calls, 23,193 tokens, 13 s of model time |
| Prompt share | **97%** of tokens (4,144 of 4,260 at the median) |
| Fallbacks | 12 of 83 calls (14%) answered by a model other than the first; 8 of them by Groq |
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
often a fallback was needed, and which models answered. From eval run 04:

| Metric | Value |
| --- | --- |
| Requests | 83, all 200 |
| Latency per call | p50 1,668 ms, p95 6,484 ms, max 26,992 ms |
| Tokens per call | p50 4,260, p95 7,440 (prompt p50 4,144) |
| Per conversation | 5 calls, 23,193 tokens, 13 s of model time |
| Who answered | Gemini 3.5 Flash-Lite 86%, Gemini Flash-Lite latest 5%, Groq 9% |

## What the numbers changed

- **Prompt tokens are the cost.** Nearly all tokens are the prompt (4,144 of 4,260 at
  the median), mostly the agent's instructions and tool schemas resent on each call.
  That is why `max_tokens` is capped at 1,500 (providers
  count it against the per-minute limit as soon as a request starts) and why the front
  agent's instructions are held under 5,000 characters.
- **Free-tier limits, in conversations.** At 23,193 tokens a conversation, Groq's 8,000
  tokens per minute fit about one conversation every 3 minutes per model. That is why
  Groq is the fallback, not the first choice, and why the proxy tries 6 models in order.
- **The tail is the main model, not the fallbacks.** 7 of the 8 slowest calls were
  answered by Gemini 3.5 Flash-Lite itself, including the 27.0 s maximum (dev-18) and
  three calls of 8.6–11.1 s in one conversation (dev-11). Groq's fallback calls were fast
  (gpt-oss-120b p50 1.5 s over 6 calls). So the 30 s per-attempt timeout matters more
  than adding fallbacks. `node tools/slow-calls.mjs evals/runs/04-tuned-dev` lists them.

Next: [Step 8, feedback loop](08-feedback.md)
