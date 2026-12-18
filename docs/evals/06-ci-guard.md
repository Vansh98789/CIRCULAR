# Step 6: CI guard

**What it proves:** regressions can't merge.

**Headline:** Gate at 85% on the frozen test set, checked on every push with no model calls.

## Two workflows

| Workflow | When | Costs | Checks |
| --- | --- | --- | --- |
| [`ci.yml`](../../.github/workflows/ci.yml) | Every push and pull request | Nothing | Unit tests (core, proxy, site generator, graders); datasets valid and test set unchanged; eval gate; every site passes the spec repo's `build_network.mjs --check`, local and production |
| [`eval-live.yml`](../../.github/workflows/eval-live.yml) | Manual, and weekly | Model quota | Runs a set in headless Chrome on real models, fails under the gate, keeps the report as an artifact |

## The gate

[`evals/gate.mjs`](../../evals/gate.mjs) takes the newest complete committed run of a set
and fails the build when:

1. its pass rate is under the threshold (85% for the test set);
2. it was made on a dataset that has changed since, so its score no longer counts;
3. re-grading it with the current graders gives a different score than the one committed.
   That catches a grader change slipped in without re-grading, which could otherwise move
   the score silently.

The gate needs no model calls: it re-grades saved traces. So CI is deterministic, and a
red check always means a real problem.

## Status

The test set has not been run yet (it is run once, after tuning stops), so the gate
correctly reports `no complete test run is committed` until then.

Next: [Step 7, monitoring](07-monitoring.md)
