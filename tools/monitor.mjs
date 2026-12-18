// Summarize how CIRCULAR's model calls behave: latency, tokens, which models answered,
// fallbacks and failures. Reads the proxy's request log, or a saved eval run.
//
//   node tools/monitor.mjs                                 # dist/monitor/requests-local.jsonl
//   node tools/monitor.mjs dist/monitor/requests-e2e.jsonl
//   node tools/monitor.mjs evals/runs/04-tuned-dev          # an eval run's traces
//   node tools/monitor.mjs evals/runs/04-tuned-dev --md docs/evals/monitor.md
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./paths.mjs";

const args = process.argv.slice(2);
const target = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--md") || path.join(ROOT, "dist", "monitor", "requests-local.jsonl");
const mdOut = args.includes("--md") ? args[args.indexOf("--md") + 1] : null;

function quantile(values, q) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

function usageFromSse(raw) {
  for (const line of String(raw || "").split("\n").reverse()) {
    if (!line.startsWith("data: {")) continue;
    try {
      const u = JSON.parse(line.slice(6)).usage;
      if (u) return { prompt: u.prompt_tokens ?? null, completion: u.completion_tokens ?? null, total: u.total_tokens ?? null };
    } catch {
      // Not JSON.
    }
  }
  return null;
}

/**
 * Read requests: proxy log lines, or one entry per model call in an eval run.
 */
function readRequests() {
  if (existsSync(path.join(target, "cases"))) {
    const out = [];
    for (const f of readdirSync(path.join(target, "cases")).filter((x) => x.endsWith(".json")).sort()) {
      const record = JSON.parse(readFileSync(path.join(target, "cases", f), "utf8"));
      for (const t of record.trace || []) {
        if (t.provider === "scripted") continue;
        out.push({ case: record.id, agent: t.agent, status: t.status, ms: t.ms, provider: t.provider, model: t.model, tokens: usageFromSse(t.response), fallbacks: null });
      }
    }
    return out;
  }
  if (!existsSync(target)) {
    console.error(`No log at ${target}. Run the sites (npm run serve) and use the chat first.`);
    process.exit(1);
  }
  return readFileSync(target, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const requests = readRequests();
const ok = requests.filter((r) => r.status === 200);
const ms = ok.map((r) => r.ms).filter(Number.isFinite);
const totals = ok.map((r) => r.tokens?.total).filter(Number.isFinite);
const prompts = ok.map((r) => r.tokens?.prompt).filter(Number.isFinite);
const byModel = {};
for (const r of ok) byModel[`${r.provider}:${r.model}`] = (byModel[`${r.provider}:${r.model}`] || 0) + 1;
const withFallbackInfo = requests.filter((r) => Number.isFinite(r.fallbacks));
const fellBack = withFallbackInfo.filter((r) => r.fallbacks > 0).length;
const statuses = {};
for (const r of requests) statuses[r.status] = (statuses[r.status] || 0) + 1;
const perCase = {};
for (const r of ok) {
  if (!r.case) continue;
  perCase[r.case] ??= { calls: 0, tokens: 0, ms: 0 };
  perCase[r.case].calls += 1;
  perCase[r.case].tokens += r.tokens?.total || 0;
  perCase[r.case].ms += r.ms || 0;
}
const cases = Object.values(perCase);
const caseTokens = cases.map((c) => c.tokens).filter((n) => n > 0);

const fmt = (n, unit = "") => (n === null || n === undefined || Number.isNaN(n) ? "n/a" : `${Math.round(n).toLocaleString("en-IN")}${unit}`);
const lines = [
  `# Model call monitor: ${path.relative(ROOT, target).split(path.sep).join("/")}`,
  "",
  "| Metric | Value |",
  "| --- | --- |",
  `| Requests | ${requests.length} (${Object.entries(statuses).map(([s, n]) => `${n} × ${s}`).join(", ")}) |`,
  `| Success rate | ${requests.length ? `${Math.round((100 * ok.length) / requests.length)}%` : "n/a"} |`,
  `| Latency per call | p50 ${fmt(quantile(ms, 0.5), " ms")}, p95 ${fmt(quantile(ms, 0.95), " ms")}, max ${fmt(Math.max(...ms), " ms")} |`,
  `| Tokens per call | p50 ${fmt(quantile(totals, 0.5))}, p95 ${fmt(quantile(totals, 0.95))} (prompt p50 ${fmt(quantile(prompts, 0.5))}) |`,
  cases.length ? `| Per conversation | ${fmt(cases.reduce((n, c) => n + c.calls, 0) / cases.length)} calls, ${fmt(caseTokens.length ? caseTokens.reduce((a, b) => a + b, 0) / caseTokens.length : null)} tokens, ${fmt(cases.reduce((n, c) => n + c.ms, 0) / cases.length / 1000, " s")} of model time (mean of ${cases.length}) |` : null,
  withFallbackInfo.length ? `| Needed a fallback | ${fellBack} of ${withFallbackInfo.length} (${Math.round((100 * fellBack) / withFallbackInfo.length)}%) |` : null,
  "",
  "## Who answered",
  "",
  ...Object.entries(byModel).sort((a, b) => b[1] - a[1]).map(([k, v]) => `- ${k}: ${v} (${Math.round((100 * v) / ok.length)}%)`),
  "",
].filter((l) => l !== null);
const report = lines.join("\n");
console.log(report);
if (mdOut) writeFileSync(mdOut, `${report}\n`);
