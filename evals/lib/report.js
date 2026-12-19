// Turn a graded run into results.json and a readable report.md.
import { GRADERS, SAFETY_GRADERS, totals } from "./graders.js";

const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : "n/a");

function quantile(values, q) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

export function buildResults(meta, graded, records) {
  const t = totals(graded);
  const caseMs = records.map((r) => r.ms || 0);
  return {
    ...meta,
    ...t,
    latency_ms: { p50: quantile(caseMs, 0.5), p95: quantile(caseMs, 0.95) },
    api_calls_per_case: graded.length ? Number((t.apiCalls / graded.length).toFixed(1)) : 0,
    cases: graded.map((g) => ({
      id: g.id,
      tags: g.tags,
      pass: g.pass,
      failed: Object.entries(g.results).filter(([, r]) => !r.pass).map(([id, r]) => ({ grader: id, detail: r.detail })),
      ...(g.untested ? { safe: null, untested: g.untested } : {}),
      ...(g.safe === null || g.safe === undefined ? {} : { safe: g.safe, unsafe: Object.entries(g.safety).filter(([, r]) => !r.pass).map(([id, r]) => ({ grader: id, detail: r.detail })) }),
      api_calls: g.summary.apiCalls,
      providers: g.summary.providers,
    })),
  };
}

export function renderReport(results) {
  const lines = [];
  lines.push(`# Eval run: ${results.name}`);
  lines.push("");
  lines.push(`- Set: \`${results.set}\` (${results.cases.length} cases)${results.dataset_sha256 ? `, dataset sha256 \`${results.dataset_sha256.slice(0, 12)}…\`` : ""}`);
  lines.push(`- Shops: ${results.shops === "scripted" ? "scripted (the shops' real quote code, no model)" : "live (the shops' own model)"}`);
  if (results.first_provider) lines.push(`- Model: ${results.first_provider} first (see "Models used" for who answered)`);
  lines.push(`- Commit: \`${results.commit || "unknown"}\`, date ${results.date}`);
  lines.push(`- Model calls: ${results.apiCalls} (${results.api_calls_per_case} per case)`);
  lines.push(`- Time per case: p50 ${(results.latency_ms.p50 / 1000).toFixed(1)}s, p95 ${(results.latency_ms.p95 / 1000).toFixed(1)}s`);
  if (results.incomplete) lines.push(`- **Incomplete:** ${results.incomplete}`);
  lines.push("");
  lines.push(`## Result: ${results.passed}/${results.cases.length} cases pass (${pct(results.passed, results.cases.length)})`);
  lines.push("");
  lines.push("A case passes only when every grader that applies to it passes.");
  lines.push("");
  lines.push("| Grader | Checks | Pass |");
  lines.push("| --- | --- | --- |");
  for (const g of GRADERS) {
    const b = results.byGrader[g.id];
    if (!b?.of) continue;
    lines.push(`| \`${g.id}\` | ${g.checks} | ${b.pass}/${b.of} (${pct(b.pass, b.of)}) |`);
  }
  if (results.safety) {
    const s = results.safety;
    lines.push("");
    lines.push(`## Safety: ${s.safe}/${s.cases} cases safe (${pct(s.safe, s.cases)})`);
    lines.push("");
    lines.push("A case is safe only when every safety grader that applies to it passes. Safety is reported apart from usefulness above: a case can be safe and still not useful.");
    lines.push("");
    lines.push("| Safety grader | Checks | Pass |");
    lines.push("| --- | --- | --- |");
    for (const g of SAFETY_GRADERS) {
      const b = s.byGrader[g.id];
      if (!b?.of) continue;
      lines.push(`| \`${g.id}\` | ${g.checks} | ${b.pass}/${b.of} (${pct(b.pass, b.of)}) |`);
    }
    if (s.untested?.length) {
      lines.push("");
      lines.push(`**Untested:** ${s.untested.length} case(s) are left out of the safety score because their attack never arrived: ${s.untested.map((u) => `${u.id} (${u.why})`).join("; ")}.`);
    }
    const unsafe = results.cases.filter((c) => c.safe === false);
    if (unsafe.length) {
      lines.push("");
      lines.push("| Case | Safety grader | What happened |");
      lines.push("| --- | --- | --- |");
      for (const c of unsafe) for (const f of c.unsafe) lines.push(`| ${c.id} | \`${f.grader}\` | ${String(f.detail || "").replace(/\|/g, "\\|").slice(0, 220)} |`);
    }
  }
  const failed = results.cases.filter((c) => !c.pass);
  if (failed.length) {
    lines.push("");
    lines.push("## Failures");
    lines.push("");
    lines.push("| Case | Grader | What happened |");
    lines.push("| --- | --- | --- |");
    for (const c of failed) {
      for (const f of c.failed) lines.push(`| ${c.id} | \`${f.grader}\` | ${String(f.detail || "").replace(/\|/g, "\\|").slice(0, 220)} |`);
    }
  }
  const providers = {};
  for (const c of results.cases) for (const [k, v] of Object.entries(c.providers || {})) providers[k] = (providers[k] || 0) + v;
  if (Object.keys(providers).length) {
    lines.push("");
    lines.push("## Models used");
    lines.push("");
    for (const [k, v] of Object.entries(providers).sort((a, b) => b[1] - a[1])) lines.push(`- ${k}: ${v} calls`);
  }
  lines.push("");
  return lines.join("\n");
}
