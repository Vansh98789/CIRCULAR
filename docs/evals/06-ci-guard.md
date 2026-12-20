# Step 6: CI guard

**What it proves:** regressions can't merge.

## At a glance

| | |
| --- | --- |
| Gate | **85%** pass rate on the frozen test set: at least 22 of 25 cases |
| Runs on | Every push to `main` and every pull request |
| Model calls, secrets | 0 and 0: CI re-grades committed traces, so it is deterministic |
| What a push must pass | 83 unit tests, 4 dataset files valid, test-set hash unchanged, the eval gate, and all 5 sites through the spec's `build_network.mjs --check` in 2 environments (local and production) |
| Ways the gate fails | 3: score under 85%, run made on a changed dataset, or re-grading gives a different score than committed |
| Current state | **Passing**: `test: 22/25 (88%) in 08-test-gemini, gate 85%` |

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

The test set was run once, after tuning stopped, as `08-test-gemini`: 22/25 (88%), which
is exactly the lowest score the gate accepts (no spare case). Until that run was committed the gate correctly reported
`no complete test run is committed`: a gate that passed with no evidence would be worse
than a red check.

## Why 85%

At 25 cases the gate needs 22 passes (21/25 is 84%, under the line), so it allows 3
failures. The tuned dev runs scored 22/25 and 21/25 ([Step 5](05-run-and-tune.md)), so
the gate sits right at what the agent does on a good day. That is deliberate: it is
strict enough that a change breaking one behaviour across a few cases fails, and the
cost is that one noisy run can fail too. A noisy failure is answered with a new committed
run, not by lowering the bar.

Next: [Step 7, monitoring](07-monitoring.md)
