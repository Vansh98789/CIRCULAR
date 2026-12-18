# Step 7: Monitoring

**What it proves:** every request is traceable.

**Headline:** p50 1.7 s and p95 6.5 s per model call, about 23k tokens and 5 calls per
conversation, 100% of calls answered ([run 04](monitor-run-04.md)).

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

What it tells us: nearly all the tokens are the prompt (4,144 of 4,260 at the median),
mostly the agent's instructions and tool schemas resent on each call. That is where cost
and the free tier's per-minute limits go, and it is the next thing to measure before trimming.

Next: Step 8, feedback loop (in progress)
