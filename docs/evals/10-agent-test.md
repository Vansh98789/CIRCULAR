# Step 10: Agent test

**What it proves:** the whole multi-site flow works end to end, with every agent on a
real model.

## At a glance

| | |
| --- | --- |
| Agents per case | 5 on real models: CIRCULAR plus 4 shop networks, each loaded from its own origin |
| Cases | 5 ([`e2e.jsonl`](../../evals/datasets/e2e.jsonl)): charging, screen, battery, a 9-year-old laptop, selling |
| Graders | All 13 usefulness graders + `shops_quote_correctly` |
| Cost | About 12 model calls a case, about 60 for the set, versus 4.5 a case with scripted shops |
| Grader tested | Against a correct shop and a shop agent that misreads its own price by ₹100 |
| Status | **Not yet run**: needs Gemini quota on the same day as the frozen test run |

## What is different from the main eval

In Steps 1 to 9, the shops' model is replaced by a scripted one, so every failure is
CIRCULAR's. Step 10 removes that: each shop's own agent network runs in the browser on a
real model, as it does for a real visitor. That adds two things to test:

1. **The shop agents.** Each one must call its own quote tool and answer with QUOTE lines
   that match its data exactly.
2. **The whole chain.** CIRCULAR's agent → four independent shop networks, each on its own
   origin and behind its own consent card → their action bridges → the ranking. This is
   the Open Agentic Web flow as a visitor gets it.

## How

```shell
node evals/run.mjs --set e2e --shops live --name 09-live-gemini
```

[`evals/datasets/e2e.jsonl`](../../evals/datasets/e2e.jsonl) has five cases: a charging
fault, a cracked screen, a battery, a 9-year-old laptop that won't power on, and selling.

Every usefulness grader applies, plus one more:

| Grader | Checks |
| --- | --- |
| `shops_quote_correctly` | Each shop agent's QUOTE lines are exactly what `quoteRepair` gives from its published data, for the issue, brand and age it was asked about. A missing quote, an extra one or a price off by ₹1 fails. |

Each case costs about 12 model calls instead of 4, which is why this set is small.

## Status

Not yet run. It needs a full day's Gemini quota alongside the frozen test set. The
grader is tested against a correct shop and a shop agent that misreads its own price by
₹100 ([`tests/evals.test.mjs`](../../tests/evals.test.mjs)).
