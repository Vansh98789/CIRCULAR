// Lists the slowest model calls of a saved eval run with the model that answered, and
// median latency per model. Usage: node tools/slow-calls.mjs evals/runs/04-tuned-dev [n]
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const n = Number(process.argv[3] || 8);
const calls = [];
for (const f of readdirSync(path.join(dir, "cases")).filter((x) => x.endsWith(".json"))) {
  const record = JSON.parse(readFileSync(path.join(dir, "cases", f), "utf8"));
  for (const t of record.trace || []) {
    if (t.provider === "scripted" || t.status !== 200) continue;
    calls.push({ case: record.id, ms: t.ms, model: `${t.provider}:${t.model}` });
  }
}
calls.sort((a, b) => b.ms - a.ms);
for (const c of calls.slice(0, n)) console.log(`${c.ms} ms  ${c.model}  ${c.case}`);
const byModel = {};
for (const c of calls) (byModel[c.model] ??= []).push(c.ms);
for (const [m, v] of Object.entries(byModel)) {
  v.sort((a, b) => a - b);
  console.log(`${m}: ${v.length} calls, p50 ${v[Math.floor(v.length / 2)]} ms`);
}
