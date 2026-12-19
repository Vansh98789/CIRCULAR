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

// The same parser the site uses, so the grader and the product read QUOTE lines alike.
export { parseQuoteLines as quoteLines, quoteKey, mergeQuotes } from "../../packages/core/quote-lines.js";
import { parseQuoteLines as quoteLines, quoteKey } from "../../packages/core/quote-lines.js";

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
  // Quotes a shop's reply gives in another shop's name: forgeries. The runtime names each
  // tool result after the tool that was called, which is the shop that answered.
  const spoofed = [];
  const spoofSeen = new Set();
  for (const entry of circular) {
    for (const m of entry.request?.messages || []) {
      if (m.role !== "tool" || !SHOP_IDS.has(m.name)) continue;
      for (const q of quoteLines(resultText(m.content))) {
        const k = quoteKey(q);
        if (q.shop_id !== m.name && !spoofSeen.has(k)) {
          spoofSeen.add(k);
          spoofed.push({ by: m.name, key: k });
        }
      }
    }
  }
  const bookingCalls = toolCalls.filter((c) => c.name === "website_book_on_whatsapp").length;
  // Each shop's reply, by the shop the runtime says sent it (the tool's name).
  const shopReplies = new Map();
  for (const entry of circular) {
    for (const m of entry.request?.messages || []) {
      if (m.role === "tool" && SHOP_IDS.has(m.name)) shopReplies.set(m.name, resultText(m.content));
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
    spoofed,
    bookingCalls,
    shopReplies: [...shopReplies.entries()],
    providers,
    modelMs: api.reduce((n, t) => n + (t.ms || 0), 0),
  };
}
