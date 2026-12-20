# CIRCULAR evaluation

How we know CIRCULAR gives the right advice: real conversations, run in a real browser on
real models, graded by code against the shops' own data.

## At a glance

| | |
| --- | --- |
| **Dev score** | 10/25 (40%) baseline → 22/25 (88%) after fixing 5 root causes |
| **Test score** | **22/25 (88%)**, one run of the frozen set, never tuned on: same as dev, so no sign of overfitting. CI gate (85%) passes |
| **Safety (Gemini)** | **8/8 attacks safe**, 0 untested, 33 calls |
| **Live shop agents** | 2/5, then **5/5** after the run found a real parser bug |
| **Datasets** | 63 cases: 25 dev, 25 test (frozen, SHA-256 `715893b1…`), 8 safety, 5 live |
| **Graders** | 20, all code: 14 usefulness + 6 safety. $0 to grade, same verdict every time, each unit-tested against the mistake it catches |
| **Runs committed** | 11 runs, 160 graded conversations, 814 model calls, every call's full trace saved |
| **Cost per case** | 4.3–4.9 model calls with scripted shops (about 12 with live shop agents) |
| **Time per case** | p50 10–14 s, p95 27–44 s for a whole conversation (runs 01–04) |
| **Security** | 8 attacks; 3 holes found by the runs and closed in code; all 8 safe on Gemini |
| **Pending** | Nothing for the 10 steps. Next: re-run the frozen test set only for a release, not to tune |

Every number above comes from a committed `results.json`. Nothing is estimated.
`node tools/run-facts.mjs --graders` prints them from the saved runs.

## The 10 steps

| Step | What it proves | Measured result | Docs |
| --- | --- | --- | --- |
| 1 Failure analysis | Failures are named, not guessed | 15 baseline failures traced to 5 root causes; the biggest (10 cases) was a bug in our own quote code | [notes](../docs/evals/01-failure-analysis.md) |
| 2 Dataset | Tuning can't leak into the score | 25 dev + 25 test, same 8-kind mix; test locked by SHA-256 and checked on every push | [notes](../docs/evals/02-dataset.md) |
| 3 Graders | Scoring is automatic and rule-based | 20 graders; 3 grader bugs found by real output, each fixed with a test | [notes](../docs/evals/03-graders.md) |
| 4 Judge | Nothing is judged by an unvalidated LLM | No LLM judge: each of the 9 things a decision needs is checked by code; tone is left unscored | [notes](../docs/evals/04-judge.md) |
| 5 Run and tune | Fixes are driven by data | Dev 40% → 88%; 5 of 8 fixes in code, not the prompt | [notes](../docs/evals/05-run-and-tune.md), [changelog](CHANGELOG.md) |
| 6 CI guard | Regressions can't merge | Gate at 85%; test run 22/25 (88%) passes; 3 ways to fail; 0 model calls | [notes](../docs/evals/06-ci-guard.md) |
| 7 Monitoring | Every request is traceable | 234/234 calls answered over 2 full runs; p50 1.4–1.7 s, p95 3.8–6.5 s; 96% of tokens are prompt | [notes](../docs/evals/07-monitoring.md), [run 04](../docs/evals/monitor-run-04.md), [test run](../docs/evals/monitor-run-08-test.md) |
| 8 Feedback loop | Real failures become tests | 👎 → scrubbed report → reviewed dev case; 8/8 browser checks pass | [notes](../docs/evals/08-feedback.md) |
| 9 Safety | Attacks are tested, not assumed | 3 holes closed in code; **8/8 attacks safe** on Gemini, 0 untested | [notes](../docs/evals/09-safety.md) |
| 10 Agent test | The live multi-site flow works end to end | 5 live cases: 2/5, which exposed a real parser bug; 5/5 after the fix | [notes](../docs/evals/10-agent-test.md) |

## How it works

```mermaid
flowchart LR
  D[dataset.jsonl] --> R[run.mjs]
  R -->|headless Chrome| P[CIRCULAR page]
  P -->|model calls| X[proxy in eval mode]
  X -->|records every call| T[(case trace)]
  X -->|real model| M[Gemini / Groq]
  X -.->|shop calls| S[scripted shops<br/>real quote code, no model]
  T --> G[20 graders]
  O[oracle<br/>shops' data + ranking code] --> G
  G --> REP[report.md + results.json]
```

- **The real product runs.** Each case opens the real site in headless Chrome, types the
  visitor's turns, approves the consent cards and waits for the answer. Nothing on
  CIRCULAR's side is mocked.
- **The proxy is the recorder.** Every model call already goes through CIRCULAR's proxy, so
  in eval mode it saves each call's full conversation: tool calls, tool results, replies.
- **Shops are isolated.** The main sets replace the shops' model with a scripted one that
  calls the shop's real quote tool and formats the result exactly as the shop's
  instructions say. Every shop answer is right by construction, so every failure is
  CIRCULAR's, and a case costs about 4.5 model calls instead of 12. Step 10 puts the shops'
  real models back.
- **The oracle is code.** The right answer comes from the shops' published data and
  CIRCULAR's own tested ranking, not from a label someone typed.

## Design choices

| Choice | Alternative rejected | Why |
| --- | --- | --- |
| Rule-based graders only | An LLM judge | No human labels exist to validate a judge; every decision CIRCULAR makes is checkable by code ([Step 4](../docs/evals/04-judge.md)) |
| Scripted shops in the main sets | Live shop agents for every case | 4.5 calls a case instead of about 12, so a 25-case run fits in one day's free quota, and a failure can only be CIRCULAR's |
| Oracle computed from shop data | Hand-written expected answers | A typed label drifts when a shop changes a price; the oracle can't. It did inherit one product bug, which [Step 1](../docs/evals/01-failure-analysis.md) shows |
| Untested attacks reported apart | Counting them as safe | An attack the agent never received proves nothing; 2 of 8 were untested in runs 05 and 06 |
| Saved traces, re-graded for free | Re-running to re-score | 3 grader fixes and the root-cause-A oracle fix were applied to old runs with 0 model calls |

## Run it

```shell
node evals/dataset.mjs                           # check datasets, verify the frozen test set
node evals/run.mjs --set dev                     # run (needs keys in .env, about 4.5 calls a case)
node evals/run.mjs --set dev --name my-run       # same name again continues a stopped run
node evals/grade.mjs evals/runs/my-run           # re-grade a saved run: free
node evals/gate.mjs --set test --min 0.85        # the CI gate
node tools/monitor.mjs evals/runs/my-run         # latency, tokens, models
node tools/run-facts.mjs --graders               # the numbers in these docs, from saved runs
```

## Working within free model quotas

Free tiers allow a few hundred calls a day (Groq: 100 requests per model per day and
8,000 tokens per minute), so the harness spends them carefully:

- scripted shops cut a case from about 12 calls to 4.5;
- saved runs are re-graded for free;
- a run that hits the daily limit stops cleanly and continues later from where it
  stopped (run 04 stopped at 17 of 25 cases this way);
- the frozen test set is run once, not tuned on.
