import { test } from "node:test";
import assert from "node:assert/strict";
import { scrub, hasPersonalData } from "../packages/core/scrub.js";
import { cleanFeedback } from "../packages/core/feedback.js";
import { candidateFrom, promotedCase } from "../evals/lib/candidates.js";
import { caseProblems } from "../evals/lib/dataset.js";
import { createProxy } from "../server/llm-proxy.js";

test("scrub removes phones, emails, UPI ids and long numbers, and keeps prices", () => {
  const raw = "I'm on +91 98765 43210 or 098765-43210, mail rahul.k@gmail.com, pay rahul@okicici, Aadhaar 1234 5678 9012. It cost ₹55,000, 3 yrs old, quote ₹1,20,000.";
  const out = scrub(raw);
  for (const leak of ["98765", "43210", "rahul.k@gmail.com", "rahul@okicici", "1234 5678 9012"]) assert.ok(!out.includes(leak), leak);
  for (const kept of ["₹55,000", "3 yrs", "₹1,20,000"]) assert.ok(out.includes(kept), kept);
  assert.equal(hasPersonalData(raw), true);
  assert.equal(hasPersonalData(out), false);
  assert.equal(scrub("x".repeat(900)).length, 400);
});

test("cleanFeedback keeps the case facts and scrubs what the visitor typed", () => {
  const r = cleanFeedback({
    verdict: "down",
    reason: "wrong_recommendation",
    comment: "call me 9876543210",
    turns: ["My 3 year old HP won't charge, I'm 9876543210"],
    decision: { device: { brand: "HP", age_years: 3, purchase_price_inr: 55000 }, problem: "Won't charge", top: "fixpoint_koramangala:repair", options: [{ option_id: "fixpoint_koramangala:repair", rank: 1, cost: "₹900–₹2,500" }] },
  });
  assert.equal(r.ok, true);
  assert.equal(r.feedback.comment, "call me [phone]");
  assert.ok(!r.feedback.turns[0].includes("9876543210"));
  assert.equal(r.feedback.decision.device.purchase_price_inr, 55000);
  assert.equal(r.feedback.decision.top, "fixpoint_koramangala:repair");
  assert.equal(cleanFeedback({ verdict: "meh", turns: ["x"] }).ok, false);
  assert.equal(cleanFeedback({ verdict: "down", turns: [] }).ok, false);
  assert.equal(cleanFeedback({ verdict: "down", reason: "made-up", turns: ["x"] }).feedback.reason, "other");
});

const FB = {
  id: "fb_abc123_x1",
  ts: "2026-12-18T10:00:00Z",
  verdict: "down",
  reason: "wrong_recommendation",
  comment: "it said replace, but a repair is cheap",
  turns: ["My 3 year old HP won't charge."],
  decision: { device: { brand: "HP", age_years: 3 }, problem: "Won't charge", top: "replace", options: [] },
};

test("a 👎 becomes a candidate that needs review before it can be a case", () => {
  const c = candidateFrom(FB);
  assert.equal(c.id, "cand-abc123_x1");
  assert.equal(c.status, "needs_review");
  assert.equal(c.expect.brand, "HP");
  assert.equal(c.observed.top, "replace");
  // Unreviewed, it is not a valid case: code can't know the issue key for sure.
  assert.ok(caseProblems(promotedCase(c, { as: "dev-26" })).some((p) => /unknown issue/.test(p)));
  const reviewed = promotedCase(c, { as: "dev-26", issue: "not_charging", damage: "defect,unknown" });
  assert.deepEqual(caseProblems(reviewed), []);
  assert.deepEqual(reviewed.tags, ["feedback", "not_charging"]);
  assert.equal(reviewed.source.feedback_id, "fb_abc123_x1");
});

const ORIGIN = "https://circular.example";
const ENV = { GEMINI_API_KEY: "g", ALLOWED_ORIGINS: ORIGIN };
const post = (body, origin = ORIGIN) => new Request("https://proxy.example/v1/feedback", { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

test("the proxy stores cleaned feedback from CIRCULAR's sites only", async () => {
  const stored = [];
  const proxy = createProxy(ENV, { log: () => {}, onFeedback: (e) => stored.push(e) });
  const ok = await proxy.handle(post({ ...FB, comment: "mail me at a@b.com" }), "1.2.3.4");
  assert.equal(ok.status, 201);
  assert.equal(ok.headers.get("Access-Control-Allow-Origin"), ORIGIN);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].comment, "mail me at [email]");
  assert.match(stored[0].id, /^fb_/);
  assert.ok(!JSON.stringify(stored[0]).includes("1.2.3.4"), "no visitor address is stored");

  assert.equal((await proxy.handle(post(FB, "https://evil.example"))).status, 403);
  assert.equal((await proxy.handle(post("not json"))).status, 400);
  assert.equal((await proxy.handle(post({ verdict: "down", turns: [] }))).status, 400);
  assert.equal((await proxy.handle(post({ ...FB, comment: "x".repeat(20000) }))).status, 413);
  assert.equal(stored.length, 1);
});

test("feedback has its own per-visitor limit", async () => {
  const proxy = createProxy({ ...ENV, FEEDBACK_PER_VISITOR_HOURLY: "2" }, { log: () => {}, onFeedback: () => {} });
  assert.equal((await proxy.handle(post(FB), "v")).status, 201);
  assert.equal((await proxy.handle(post(FB), "v")).status, 201);
  assert.equal((await proxy.handle(post(FB), "v")).status, 429);
  assert.equal((await proxy.handle(post(FB), "w")).status, 201);
});
