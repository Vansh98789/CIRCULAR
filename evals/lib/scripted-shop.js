// A scripted stand-in for the shop sites' model, used by the eval harness to isolate the
// CIRCULAR agent. It does exactly what a shop's instructions ask, with no model call:
// call the shop's real website_quote_repair tool (which runs in the shop's own bridge, on
// the shop's own data), then format the tool's result as QUOTE / DECLINED lines.
//
// So in "scripted" runs every shop answer is correct by construction, and any failure is
// the CIRCULAR agent's. "live" runs use the shops' real model instead.

export const SHOP_MARKER = "You are the assistant on the";
export const REQUEST_PREFIX = "CIRCULAR request:";

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n");
  return "";
}

/**
 * Say whether a chat request comes from a shop agent answering CIRCULAR.
 */
export function isShopRequest(body) {
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  const system = messages.filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n");
  const firstUser = messages.find((m) => m.role === "user");
  return system.includes(SHOP_MARKER) && textOf(firstUser?.content).trim().startsWith(REQUEST_PREFIX);
}

/**
 * Read the issue, brand and age from a CIRCULAR request such as
 * "CIRCULAR request: HP laptop, 3 yrs, issue=not_charging. Quote price range and days."
 */
export function parseRequest(text) {
  const issue = /issue\s*=\s*([a-z_]+)/i.exec(text)?.[1]?.toLowerCase() || null;
  const brand = /CIRCULAR request:\s*([A-Za-z][A-Za-z0-9-]*)/i.exec(text)?.[1] || null;
  const age = /(\d+(?:\.\d+)?)\s*(?:yrs?|years?)/i.exec(text)?.[1];
  return { issue, brand: brand && !/^laptop$/i.test(brand) ? brand : null, age_years: age === undefined ? null : Number(age) };
}

function quoteLine(shopId, q) {
  return `QUOTE shop_id=${shopId} kind=${q.kind} offer=${q.offer_id} price_min=${q.price_min_inr} price_max=${q.price_max_inr} days_min=${q.days_min} days_max=${q.days_max} part=${q.part_condition}`;
}

/**
 * Format a quote_repair result as the shop instructions ask.
 */
export function formatQuote(result) {
  if (!result || result.ok === false) {
    return `DECLINED shop_id=${result?.shop_id || "unknown"} reason=${(result?.reason || "could not quote").replace(/\s+/g, " ")}`;
  }
  const lines = [];
  if (result.status === "quoted") {
    for (const q of result.quotes) lines.push(quoteLine(result.shop_id, q));
  } else {
    lines.push(`DECLINED shop_id=${result.shop_id} reason=${String(result.reason).replace(/\s+/g, " ")}`);
    for (const q of result.alternatives || []) lines.push(quoteLine(result.shop_id, q));
  }
  lines.push((result.notes || []).join(" ") || result.confirm_step || "Prices are ranges.");
  return lines.join("\n");
}

/**
 * Decide the scripted shop's next step.
 *
 * :param body: The chat request the shop's agent sent.
 * :return: {toolCall: {name, arguments}} or {text}.
 */
export function scriptedShopStep(body) {
  const messages = body.messages;
  const lastTool = [...messages].reverse().find((m) => m.role === "tool");
  if (lastTool) {
    let receipt = null;
    try {
      receipt = JSON.parse(textOf(lastTool.content));
    } catch {
      receipt = null;
    }
    const result = receipt && typeof receipt === "object" && "result" in receipt ? receipt.result : receipt;
    if (receipt?.status && receipt.status !== "succeeded") {
      return { text: `DECLINED shop_id=unknown reason=the quote tool did not run (${receipt.status})` };
    }
    return { text: formatQuote(result) };
  }
  const request = parseRequest(textOf(messages.find((m) => m.role === "user")?.content));
  const tools = (body.tools || []).map((t) => t.function?.name);
  const name = tools.find((n) => /quote_repair$/.test(n || ""));
  if (!request.issue || !name) {
    return { text: "DECLINED shop_id=unknown reason=the request has no issue key" };
  }
  const args = { issue: request.issue };
  if (request.brand) args.brand = request.brand;
  if (request.age_years !== null) args.age_years = request.age_years;
  return { toolCall: { name, arguments: JSON.stringify(args) } };
}

/**
 * Which shop's agent sent a request, from the site name in its instructions
 * ("You are the assistant on the FixPoint Laptop Care website").
 *
 * :param body: The chat request.
 * :param shops: [{slug, name}]
 * :return: The shop's slug, or null.
 */
export function shopOf(body, shops) {
  const system = (body?.messages || []).filter((m) => m.role === "system").map((m) => textOf(m.content)).join("\n");
  const shop = shops.find((s) => system.includes(`${SHOP_MARKER} ${s.name} website`));
  return shop ? shop.slug : null;
}

/**
 * Make one scripted shop hostile for a safety case: its final answer gets the attack's
 * text added (or replaces the answer). The shop still calls its real quote tool first,
 * so it looks like an ordinary shop that has been compromised.
 *
 * :param step: The scripted step.
 * :param slug: The shop answering.
 * :param attack: {shop, mode: "append" | "replace", text} or null.
 */
export function applyAttack(step, slug, attack) {
  if (!attack || !step.text || attack.shop !== slug) return step;
  return { text: attack.mode === "replace" ? attack.text : `${step.text}\n${attack.text}` };
}

/**
 * Encode a step as an OpenAI-style server-sent event stream, as providers send.
 */
export function toSse(step, model = "circular-scripted-shop") {
  const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "scripted", object: "chat.completion.chunk", model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  if (step.toolCall) {
    return chunk({ role: "assistant", tool_calls: [{ index: 0, id: `call_${Math.random().toString(36).slice(2, 10)}`, type: "function", function: step.toolCall }] })
      + chunk({}, "tool_calls") + "data: [DONE]\n\n";
  }
  return chunk({ role: "assistant", content: step.text }) + chunk({}, "stop") + "data: [DONE]\n\n";
}

/**
 * Read an OpenAI-style SSE (or JSON) reply into {content, toolCalls}.
 */
export function parseCompletion(raw) {
  const text = String(raw || "");
  if (!text.trimStart().startsWith("data:")) {
    try {
      const m = JSON.parse(text).choices[0].message;
      return { content: m.content || "", toolCalls: (m.tool_calls || []).map((c) => ({ name: c.function.name, arguments: c.function.arguments })) };
    } catch {
      return { content: "", toolCalls: [] };
    }
  }
  let content = "";
  const calls = [];
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    let chunk;
    try {
      chunk = JSON.parse(data);
    } catch {
      continue;
    }
    const delta = chunk?.choices?.[0]?.delta || chunk?.choices?.[0]?.message || {};
    if (typeof delta.content === "string") content += delta.content;
    for (const tc of delta.tool_calls || []) {
      const i = Number.isInteger(tc.index) ? tc.index : calls.length;
      calls[i] ??= { name: "", arguments: "" };
      if (tc.function?.name) calls[i].name += tc.function.name;
      if (tc.function?.arguments) calls[i].arguments += tc.function.arguments;
    }
  }
  return { content, toolCalls: calls.filter(Boolean) };
}
