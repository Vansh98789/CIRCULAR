// Prints the key facts of each saved eval run (pass rate, failures, per-grader counts),
// so the docs quote measured numbers. Usage: node tools/run-facts.mjs [--graders]
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const root = "evals/runs";
const showGraders = process.argv.includes("--graders");
for (const name of readdirSync(root)) {
  const file = join(root, name, "results.json");
  if (!existsSync(file)) continue;
  const data = JSON.parse(readFileSync(file, "utf8"));
  const cases = data.cases || [];
  const failed = cases.filter((c) => c.pass === false).map((c) => c.id);
  console.log(`${name}: passed ${data.passed}/${cases.length}, calls ${data.apiCalls}, calls/case ${JSON.stringify(data.api_calls_per_case)}, latency ${JSON.stringify(data.latency_ms)}`);
  console.log(`  failed [${failed.join(", ")}]`);
  if (data.safety) console.log(`  safety ${JSON.stringify(data.safety)}`);
  if (showGraders) console.log(`  byGrader ${JSON.stringify(data.byGrader)}`);
}
