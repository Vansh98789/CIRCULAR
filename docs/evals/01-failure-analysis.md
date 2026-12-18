# Step 1: Failure analysis

**What it proves:** failures are named and counted, not guessed.

**Headline:** 5 root causes behind 13 of 25 baseline failures, and the largest one (8 cases) was a bug in CIRCULAR's own quote code, not the model.

## How

1. Ran the dev set on the production setup: [baseline report](../../evals/runs/01-baseline-dev/report.md)
   (`node evals/run.mjs --set dev --name 01-baseline-dev`). 12 of 25 cases passed, using
   107 model calls.
2. Read every failed case's saved trace (`evals/runs/01-baseline-dev/cases/*.json`): the
   visitor's turns, every tool call the CIRCULAR agent made, every shop reply, and the
   arguments it passed to the ranking.
3. Before blaming the model, checked whether each grader verdict was right. One grader
   was flagging correct behaviour, and that pointed to the product bug below.
4. Gave each failure one root cause, counted them, and wrote down the fix each one needs.

## Root causes

| | Root cause | Cases | Whose fault | Fix |
| --- | --- | --- | --- | --- |
| A | When a shop declined a job, `quoteRepair` offered **every** refurbished part it sells as an alternative. So a battery problem got "refurbished screen panel" offered, and the oracle ranked that first. The agent was right to drop these. | 8 (dev-03, 06, 07, 08, 10, 13, 14, 16) | **Product** | Offer only alternatives for the same problem, plus buyback and take-back. |
| B | Sent a shop a wrong or invented issue key: `not_charging` to the recycler (should be `buyback`), or `screen_broken`, which isn't a key. | 2 (dev-01, dev-20) | Agent | Require keys exactly from `get_case`'s `issue_keys`. |
| C | Mis-copied a shop's number into the ranking (`days_max` 1 became 0). | 1 (dev-09) | Agent | Stop asking the model to copy numbers: pass the shops' replies verbatim and parse them in code. |
| D | For "where can I recycle it", asked only the recycler, so repair shops' buyback offers were missed. | 1 (dev-17) | Agent | Ask every shop, also for selling and recycling. |
| E | Contacted shops before asking for the missing brand. | 1 (dev-21) | Agent | Make "know the brand first" a hard rule. |

## What this changed

- **Root cause A is a real bug that customers would have hit.** A shop that couldn't fix a
  battery told them about its refurbished screens. Nothing else in the test suite caught it,
  because each function was correct on its own. The eval caught it by checking the end
  result against the shops' data.
- **Fix C removes a class of error instead of prompting it away.** Copying numbers is
  something code does perfectly and models do mostly. Moving it into code makes the
  `quotes_copied_exactly` grader pass by construction.
- Root causes B, D and E are instruction-following problems, fixed by changing the prompt
  and checked by the same graders in [Step 5](05-run-and-tune.md).
