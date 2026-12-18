// Read what happened in one eval case from the proxy's record of every model call:
// the CIRCULAR agent's tool calls, what it asked each shop, what the shops answered,
// and what it passed to the ranking.
import { parseCompletion } from "./scripted-shop.js";
import { SHOPS } from "./oracle.js";

const SHOP_IDS = new Set(SHOPS.map((s) => s.slug));

function textOf(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n");
  return "";
}

function json(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * A tool result as text. Partner answers come back as {"cruse":1,"text":"..."}.
 */
export function resultText(content) {
  const raw = textOf(content);
  const parsed = json(raw);
  if (parsed && typeof parsed.text === "string") return parsed.text;
  return raw;
}

const QUOTE_RE = /QUOTE\s+shop_id=(\S+)\s+kind=(\S+)\s+offer=\S+\s+price_min=(\d+)\s+price_max=(\d+)\s+days_min=(\d+)\s+days_max=(\d+)/g;

/**
 * Every QUOTE line in some text, as rank_options quotes.
 */
export function quoteLines(text) {
  const out = [];
  for (const m of String(text).matchAll(QUOTE_RE)) {
    out.push({ shop_id: m[1], kind: m[2], price_min_inr: Number(m[3]), price_max_inr: Number(m[4]), days_min: Number(m[5]), days_max: Number(m[6]) });
  }
  return out;
}

export function quoteKey(q) {
  return `${q.shop_id}|${q.kind}|${q.price_min_inr}|${q.price_max_inr}|${q.days_min}|${q.days_max}`;
}

/**
 * Summarize a case's trace.
 *
 * :param trace: The proxy's entries for the case.
 * :return: {calls, apiCalls, toolCalls, partnerCalls, rankCalls, toolResults, shopQuotes,
 *   providers, latency}
 */
export function summarize(trace) {
  const circular = trace.filter((t) => t.agent === "circular");
  const toolCalls = [];
  for (const entry of circular) {
    for (const call of parseCompletion(entry.response).toolCalls) {
      toolCalls.push({ name: call.name, args: json(call.arguments) ?? call.arguments });
    }
  }
  const partnerCalls = toolCalls.filter((c) => SHOP_IDS.has(c.name)).map((c) => ({ shop: c.name, request: String(c.args?.request ?? "") }));
  const rankCalls = toolCalls.filter((c) => c.name === "website_rank_options").map((c) => c.args);
  const results = new Set();
  for (const entry of circular) {
    for (const m of entry.request?.messages || []) {
      if (m.role === "tool") results.add(resultText(m.content));
    }
  }
  const toolResults = [...results];
  const shopQuotes = [];
  const seen = new Set();
  for (const text of toolResults) {
    for (const q of quoteLines(text)) {
      const k = quoteKey(q);
      if (!seen.has(k)) {
        seen.add(k);
        shopQuotes.push(q);
      }
    }
  }
  const api = trace.filter((t) => t.provider && t.provider !== "scripted");
  const providers = {};
  for (const t of api) providers[`${t.provider}:${t.model}`] = (providers[`${t.provider}:${t.model}`] || 0) + 1;
  return {
    calls: trace.length,
    apiCalls: api.length,
    circularCalls: circular.length,
    toolCalls,
    partnerCalls,
    rankCalls,
    toolResults,
    shopQuotes,
    providers,
    modelMs: api.reduce((n, t) => n + (t.ms || 0), 0),
  };
}
