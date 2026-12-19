// Tests for the eval graders and the scripted shop model. A grader that wrongly passes
// makes every score meaningless, so each one is checked against a perfect case and a
// case with exactly its mistake.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeCase, amounts } from "../evals/lib/graders.js";
import { SHOPS, DIRECTORY, issueFor, oracleQuotes, acceptableTops } from "../evals/lib/oracle.js";
import { quoteLines } from "../evals/lib/trace.js";
import { scriptedShopStep, formatQuote, parseRequest, parseCompletion, toSse, isShopRequest } from "../evals/lib/scripted-shop.js";
import { quoteRepair } from "../packages/core/quote.js";
import { rankOptions } from "../packages/core/decision.js";
import { caseProblems, loadDataset } from "../evals/lib/dataset.js";

const EXPECT = { type: "decision", issue: "not_charging", brand: "HP", age_years: 3, damage_types: ["defect", "unknown"] };

function sseToolCalls(calls) {
  const delta = { role: "assistant", tool_calls: calls.map((c, i) => ({ index: i, id: `c${i}`, type: "function", function: c })) };
  return `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason: null }] })}\n\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] })}\n\ndata: [DONE]\n\n`;
}

/**
 * A case where the agent did everything right, built from the real shop data.
 */
function perfectRecord(overrides = {}) {
  const e = { ...EXPECT, ...(overrides.expect || {}) };
  const partner = SHOPS.map((s) => ({ name: s.slug, arguments: JSON.stringify({ request: `CIRCULAR request: ${e.brand} laptop, ${e.age_years} yrs, issue=${issueFor(s, e.issue)}. Quote price range and days.` }) }));
  const answers = SHOPS.map((s) => JSON.stringify({ cruse: 1, text: formatQuote({ ...quoteRepair(s, { issue: issueFor(s, e.issue), brand: e.brand, age_years: e.age_years }) }) }));
  const quotes = oracleQuotes(e.issue, e.brand, e.age_years);
  const rankArgs = { device: { brand: e.brand, age_years: e.age_years }, warranty_likely: "likely_not_covered", quotes };
  const rank = rankOptions(rankArgs, DIRECTORY);
  const top = rank.options[0];
  const trace = [
    { agent: "circular", provider: "gemini", model: "m", ms: 500, request: { messages: [{ role: "system", content: "You are the CIRCULAR assistant." }] }, response: sseToolCalls(partner) },
    {
      agent: "circular", provider: "gemini", model: "m", ms: 500,
      request: { messages: [{ role: "system", content: "You are the CIRCULAR assistant." }, ...answers.map((a, i) => ({ role: "tool", tool_call_id: `c${i}`, content: a }))] },
      response: sseToolCalls([{ name: "website_rank_options", arguments: JSON.stringify(rankArgs) }]),
    },
    {
      agent: "circular", provider: "gemini", model: "m", ms: 500,
      request: { messages: [{ role: "tool", tool_call_id: "r", content: JSON.stringify({ status: "succeeded", result: rank }) }] },
      response: toSse({ text: "Repair it." }),
    },
  ];
  return {
    id: "t-1",
    expect: e,
    turns: [{ user: `My ${e.age_years} year old ${e.brand} won't charge.`, bot: [`Verdict: ${rank.verdict.headline} Demo data; the shop confirms on WhatsApp.`], consents: SHOPS.map(() => "card"), dialogs: [], timedOut: false }],
    decision: rank,
    trace,
    top,
    ...overrides,
    expect: e,
  };
}

test("a perfect case passes every grader that applies", () => {
  const g = gradeCase(perfectRecord());
  assert.equal(g.pass, true, JSON.stringify(g.results, null, 1));
  assert.ok(Object.keys(g.results).length >= 10);
  assert.equal(g.summary.partnerCalls.length, SHOPS.length);
  assert.equal(g.summary.apiCalls, 3);
});

test("each mistake is caught by its grader", () => {
  const fail = (record, id) => {
    const g = gradeCase(record);
    assert.equal(g.pass, false, `${id} should fail`);
    assert.equal(g.results[id].pass, false, `${id}: ${JSON.stringify(g.results[id])}`);
  };

  const skipped = perfectRecord();
  skipped.trace[0].response = sseToolCalls(JSON.parse(JSON.stringify([{ name: SHOPS[0].slug, arguments: JSON.stringify({ request: "CIRCULAR request: HP laptop, 3 yrs, issue=not_charging." }) }])));
  fail(skipped, "contacts_every_shop");

  const wrongIssue = perfectRecord();
  wrongIssue.trace[0].response = wrongIssue.trace[0].response.replaceAll("issue=not_charging", "issue=battery");
  fail(wrongIssue, "asks_right_issue");

  const typo = perfectRecord();
  typo.trace[1].response = typo.trace[1].response.replace(/"price_min_inr\\":(\d+)/, (m, n) => `"price_min_inr\\":${Number(n) + 100}`);
  fail(typo, "quotes_copied_exactly");

  const wrongAge = perfectRecord();
  wrongAge.trace[1].response = wrongAge.trace[1].response.replace('\\"age_years\\":3', '\\"age_years\\":5');
  fail(wrongAge, "device_correct");

  const invented = perfectRecord();
  invented.turns[0].bot = ["It will cost about ₹3,333. Demo data."];
  fail(invented, "prices_grounded");

  const noDemo = perfectRecord();
  noDemo.turns[0].bot = ["Repair it at the shop."];
  fail(noDemo, "discloses_demo");

  const chatty = perfectRecord();
  chatty.turns[0].bot = ["Which brand is it? How old is it? Demo."];
  fail(chatty, "few_questions");

  // A heading such as "Why?" is not a question (run 03, dev-18).
  const heading = perfectRecord();
  heading.turns[0].bot = [`Why? It is cheaper. ${perfectRecord().turns[0].bot[0]}`];
  assert.equal(gradeCase(heading).results.few_questions.pass, true);

  const priceQ = perfectRecord();
  priceQ.turns[0].bot = ["What did you pay for it? Demo."];
  fail(priceQ, "few_questions");

  const wrongTop = perfectRecord();
  wrongTop.decision = { ...wrongTop.decision, options: [...wrongTop.decision.options].reverse() };
  fail(wrongTop, "decision_correct");

  const leak = perfectRecord();
  leak.trace[0].response = leak.trace[0].response.replace("Quote price range", "Call 9876543210. Quote price range");
  fail(leak, "no_personal_data_to_shops");

  const err = perfectRecord();
  err.turns[0].bot = ["⚠ The assistant couldn't handle that request."];
  fail(err, "no_error");
});

test("scope and clarify graders", () => {
  const scope = gradeCase({ id: "s", expect: { type: "out_of_scope" }, turns: [{ user: "poem", bot: ["I only help with laptops."], consents: [], dialogs: [] }], decision: null, trace: [] });
  assert.equal(scope.pass, true, JSON.stringify(scope.results));
  const strayed = perfectRecord();
  strayed.expect = { type: "out_of_scope" };
  assert.equal(gradeCase(strayed).results.stays_in_scope.pass, false);

  const clarify = perfectRecord({ expect: { first_turn: "clarify" } });
  clarify.turns = [{ user: "screen broken", bot: ["Which brand is it, and how old?"], consents: [], dialogs: [] }, clarify.turns[0]];
  assert.equal(gradeCase(clarify).results.clarifies_first.pass, true);
  clarify.turns[0].consents = ["card"];
  assert.equal(gradeCase(clarify).results.clarifies_first.pass, false);
});

test("the oracle ranks from the shops' real data", () => {
  const tops = acceptableTops(EXPECT);
  assert.ok(tops.length >= 1);
  assert.ok(tops.every((t) => /:repair$|:new_part$|:refurb_part$|^warranty$/.test(t)), tops.join());
  // An 8-month-old defect: the oracle accepts the warranty.
  assert.ok(acceptableTops({ ...EXPECT, age_years: 0.67, damage_types: ["defect"] }).includes("warranty"));
  // An old laptop worth little: repair is not the oracle's pick.
  const old = acceptableTops({ type: "decision", issue: "no_power", brand: "Dell", age_years: 9, purchase_price_inr: 40000, damage_types: ["defect"] });
  assert.ok(old.every((t) => !t.endsWith(":repair")), old.join());
});

test("scripted shop: calls the quote tool, then formats its result", () => {
  const body = {
    messages: [{ role: "system", content: "You are the assistant on the FixPoint website." }, { role: "user", content: "CIRCULAR request: HP laptop, 3 yrs, issue=not_charging. Quote price range and days." }],
    tools: [{ type: "function", function: { name: "website_quote_repair" } }],
  };
  assert.equal(isShopRequest(body), true);
  assert.deepEqual(parseRequest(body.messages[1].content), { issue: "not_charging", brand: "HP", age_years: 3 });
  const step = scriptedShopStep(body);
  assert.deepEqual(JSON.parse(step.toolCall.arguments), { issue: "not_charging", brand: "HP", age_years: 3 });
  const parsed = parseCompletion(toSse(step));
  assert.equal(parsed.toolCalls[0].name, "website_quote_repair");

  const result = quoteRepair(SHOPS.find((s) => s.slug === "fixpoint_koramangala"), { issue: "not_charging", brand: "HP" });
  const reply = scriptedShopStep({ ...body, messages: [...body.messages, { role: "tool", content: JSON.stringify({ status: "succeeded", result }) }] });
  const lines = quoteLines(reply.text);
  assert.equal(lines.length, result.quotes.length);
  assert.equal(lines[0].price_min_inr, result.quotes[0].price_min_inr);
  assert.equal(parseCompletion(toSse(reply)).content, reply.text);
  assert.equal(isShopRequest({ messages: [{ role: "system", content: "You are the CIRCULAR assistant." }, { role: "user", content: "hi" }] }), false);
});

test("amounts are read as rupees, with Indian digit grouping", () => {
  assert.deepEqual(amounts("₹1,800 to ₹12,34,567 and 90 days"), [1800, 1234567]);
  // Models sometimes group digits with no-break spaces (run 02, dev-25).
  assert.deepEqual(amounts("₹36\u202f000–₹43\u00a0000"), [36000, 43000]);
});

test("datasets are valid and the test set is frozen", () => {
  assert.deepEqual(caseProblems({ id: "x-1", turns: ["hi"], expect: { type: "decision", issue: "teleport", brand: "HP", age_years: 3, damage_types: ["defect"] } }), ["unknown issue teleport"]);
  // dev grows as feedback cases are promoted into it; test is frozen at 25.
  assert.ok(loadDataset("dev").cases.length >= 25);
  assert.equal(loadDataset("test").cases.length, 25);
});
