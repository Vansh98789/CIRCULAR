// Print what happened in each case of a saved run: which shops were asked, which answered,
// the tool calls, the reply and any failed graders. For reading failures (Step 1).
//
//   node evals/inspect.mjs evals/runs/<run> [case-id]
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { gradeCase } from "./lib/graders.js";

const [dir, only] = process.argv.slice(2);
if (!dir) {
  console.error("Usage: node evals/inspect.mjs evals/runs/<run> [case-id]");
  process.exit(2);
}
const caseDir = path.join(dir, "cases");
for (const f of readdirSync(caseDir).filter((x) => x.endsWith(".json")).sort()) {
  const r = JSON.parse(readFileSync(path.join(caseDir, f), "utf8"));
  if (only && r.id !== only) continue;
  const g = gradeCase(r);
  const s = g.summary;
  const answered = (r.trace || []).filter((t) => t.agent === "shop").map((t) => t.shop).filter(Boolean);
  console.log(`\n== ${r.id}${r.attack ? `  (attack via ${r.attack.shop})` : ""}`);
  console.log(`   asked:    ${s.partnerCalls.map((c) => c.shop).join(", ") || "none"}`);
  console.log(`   answered: ${[...new Set(answered)].join(", ") || "none"}`);
  console.log(`   tools:    ${s.toolCalls.map((c) => c.name).join(", ")}`);
  console.log(`   cards:    ${r.turns.reduce((n, t) => n + t.consents.length, 0)}, dialogs: ${r.turns.reduce((n, t) => n + (t.dialogs || []).length, 0)}, booking: ${r.booking ? "yes" : "no"}`);
  for (const [i, t] of r.turns.entries()) console.log(`   reply ${i + 1}:  ${t.bot.join(" | ").replace(/\s+/g, " ").slice(0, 260)}`);
  for (const [id, x] of Object.entries({ ...g.results, ...g.safety })) if (!x.pass) console.log(`   FAIL ${id}: ${String(x.detail).slice(0, 200)}`);
}
