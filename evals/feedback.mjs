// Turn visitors' 👎 feedback into eval cases.
//
//   node evals/feedback.mjs [log.jsonl ...]       # new 👎 reports become candidates
//   node evals/feedback.mjs --list                # show candidates and their status
//   node evals/feedback.mjs --promote cand-x --as dev-26 --issue screen --damage accidental
//
// A candidate is a draft case: the visitor's (already scrubbed) messages and the facts
// the page knew. A person reads it, fills in what code can't know (the right issue key and
// a fair damage type) and promotes it. Promoted cases join the dev set, never the frozen
// test set, and are validated like every other case. Logs default to dist/feedback/*.jsonl.
import { existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "../tools/paths.mjs";
import { caseProblems, datasetFile, loadDataset } from "./lib/dataset.js";
import { hasPersonalData } from "../packages/core/scrub.js";
import { candidateFrom, promotedCase } from "./lib/candidates.js";

// CIRCULAR_CANDIDATES lets a self-test use its own file, so test feedback never becomes a case.
const CANDIDATES = process.env.CIRCULAR_CANDIDATES || path.join(ROOT, "evals", "feedback", "candidates.jsonl");
const args = process.argv.slice(2);
const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : null);

function readJsonl(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
}

function writeJsonl(file, rows) {
  writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""));
}

const candidates = readJsonl(CANDIDATES);

if (args.includes("--list")) {
  if (!candidates.length) console.log("No candidates yet.");
  for (const c of candidates) console.log(`${c.id}  ${c.status.padEnd(13)} ${c.source.reason || ""}  "${c.turns[0]?.slice(0, 70)}"  top=${c.observed.top}`);
  process.exit(0);
}

if (opt("promote")) {
  const id = opt("promote");
  const as = opt("as");
  const c = candidates.find((x) => x.id === id);
  if (!c) {
    console.error(`No candidate ${id}. Run with --list.`);
    process.exit(1);
  }
  if (c.status === "promoted") {
    console.error(`${id} is already promoted as ${c.promoted_as}.`);
    process.exit(1);
  }
  if (!as || !/^dev-[0-9a-z-]+$/.test(as)) {
    console.error("Give the new case id with --as dev-NN. Promoted cases join the dev set only: the test set is frozen.");
    process.exit(1);
  }
  const promoted = promotedCase(c, { as, issue: opt("issue"), damage: opt("damage"), brand: opt("brand"), age: opt("age") });
  const problems = caseProblems(promoted);
  if (loadDataset("dev").cases.some((x) => x.id === as)) problems.push(`dev already has ${as}`);
  if (c.turns.some(hasPersonalData)) problems.push("the messages still hold personal details; edit the candidate first");
  if (problems.length) {
    console.error(`Can't promote ${id}: ${problems.join("; ")}.`);
    process.exit(1);
  }
  if (args.includes("--dry-run")) {
    console.log(`Would add to dev: ${JSON.stringify(promoted)}`);
    process.exit(0);
  }
  appendFileSync(datasetFile("dev"), `${JSON.stringify(promoted)}\n`);
  c.status = "promoted";
  c.promoted_as = as;
  writeJsonl(CANDIDATES, candidates);
  console.log(`Promoted ${id} to dev as ${as}. Run it with: node evals/run.mjs --set dev --cases ${as}`);
  process.exit(0);
}

// Default: collect new 👎 reports.
const logs = args.filter((a) => !a.startsWith("--"));
const files = logs.length ? logs : (existsSync(path.join(ROOT, "dist", "feedback"))
  ? readdirSync(path.join(ROOT, "dist", "feedback")).filter((f) => f.endsWith(".jsonl")).map((f) => path.join(ROOT, "dist", "feedback", f))
  : []);
const known = new Set(candidates.map((c) => c.source.feedback_id));
let up = 0;
let down = 0;
let added = 0;
for (const file of files) {
  for (const fb of readJsonl(file)) {
    if (fb.verdict === "up") up += 1;
    if (fb.verdict !== "down") continue;
    down += 1;
    if (known.has(fb.id)) continue;
    candidates.push(candidateFrom(fb));
    known.add(fb.id);
    added += 1;
  }
}
writeJsonl(CANDIDATES, candidates);
console.log(`Read ${files.length} log(s): ${up} 👍, ${down} 👎. ${added} new candidate(s); ${candidates.filter((c) => c.status === "needs_review").length} waiting for review in ${path.relative(ROOT, CANDIDATES).split(path.sep).join("/")}.`);
