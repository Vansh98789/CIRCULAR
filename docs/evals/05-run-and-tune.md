# Step 5: Run and tune

**What it proves:** fixes are driven by data.

**Headline:** dev 40% to 88%, and 5 of the 8 fixes were in code, not the prompt.

## Runs

All on the dev set, scripted shops, Gemini Flash-Lite first with Groq as fallback.
Each row links its report; every case's full trace is committed next to it.

| Run | Pass | Model calls | What changed before it |
| --- | --- | --- | --- |
| [01 baseline](../../evals/runs/01-baseline-dev/report.md) | **10/25 (40%)** | 107 | Nothing: the site as it was |
| [02](../../evals/runs/02-tuned-dev/report.md) | **22/25 (88%)** | 118 | Fixes for root causes A to E ([Step 1](01-failure-analysis.md)) |
| [03](../../evals/runs/03-tuned-dev/report.md) | 21/25 (84%) | 112 | Proxy checks whole replies; recycler line; demo sentence from the ranking |
| [04](../../evals/runs/04-tuned-dev/report.md) | 15/17 so far | 83 | Hand-typed quotes ignored; tool descriptions carry the rules. *Stopped by the daily model quota; continues with `--name 04-tuned-dev`.* |

Every run's score above is from re-grading with the final graders, so the rows compare
like with like (`node evals/grade.mjs evals/runs/<run>`, no model calls).

## What each fix was, and where it went

| Fix | Found in | Kind | Where |
| --- | --- | --- | --- |
| Alternatives only for the same problem | 01, 10 cases | **Code** | `quoteRepair` |
| Ranking reads the shops' replies (`quote_text`), not hand-copied numbers | 01, dev-09 | **Code** | `rankOptions`, `quote-lines.js` |
| Hand-typed quotes ignored when replies are given | 03, dev-21 | **Code** | `mergeQuotes` |
| Whole replies fetched and checked; broken or empty ones retried on the next model | 02, dev-05 | **Code** | proxy |
| The ranking returns the exact demo sentence to repeat | 02, dev-05/25 | **Code** | `rankOptions` |
| Exact issue keys; recycler always `buyback` | 01, dev-01/20 | Prompt and tool description | front network, `get_case` |
| Ask every shop, also to sell or recycle | 01, dev-17 | Prompt | front network |
| Know the brand before contacting anyone | 01, dev-21 | Prompt | front network |

The pattern: when a model slip can be designed out (copying numbers, remembering a
sentence, surviving a broken stream), it was, because a prompt only makes a slip rarer.

## What the numbers don't say yet

- **Run-to-run variance.** Runs 02 and 03 failed on mostly different cases. At 25 cases,
  one case is 4 points, so a 2-case swing is within noise. Repeating a run on the same
  commit measures that directly, and is next.
- **The test score.** Dev is where tuning happens, so a dev score is optimistic by design.
  The reported number will be one run of the frozen test set
  ([Step 2](02-dataset.md)) after tuning stops.

See [evals/CHANGELOG.md](../../evals/CHANGELOG.md) for every change in order.

Next: [Step 6, CI guard](06-ci-guard.md)
