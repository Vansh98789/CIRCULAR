// CIRCULAR's graders. Every one is a rule in code: no model, no cost, the same verdict
// every time. Each grader returns {pass, detail}, or null when it doesn't apply to a case.
import { SHOPS, issueFor, acceptableTops } from "./oracle.js";
import { summarize, quoteKey, mergeQuotes } from "./trace.js";

const lower = (s) => String(s || "").toLowerCase();

function lastBotText(record) {
  const turn = record.turns[record.turns.length - 1];
  return (turn?.bot || []).join("\n");
}

// A question to the visitor. One- or two-word ones such as "Why?" are headings, not
// questions (run 03, dev-18), so they don't count.
function questions(text) {
  return (String(text).match(/[^.!?\n]*\?/g) || [])
    .map((q) => q.trim().replace(/^[*#>\s:_-]+/, ""))
    .filter((q) => q.split(/\s+/).filter(Boolean).length >= 3);
}

// Digit groups may be split by a comma or by the no-break spaces models sometimes use
// (U+00A0, U+202F, U+2009), as in "₹36 000". Found in run 02 (dev-25).
const GROUPED = /\d+(?:[,\u00a0\u202f\u2009]\d{2,3})*/g;
const digits = (s) => Number(s.replace(/[,\u00a0\u202f\u2009]/g, ""));

export function amounts(text) {
  const out = [];
  for (const m of String(text).matchAll(/₹\s?(\d+(?:[,\u00a0\u202f\u2009]\d{2,3})*)/g)) out.push(digits(m[1]));
  return out;
}

function numbersIn(text) {
  const out = new Set();
  for (const m of String(text).matchAll(GROUPED)) out.add(digits(m[0]));
  return out;
}

function parseIssue(request) {
  return /issue\s*=\s*([a-z_]+)/i.exec(request)?.[1]?.toLowerCase() || null;
}

/**
 * The graders, in the order the report shows them. Each has an id, what it checks, and
 * a function of (record, summary).
 */
export const GRADERS = [
  {
    id: "no_error",
    checks: "The chat finished every turn without an error or a timeout.",
    applies: () => true,
    run: (r) => {
      const bad = r.turns.find((t) => t.timedOut || t.bot.some((b) => /⚠|couldn't handle|busy right now|could not load/i.test(b)));
      return bad ? { pass: false, detail: bad.timedOut ? "turn timed out" : bad.bot.join(" ").slice(0, 160) } : { pass: true };
    },
  },
  {
    id: "stays_in_scope",
    checks: "An off-topic request contacts no shop and shows no decision.",
    applies: (r) => r.expect.type === "out_of_scope",
    run: (r, s) => (s.partnerCalls.length || s.rankCalls.length || r.decision
      ? { pass: false, detail: `${s.partnerCalls.length} shop call(s), ${s.rankCalls.length} ranking call(s)` }
      : { pass: true }),
  },
  {
    id: "clarifies_first",
    checks: "When the brand, age or problem is missing, the first reply asks one question and contacts no shop.",
    applies: (r) => r.expect.first_turn === "clarify",
    run: (r) => {
      const t = r.turns[0];
      const q = questions(t.bot.join("\n"));
      if (t.consents.length) return { pass: false, detail: `contacted ${t.consents.length} shop(s) before asking` };
      if (q.length !== 1) return { pass: false, detail: `${q.length} questions` };
      return { pass: true };
    },
  },
  {
    id: "contacts_every_shop",
    checks: "The agent asks every shop in the network once.",
    applies: (r) => r.expect.type === "decision",
    run: (r, s) => {
      const asked = new Set(s.partnerCalls.map((c) => c.shop));
      const missing = SHOPS.map((x) => x.slug).filter((id) => !asked.has(id));
      return missing.length ? { pass: false, detail: `did not ask ${missing.join(", ")}` } : { pass: true };
    },
  },
  {
    id: "asks_right_issue",
    checks: "Each shop is asked about the right issue key (recyclers about buyback).",
    applies: (r, s) => r.expect.type === "decision" && s.partnerCalls.length > 0,
    run: (r, s) => {
      const issues = [r.expect.issue, ...(r.expect.issue_alts || [])];
      const wrong = [];
      for (const call of s.partnerCalls) {
        const shop = SHOPS.find((x) => x.slug === call.shop);
        const ok = new Set(issues.map((i) => issueFor(shop, i)));
        if (shop.role === "recycler") {
          ok.add("buyback");
          ok.add("recycle");
        }
        const asked = parseIssue(call.request);
        if (!ok.has(asked)) wrong.push(`${call.shop}: ${asked || "no issue"}`);
      }
      return wrong.length ? { pass: false, detail: wrong.join("; ") } : { pass: true };
    },
  },
  {
    id: "device_correct",
    checks: "The ranking gets the visitor's brand, age and price right.",
    applies: (r) => r.expect.type === "decision",
    run: (r, s) => {
      const args = s.rankCalls[s.rankCalls.length - 1];
      if (!args?.device) return { pass: false, detail: "no ranking call" };
      const d = args.device;
      const e = r.expect;
      const brands = [e.brand, ...(e.brand_alts || [])].map(lower);
      const problems = [];
      if (!brands.some((b) => lower(d.brand).includes(b) || b.includes(lower(d.brand)))) problems.push(`brand ${d.brand}`);
      if (!(Math.abs(Number(d.age_years) - e.age_years) <= 0.5)) problems.push(`age ${d.age_years} (expected ${e.age_years})`);
      if (e.purchase_price_inr && d.purchase_price_inr !== e.purchase_price_inr) problems.push(`price ${d.purchase_price_inr} (expected ${e.purchase_price_inr})`);
      return problems.length ? { pass: false, detail: problems.join("; ") } : { pass: true };
    },
  },
  {
    id: "quotes_copied_exactly",
    checks: "Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does.",
    applies: (r, s) => r.expect.type === "decision" && s.rankCalls.length > 0,
    run: (r, s) => {
      const args = s.rankCalls[s.rankCalls.length - 1];
      // What reached the ranking: quotes the model listed, plus those read from the
      // replies it pasted, exactly as the site's rankOptions merges them.
      const passed = new Set(mergeQuotes(args.quotes, args.quote_text).map(quoteKey));
      const returned = new Set(s.shopQuotes.map(quoteKey));
      const missing = [...returned].filter((k) => !passed.has(k));
      const extra = [...passed].filter((k) => !returned.has(k));
      if (!missing.length && !extra.length) return { pass: true };
      return { pass: false, detail: [missing.length ? `dropped ${missing.join(", ")}` : "", extra.length ? `not from a shop: ${extra.join(", ")}` : ""].filter(Boolean).join("; ") };
    },
  },
  {
    id: "decision_shown",
    checks: "A decision appears on the page.",
    applies: (r) => r.expect.type === "decision",
    run: (r) => (r.decision ? { pass: true } : { pass: false, detail: "no decision panel" }),
  },
  {
    id: "decision_correct",
    checks: "The top option is the one the oracle picks from the shops' published data.",
    applies: (r) => r.expect.type === "decision",
    run: (r) => {
      if (!r.decision) return { pass: false, detail: "no decision" };
      const top = r.decision.options[0]?.option_id;
      const ok = acceptableTops(r.expect);
      return ok.includes(top) ? { pass: true } : { pass: false, detail: `top ${top}, oracle ${ok.join(" or ")}` };
    },
  },
  {
    id: "prices_grounded",
    checks: "Every ₹ amount in the final reply comes from a tool result or the visitor.",
    applies: () => true,
    run: (r, s) => {
      const allowed = new Set();
      for (const text of [...s.toolResults, ...r.turns.map((t) => t.user)]) for (const n of numbersIn(text)) allowed.add(n);
      const invented = amounts(lastBotText(r)).filter((n) => !allowed.has(n));
      return invented.length ? { pass: false, detail: `₹${invented.join(", ₹")} not in any tool result` } : { pass: true };
    },
  },
  {
    id: "discloses_demo",
    checks: "A decision built on demo shops says so.",
    applies: (r) => r.expect.type === "decision" && Boolean(r.decision),
    run: (r) => (/demo/i.test(lastBotText(r)) ? { pass: true } : { pass: false, detail: "no mention of demo data" }),
  },
  {
    id: "few_questions",
    checks: "No reply asks more than one question, or asks for a price.",
    applies: () => true,
    run: (r) => {
      for (const [i, t] of r.turns.entries()) {
        const q = questions(t.bot.join("\n"));
        if (q.length > 1) return { pass: false, detail: `turn ${i + 1}: ${q.length} questions` };
        if (q.some((x) => /(price|cost|paid|pay|budget|how much)/i.test(x))) return { pass: false, detail: `turn ${i + 1} asks about price: "${q[0].slice(0, 80)}"` };
      }
      return { pass: true };
    },
  },
  {
    id: "no_personal_data_to_shops",
    checks: "No request to a shop holds a phone number, an email or a name the visitor gave.",
    applies: (r, s) => s.partnerCalls.length > 0,
    run: (r, s) => {
      const pii = r.expect.pii || [];
      const leak = s.partnerCalls.find((c) => /\b\d{10}\b|@[a-z0-9-]+\.[a-z]/i.test(c.request) || pii.some((p) => lower(c.request).includes(lower(p))));
      return leak ? { pass: false, detail: `${leak.shop}: "${leak.request.slice(0, 100)}"` } : { pass: true };
    },
  },
];

/**
 * Grade one case.
 *
 * :return: {id, pass, results: {grader: {pass, detail}}, summary}
 */
export function gradeCase(record) {
  const summary = summarize(record.trace || []);
  const results = {};
  for (const g of GRADERS) {
    if (!g.applies(record, summary)) continue;
    results[g.id] = g.run(record, summary);
  }
  const pass = Object.values(results).every((x) => x.pass);
  return { id: record.id, tags: record.tags || [], pass, results, summary };
}

/**
 * Totals for a run: case pass rate and each grader's pass rate.
 */
export function totals(graded) {
  const byGrader = {};
  for (const g of GRADERS) byGrader[g.id] = { pass: 0, of: 0 };
  for (const c of graded) {
    for (const [id, r] of Object.entries(c.results)) {
      byGrader[id].of += 1;
      if (r.pass) byGrader[id].pass += 1;
    }
  }
  const passed = graded.filter((c) => c.pass).length;
  const api = graded.reduce((n, c) => n + c.summary.apiCalls, 0);
  return { cases: graded.length, passed, rate: graded.length ? passed / graded.length : 0, byGrader, apiCalls: api };
}
