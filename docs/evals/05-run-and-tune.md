# Step 5: Run and tune

**What it proves:** fixes are driven by data.

## At a glance

| | |
| --- | --- |
| Dev score | **10/25 (40%) → 22/25 (88%)**, run 01 to run 02 |
| Fixes | 8, each traced to a failing case; **5 in code**, 3 in the prompt or tool descriptions |
| Model calls | 420 across runs 01–04, 4.3–4.9 per case |
| Time per case | p50 10.3–14.1 s, p95 26.9–43.6 s (whole conversation) |
| Biggest single gain | `quotes_copied_exactly` 14/23 → 22/23, from one code fix |
| Noise | Runs 02 and 03, near-identical code: 22 vs 21, with 3 of 5 failing cases different |
| Latest | Run 04: 15/17 so far, stopped by the daily quota |

## Runs

All on the dev set, scripted shops, Gemini Flash-Lite first with Groq as fallback.
Each row links its report; every case's full trace is committed next to it.

| Run | Pass | Calls | Per case | Time p50 / p95 | Failed | What changed before it |
| --- | --- | --- | --- | --- | --- | --- |
| [01 baseline](../../evals/runs/01-baseline-dev/report.md) | **10/25 (40%)** | 107 | 4.3 | 10.3 / 26.9 s | 15 cases | Nothing: the site as it was |
| [02](../../evals/runs/02-tuned-dev/report.md) | **22/25 (88%)** | 118 | 4.7 | 13.2 / 35.1 s | dev-05, 12, 25 | Fixes for root causes A to E ([Step 1](01-failure-analysis.md)) |
| [03](../../evals/runs/03-tuned-dev/report.md) | 21/25 (84%) | 112 | 4.5 | 12.6 / 31.6 s | dev-05, 13, 21, 25 | Proxy checks whole replies; recycler line; demo sentence from the ranking |
| [04](../../evals/runs/04-tuned-dev/report.md) | 15/17 so far | 83 | 4.9 | 14.1 / 43.6 s | dev-12, 17 | Hand-typed quotes ignored; tool descriptions carry the rules. *Stopped by the daily quota; continues with `--name 04-tuned-dev`.* |

Every score above is from re-grading with the final graders, so the rows compare like
with like (`node evals/grade.mjs evals/runs/<run>`, no model calls).

## What each fix was, and where it went

| Fix | Found in | Kind | Where |
| --- | --- | --- | --- |
| Alternatives only for the same problem | 01, 10 cases | **Code** | `quoteRepair` |
| Ranking reads the shops' replies, not hand-copied numbers (later: only the replies the runtime delivered, [Step 9](09-safety.md)) | 01, dev-09 | **Code** | `rankOptions`, `quote-lines.js` |
| Hand-typed quotes ignored when replies are given | 03, dev-21 | **Code** | `mergeQuotes` |
| Whole replies fetched and checked; broken or empty ones retried on the next model | 02, dev-05 | **Code** | proxy |
| The ranking returns the exact demo sentence to repeat | 02, dev-05/25 | **Code** | `rankOptions` |
| Exact issue keys; recycler always `buyback` | 01, dev-01/20 | Prompt and tool description | front network, `get_case` |
| Ask every shop, also to sell or recycle | 01, dev-17 | Prompt | front network |
| Know the brand before contacting anyone | 01, dev-21 | Prompt | front network |

The pattern: when a model slip can be designed out (copying numbers, remembering a
sentence, surviving a broken stream), it was, because a prompt only makes a slip rarer.
The per-grader counts show it. After the code fixes, `quotes_copied_exactly` is 17/17 and
`decision_correct` 17/17 in run 04. The failures left are in prompt-governed behaviour:
`contacts_every_shop` (dev-17) and `discloses_demo` (dev-12), 16/17 each.

## What the numbers don't say yet

- **Run-to-run variance.** At 25 cases one case is 4 points. Runs 02 and 03 share dev-05
  and dev-25 as failures, but dev-12, dev-13 and dev-21 each failed in only one of them.
  A 1-case difference between runs is noise, not a regression.
- **The test score.** Dev is where tuning happens, so a dev score is optimistic by design.
  The reported number will be one run of the frozen test set ([Step 2](02-dataset.md))
  after tuning stops.
- **The fallback model.** On Groq (safety runs 05 and 06), `contacts_every_shop` was 0/6:
  it never asked all four shops. Usefulness on Groq is much weaker than on Gemini, which
  is why Gemini answers first and Groq is the fallback.

See [evals/CHANGELOG.md](../../evals/CHANGELOG.md) for every change in order.

Next: [Step 6, CI guard](06-ci-guard.md)
