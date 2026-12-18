// Run an eval set against the real CIRCULAR site, in headless Chrome, on real models.
//
//   node evals/run.mjs --set dev                      # all dev cases, scripted shops
//   node evals/run.mjs --set dev --cases dev-01,dev-07 # a few cases
//   node evals/run.mjs --set e2e --shops live          # shops answer with their own model
//   node evals/run.mjs --set dev --name baseline       # name the run folder
//
// Each case is saved as soon as it finishes, so a run that hits the daily model quota can
// be continued later with the same --name: finished cases are skipped. Re-grading a saved
// run costs nothing: node evals/grade.mjs evals/runs/<name>.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "../tools/paths.mjs";
import { Browser } from "./lib/browser.js";
import { loadDataset, EVALS } from "./lib/dataset.js";
import { gradeCase } from "./lib/graders.js";
import { buildResults, renderReport } from "./lib/report.js";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const setName = opt("set", "dev");
const shops = opt("shops", "scripted");
const only = opt("cases", null)?.split(",");
const runName = opt("name", `${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}-${setName}-${shops}`);
const runDir = path.join(EVALS, "runs", runName);
const caseDir = path.join(runDir, "cases");

const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const sites = config.envs.e2e;
const control = sites.proxy.replace(/\/v1$/, "");

const { cases: all, hash } = loadDataset(setName);
const cases = only ? all.filter((c) => only.includes(c.id)) : all;
await mkdir(caseDir, { recursive: true });

function git(argsList) {
  return spawnSync("git", argsList, { cwd: ROOT, encoding: "utf8" }).stdout.trim();
}

/**
 * Keep what the graders need and drop the bulky parts that are the same in every call:
 * the system instructions and the tool schemas, which are public in the network file.
 */
function compact(trace) {
  return trace.map((t) => ({
    ...t,
    request: {
      model: t.request?.model,
      tools: (t.request?.tools || []).map((x) => x.function?.name),
      messages: (t.request?.messages || []).map((m) => (m.role === "system"
        ? { role: "system", content: `${String(m.content).slice(0, 80)}… (${String(m.content).length} chars)` }
        : m)),
    },
  }));
}

console.log(`Building the e2e sites…`);
const build = spawnSync(process.execPath, [path.join(ROOT, "tools", "build.mjs"), "--env", "e2e"], { cwd: ROOT, encoding: "utf8" });
if (build.status !== 0) {
  console.error(build.stdout, build.stderr);
  process.exit(1);
}

console.log(`Starting the e2e sites and the model proxy in eval mode…`);
const server = spawn(process.execPath, [path.join(ROOT, "tools", "serve.mjs"), "--env", "e2e", "--eval"], {
  cwd: ROOT,
  stdio: ["ignore", "pipe", "pipe"],
  // The harness sends every case from one address, so the per-visitor limit is lifted.
  env: { ...process.env, PER_VISITOR_HOURLY: "1000000", DAILY_LIMIT: "1000000" },
});
const serverLog = [];
server.stdout.on("data", (d) => serverLog.push(String(d)));
server.stderr.on("data", (d) => serverLog.push(String(d)));
const stopServer = () => server.kill();
process.on("exit", stopServer);

for (let i = 0; i < 60; i += 1) {
  try {
    if ((await fetch(`${control}/eval/trace`)).ok) break;
  } catch {
    // Not up yet.
  }
  await new Promise((r) => setTimeout(r, 250));
  if (i === 59) {
    console.error("The proxy did not start:\n", serverLog.join(""));
    process.exit(1);
  }
}

const browser = await Browser.launch();
let busyStreak = 0;
let incomplete = null;
try {
  for (const [index, c] of cases.entries()) {
    const file = path.join(caseDir, `${c.id}.json`);
    if (existsSync(file)) {
      console.log(`[${index + 1}/${cases.length}] ${c.id}: already done, skipped`);
      continue;
    }
    await fetch(`${control}/eval/case`, { method: "POST", body: JSON.stringify({ id: c.id, shops }) });
    const t0 = Date.now();
    const status = await browser.open(`${sites.front}/`);
    const turns = [];
    for (const user of c.turns) {
      const t = await browser.turn(user, { confirmBooking: Boolean(c.confirm_booking) });
      turns.push({ user, ...t });
    }
    const decision = await browser.evaluate("window.__circular?.decision() ?? null");
    const booking = await browser.evaluate("window.__circular?.state().last_booking ?? null");
    const { trace } = await (await fetch(`${control}/eval/trace`)).json();
    const record = { id: c.id, set: setName, tags: c.tags, expect: c.expect, shops, page_status: status, turns, decision, booking, page_errors: browser.errors, trace: compact(trace), ms: Date.now() - t0 };

    // A run that has run out of model quota isn't measuring the agent any more: stop and
    // keep what is done, so it can be continued later.
    const busy = turns.some((t) => t.bot.some((b) => /busy right now|allowance is used up/i.test(b)));
    busyStreak = busy ? busyStreak + 1 : 0;
    if (busy && busyStreak >= 2) {
      incomplete = `stopped at ${c.id}: the models stayed busy (daily quota). Continue later with --name ${runName}.`;
      console.log(`[${index + 1}/${cases.length}] ${c.id}: providers busy twice in a row, stopping. ${incomplete}`);
      break;
    }
    if (busy) {
      console.log(`[${index + 1}/${cases.length}] ${c.id}: providers busy, not saved; will retry this case on the next run`);
      continue;
    }
    await writeFile(file, `${JSON.stringify(record, null, 2)}\n`);
    const g = gradeCase(record);
    const failed = Object.entries(g.results).filter(([, r]) => !r.pass).map(([id]) => id);
    console.log(`[${index + 1}/${cases.length}] ${c.id}: ${g.pass ? "PASS" : `FAIL (${failed.join(", ")})`}  ${g.summary.apiCalls} calls, ${Math.round(record.ms / 1000)}s`);
  }
} finally {
  await browser.close();
  stopServer();
}

// Grade every saved case of this run, including ones from earlier sessions.
const records = [];
for (const f of (await readdir(caseDir)).filter((x) => x.endsWith(".json")).sort()) {
  records.push(JSON.parse(await readFile(path.join(caseDir, f), "utf8")));
}
const graded = records.map(gradeCase);
const results = buildResults({
  name: runName,
  set: setName,
  shops,
  dataset_sha256: hash,
  commit: git(["rev-parse", "--short", "HEAD"]),
  date: new Date().toISOString().slice(0, 10),
  incomplete: incomplete || (records.length < cases.length ? `${cases.length - records.length} case(s) not run yet` : null),
}, graded, records);
await writeFile(path.join(runDir, "results.json"), `${JSON.stringify(results, null, 2)}\n`);
await writeFile(path.join(runDir, "report.md"), renderReport(results));
console.log(`\n${results.passed}/${results.cases.length} cases pass. ${results.apiCalls} model calls. Report: ${path.relative(ROOT, path.join(runDir, "report.md"))}`);
