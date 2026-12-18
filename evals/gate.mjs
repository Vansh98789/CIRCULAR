// The CI gate. Re-grades the newest complete run of a set with the current graders (no
// model calls) and fails when its pass rate is under the threshold, when the run was made
// on a dataset that has since changed, or when re-grading changes the committed score
// (a grader changed without the run being re-graded and committed).
//
//   node evals/gate.mjs --set test --min 0.85
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { EVALS, loadDataset } from "./lib/dataset.js";
import { gradeCase, totals } from "./lib/graders.js";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const set = opt("set", "test");
const min = Number(opt("min", "0.85"));
const runsDir = path.join(EVALS, "runs");

const { hash } = loadDataset(set);
const runs = existsSync(runsDir)
  ? readdirSync(runsDir).filter((d) => existsSync(path.join(runsDir, d, "results.json"))).sort()
  : [];
const complete = runs
  .map((d) => ({ dir: d, results: JSON.parse(readFileSync(path.join(runsDir, d, "results.json"), "utf8")) }))
  .filter((r) => r.results.set === set && !r.results.incomplete);
const latest = complete[complete.length - 1];
if (!latest) {
  console.log(`FAIL: no complete ${set} run is committed. Run node evals/run.mjs --set ${set} and commit evals/runs/<name>.`);
  process.exit(1);
}

const problems = [];
if (latest.results.dataset_sha256 && latest.results.dataset_sha256 !== hash) {
  problems.push(`run ${latest.dir} was made on an older ${set}.jsonl (sha256 ${latest.results.dataset_sha256.slice(0, 12)}…, now ${hash.slice(0, 12)}…). Run the set again.`);
}
const caseDir = path.join(runsDir, latest.dir, "cases");
const graded = readdirSync(caseDir).filter((f) => f.endsWith(".json")).sort()
  .map((f) => gradeCase(JSON.parse(readFileSync(path.join(caseDir, f), "utf8"))));
const now = totals(graded);
if (now.passed !== latest.results.passed) {
  problems.push(`re-grading ${latest.dir} gives ${now.passed}/${now.cases}, but ${latest.results.passed}/${latest.results.cases.length} is committed. A grader changed: run node evals/grade.mjs evals/runs/${latest.dir} and commit the result.`);
}
if (now.rate < min) {
  problems.push(`${set} pass rate ${(100 * now.rate).toFixed(0)}% is under the gate of ${(100 * min).toFixed(0)}%.`);
}
console.log(`${set}: ${now.passed}/${now.cases} (${(100 * now.rate).toFixed(0)}%) in ${latest.dir}, gate ${(100 * min).toFixed(0)}%`);
for (const p of problems) console.log(`FAIL: ${p}`);
if (!problems.length) console.log("PASS");
process.exit(problems.length ? 1 : 0);
