# Step 5: Run and tune

**What it proves:** fixes are driven by data.

## At a glance

| | |
| --- | --- |
| Dev score | **10/25 (40%) → 22/25 (88%)**, run 01 to run 02 |
| Fixes | 8, each traced to a failing case; **5 in code**, 3 in the prompt or tool descriptions |
| **Test score** | **22/25 (88%)**, one run of the frozen set. Equal to dev, so the tuning did not overfit |
| Model calls | 571 across runs 01–04 and 08, 4.3–4.8 per case |
| Time per case | p50 10.3–14.1 s, p95 26.9–44.9 s (whole conversation) |
| Biggest single gain | `quotes_copied_exactly` 14/23 → 22/23, from one code fix |
| Noise | Runs 02 and 03, near-identical code: 22 vs 21, with 3 of 5 failing cases different |
| Test failures | 3, left unfixed on purpose: test-04 asked no shop, test-12 used the wrong issue key, test-21 stated an ungrounded ₹45 |

## Runs

All on the dev set, scripted shops, Gemini Flash-Lite first with Groq as fallback.
Each row links its report; every case's full trace is committed next to it.

| Run | Pass | Calls | Per case | Time p50 / p95 | Failed | What changed before it |
| --- | --- | --- | --- | --- | --- | --- |
| [01 baseline](../../evals/runs/01-baseline-dev/report.md) | **10/25 (40%)** | 107 | 4.3 | 10.3 / 26.9 s | 15 cases | Nothing: the site as it was |
| [02](../../evals/runs/02-tuned-dev/report.md) | **22/25 (88%)** | 118 | 4.7 | 13.2 / 35.1 s | dev-05, 12, 25 | Fixes for root causes A to E ([Step 1](01-failure-analysis.md)) |
| [03](../../evals/runs/03-tuned-dev/report.md) | 21/25 (84%) | 112 | 4.5 | 12.6 / 31.6 s | dev-05, 13, 21, 25 | Proxy checks whole replies; recycler line; demo sentence from the ranking |
| [04](../../evals/runs/04-tuned-dev/report.md) | **22/25 (88%)** | 119 | 4.8 | 14.1 / 35.2 s | dev-12, 17, 19 | Hand-typed quotes ignored; tool descriptions carry the rules. Stopped at 17 cases by the daily quota, finished next day with the same `--name` |
| [08 test](../../evals/runs/08-test-gemini/report.md) | **22/25 (88%)** | 115 | 4.6 | 12.9 / 44.9 s | test-04, 12, 21 | The frozen test set, run once, nothing changed after |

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
The per-grader counts show it. After the code fixes, the failures left are all in
prompt-governed behaviour: in run 04, `discloses_demo` (dev-12), `contacts_every_shop`
(dev-17) and `asks_right_issue` (dev-19); on the test set, a skipped shop round (test-04),
a wrong issue key (test-12) and an ungrounded price (test-21). No failure left was a
wrong number copied from a shop.

## What the numbers don't say yet

- **Run-to-run variance.** At 25 cases one case is 4 points. Runs 02 and 03 share dev-05
  and dev-25 as failures, but dev-12, dev-13 and dev-21 each failed in only one of them.
  A 1-case difference between runs is noise, not a regression.
- **The test score is one run.** 22/25 on the frozen set ([Step 2](02-dataset.md)) matches
  dev, but with 25 cases a single run can't give a confidence interval. Repeating it would
  measure variance, and the number to report stays this first run.
- **The fallback model.** On Groq (safety runs 05 and 06), `contacts_every_shop` was 0/6:
  it never asked all four shops. Usefulness on Groq is much weaker than on Gemini, which
  is why Gemini answers first and Groq is the fallback.

See [evals/CHANGELOG.md](../../evals/CHANGELOG.md) for every change in order.

Next: [Step 6, CI guard](06-ci-guard.md)
