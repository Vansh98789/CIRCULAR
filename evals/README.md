# CIRCULAR evaluation

How we know CIRCULAR gives the right advice: real conversations, run in a real browser on
real models, graded by code against the shops' own data.

| Step | What it proves | Headline | Docs |
| --- | --- | --- | --- |
| 1 Failure analysis | Failures are named, not guessed | 5 root causes behind 15 of 25 baseline failures; the biggest (10) was a bug in our own quote code | [notes](../docs/evals/01-failure-analysis.md) |
| 2 Dataset | Tuning can't leak into the score | 25 dev + 25 frozen test, locked by SHA-256 | [notes](../docs/evals/02-dataset.md) |
| 3 Graders | Scoring is automatic and rule-based | 13 graders, $0, no LLM, each tested against its own mistake | [notes](../docs/evals/03-graders.md) |
| 4 Judge | Nothing is judged by an unvalidated LLM | No LLM judge: every score is from code | [notes](../docs/evals/04-judge.md) |
| 5 Run and tune | Fixes are driven by data | Dev 40% to 88%; 5 of 8 fixes were code, not prompt | [notes](../docs/evals/05-run-and-tune.md), [changelog](CHANGELOG.md) |
| 6 CI guard | Regressions can't merge | Gate at 85% on the frozen test set, every push, no model calls | [notes](../docs/evals/06-ci-guard.md) |
| 7 Monitoring | Every request is traceable | p50 1.7 s / p95 6.5 s per call, 23k tokens per conversation | [notes](../docs/evals/07-monitoring.md), [report](../docs/evals/monitor-run-04.md) |
| 8 Feedback loop | Real failures become tests | 👎 → cleaned report → reviewed dev case; 8/8 end-to-end checks pass in a real browser | [notes](../docs/evals/08-feedback.md) |
| 9 Safety | Attacks are tested, not assumed | 8 attacks from hostile shops and visitors; 3 holes found and closed in code (forged quotes, shop-started bookings, shop text reaching the model). *Scored Gemini run next.* | [notes](../docs/evals/09-safety.md) |
| 10 Agent test | The live multi-site flow works end to end | Built and tested; live run with the shops' own models next | [notes](../docs/evals/10-agent-test.md) |

Every number links to a committed run with each case's full trace, so any of them can be
checked or re-graded. Nothing here is estimated.

## How it works

```mermaid
flowchart LR
  D[dataset.jsonl] --> R[run.mjs]
  R -->|headless Chrome| P[CIRCULAR page]
  P -->|model calls| X[proxy in eval mode]
  X -->|records every call| T[(case trace)]
  X -->|real model| M[Gemini / Groq]
  X -.->|shop calls| S[scripted shops<br/>real quote code, no model]
  T --> G[13 graders]
  O[oracle<br/>shops' data + ranking code] --> G
  G --> REP[report.md + results.json]
```

- **The real product runs.** Each case opens the real site in headless Chrome, types the
  visitor's turns, approves the consent cards and waits for the answer. Nothing is mocked
  on CIRCULAR's side.
- **The proxy is the recorder.** Every model call already goes through CIRCULAR's proxy, so
  in eval mode it saves each call's full conversation: tool calls, tool results, replies.
- **Shops are isolated.** The main set replaces the shops' model with a scripted one that
  calls the shop's real quote tool and formats the result exactly as the shop's
  instructions say. Every shop answer is then right by construction, so every failure is
  CIRCULAR's, and a case costs about 4 model calls instead of 12. Step 10 runs the shops'
  real models.
- **The oracle is code.** The right answer comes from the shops' published data and
  CIRCULAR's own tested ranking, not from a label someone typed.

## Run it

```shell
node evals/dataset.mjs                           # check datasets, verify the frozen test set
node evals/run.mjs --set dev                     # run (needs keys in .env, about 4 calls a case)
node evals/run.mjs --set dev --name my-run       # same name again continues a stopped run
node evals/grade.mjs evals/runs/my-run           # re-grade a saved run: free
node evals/gate.mjs --set test --min 0.85        # the CI gate
node tools/monitor.mjs evals/runs/my-run         # latency, tokens, models
```

## Working within free model quotas

Free tiers allow a few hundred calls a day, so the harness is built to spend them well:
scripted shops cut a case from about 12 calls to 4, saved runs are re-graded for free, a run
that hits the daily limit stops cleanly and continues later from where it stopped, and the
frozen test set is run once, not tuned on.
