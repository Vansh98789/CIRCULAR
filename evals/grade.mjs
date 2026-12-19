// Re-grade a saved run with the current graders. No model calls, so it costs nothing.
//
//   node evals/grade.mjs evals/runs/<name>
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gradeCase } from "./lib/graders.js";
import { buildResults, renderReport } from "./lib/report.js";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: node evals/grade.mjs evals/runs/<name>");
  process.exit(2);
}
const old = JSON.parse(await readFile(path.join(dir, "results.json"), "utf8").catch(() => "{}"));
const caseDir = path.join(dir, "cases");
const records = [];
for (const f of (await readdir(caseDir)).filter((x) => x.endsWith(".json")).sort()) {
  records.push(JSON.parse(await readFile(path.join(caseDir, f), "utf8")));
}
const graded = records.map(gradeCase);
const results = buildResults({
  name: old.name || path.basename(dir),
  set: old.set || records[0]?.set,
  shops: old.shops || records[0]?.shops,
  dataset_sha256: old.dataset_sha256,
  commit: old.commit,
  date: old.date,
  incomplete: process.argv.includes("--incomplete") ? process.argv[process.argv.indexOf("--incomplete") + 1] : old.incomplete,
  regraded: new Date().toISOString().slice(0, 10),
}, graded, records);
await writeFile(path.join(dir, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
await writeFile(path.join(dir, "report.md"), renderReport(results));
console.log(`${results.passed}/${results.cases.length} cases pass (re-graded, 0 model calls).`);
for (const c of results.cases.filter((x) => !x.pass)) console.log(`  ${c.id}: ${c.failed.map((f) => `${f.grader} (${f.detail})`).join("; ")}`);
