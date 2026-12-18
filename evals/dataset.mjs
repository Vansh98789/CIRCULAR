// Check the eval datasets, and freeze or verify the test set.
//
//   node evals/dataset.mjs              # check every dataset, verify frozen ones, print the mix
//   node evals/dataset.mjs --lock test  # freeze a dataset (only when you mean to change it)
import { writeFileSync, readdirSync } from "node:fs";
import { DATASETS, loadDataset, lockFile, readLock } from "./lib/dataset.js";

const args = process.argv.slice(2);
if (args[0] === "--lock") {
  const name = args[1];
  const { cases, hash } = loadDataset(name);
  writeFileSync(lockFile(name), `${JSON.stringify({ dataset: `${name}.jsonl`, cases: cases.length, sha256: hash, frozen: new Date().toISOString().slice(0, 10) }, null, 2)}\n`);
  console.log(`Froze ${name}: ${cases.length} cases, sha256 ${hash.slice(0, 16)}…`);
  process.exit(0);
}

let failed = false;
for (const file of readdirSync(DATASETS).filter((f) => f.endsWith(".jsonl")).sort()) {
  const name = file.replace(/\.jsonl$/, "");
  let data;
  try {
    data = loadDataset(name);
  } catch (error) {
    console.log(`FAIL ${name}: ${error.message}`);
    failed = true;
    continue;
  }
  const lock = readLock(name);
  let frozen = "not frozen";
  if (lock) {
    if (lock.sha256 === data.hash) {
      frozen = `frozen ${lock.frozen}, unchanged`;
    } else {
      frozen = "FROZEN BUT CHANGED";
      failed = true;
    }
  }
  const mix = {};
  for (const c of data.cases) for (const t of c.tags || []) mix[t] = (mix[t] || 0) + 1;
  const types = {};
  for (const c of data.cases) types[c.expect.type] = (types[c.expect.type] || 0) + 1;
  console.log(`${frozen.startsWith("FROZEN") ? "FAIL" : "PASS"} ${name}: ${data.cases.length} cases (${Object.entries(types).map(([k, v]) => `${v} ${k}`).join(", ")}), ${frozen}`);
  console.log(`     tags: ${Object.entries(mix).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
}
if (failed) {
  console.log("\nA frozen dataset changed. Its scores are no longer comparable. Revert it, or re-freeze it on purpose with --lock and say why in evals/CHANGELOG.md.");
}
process.exit(failed ? 1 : 0);
