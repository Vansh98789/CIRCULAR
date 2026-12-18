# Step 1: Failure analysis

**What it proves:** failures are named and counted, not guessed.

**Headline:** 5 root causes behind 15 of 25 baseline failures. The biggest, behind 10 of
them, was a bug in CIRCULAR's own quote code, not the model.

## How

1. Ran the dev set on the production setup: [baseline report](../../evals/runs/01-baseline-dev/report.md)
   (`node evals/run.mjs --set dev --name 01-baseline-dev`, 107 model calls).
2. Read every failed case's saved trace (`evals/runs/01-baseline-dev/cases/*.json`): the
   visitor's turns, every tool call the CIRCULAR agent made, every shop reply, and the
   arguments it passed to the ranking.
3. Before blaming the model, checked whether each grader verdict was right. One grader
   was flagging correct behaviour, and that pointed to the product bug below.
4. Gave each failure one root cause, counted them, and wrote down the fix each needs.

## Root causes

| | Root cause | Cases | Whose fault | Fix |
| --- | --- | --- | --- | --- |
| A | When a shop declined a job, `quoteRepair` offered **every** refurbished part it sells as an alternative. A battery problem got "refurbished screen panel" offered, an SSD upgrade got a refurbished screen *recommended*. | 10 (dev-03, 05, 06, 07, 08, 10, 13, 14, 16, 25) | **Product** | Offer only alternatives for the same problem, plus buyback and take-back ([fix](../../packages/core/quote.js), [test](../../tests/core.test.mjs)). |
| B | Sent a shop a wrong or invented issue key: `not_charging` to the recycler (should be `buyback`), or `screen_broken`, which isn't a key. | 2 (dev-01, 20) | Agent | Keys exactly from `get_case`'s `issue_keys`, with the rule in the tool description. |
| C | Mis-copied a shop's number into the ranking (`days_max` 1 became 0). | 1 (dev-09) | Agent | Stop asking the model to copy numbers: it pastes the shops' replies and code reads them. |
| D | For "where can I recycle it", asked only the recycler, so repair shops' buyback offers were missed. | 1 (dev-17) | Agent | Ask every shop, also for selling and recycling. |
| E | Contacted shops before asking for the missing brand. | 1 (dev-21) | Agent | "Contact no site until you know the brand" as a hard rule. |

## The bug the oracle shared

The first grading said 12/25. Two of those "passes" (dev-05, dev-25) had recommended a
refurbished screen for an SSD upgrade and for a dead hard drive. The oracle that decides
the right answer uses the same quote code as the site, so it had the same bug and agreed.

After fixing `quoteRepair`, the saved baseline run was re-graded with no model calls
(`node evals/grade.mjs evals/runs/01-baseline-dev`). The honest baseline is **10/25 (40%)**,
and every later number is measured against that.

## What this changed

- **Root cause A is a real bug customers would have hit.** Each function was correct on
  its own, so the unit tests passed. Only checking the end result against the shops' data
  showed it.
- **An oracle built on product code inherits product bugs.** The graders' own tests now
  include the case that exposed it.
- **Fix C removes a class of error instead of prompting it away.** Copying numbers is
  something code does perfectly and models do mostly.

Next: [Step 2, the dataset](02-dataset.md) · [Step 5, run and tune](05-run-and-tune.md)
