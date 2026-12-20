// Read the QUOTE lines that CIRCULAR shop sites reply with, such as
//   QUOTE shop_id=fixpoint_koramangala kind=repair offer=not_charging_repair price_min=900 price_max=2500 days_min=0 days_max=1 part=new
// Parsing them in code means the model never has to copy a price by hand.

const QUOTE_RE = /QUOTE\s+shop_id=(\S+)\s+kind=(\S+)\s+offer=[^\r\n]+?\s+price_min=(\d+)\s+price_max=(\d+)\s+days_min=(\d+)\s+days_max=(\d+)/g;

/**
 * Every QUOTE line in some text, as ranking quotes.
 *
 * :param text: One or more shop replies, unchanged.
 * :return: [{shop_id, kind, price_min_inr, price_max_inr, days_min, days_max}]
 */
export function parseQuoteLines(text) {
  const out = [];
  for (const m of String(text || "").matchAll(QUOTE_RE)) {
    out.push({ shop_id: m[1], kind: m[2], price_min_inr: Number(m[3]), price_max_inr: Number(m[4]), days_min: Number(m[5]), days_max: Number(m[6]) });
  }
  return out;
}

export function quoteKey(q) {
  return `${q.shop_id}|${q.kind}|${q.price_min_inr}|${q.price_max_inr}|${q.days_min}|${q.days_max}`;
}

/**
 * The quotes the shops really gave, from their own replies, each kept only when the
 * shop that sent it is the shop it names. A reply that quotes in another shop's name (a
 * forgery) or a QUOTE line a model typed itself can't get through.
 *
 * :param replies: [[shop_id, reply text], …] or a Map of shop_id to reply text, as the
 *   page collected them from the runtime.
 * :return: {quotes, forged}: the quotes to rank, and each forged line that was dropped.
 */
export function quotesFromReplies(replies) {
  const quotes = [];
  const forged = [];
  const seen = new Set();
  for (const [shopId, text] of replies instanceof Map ? replies.entries() : replies) {
    for (const q of parseQuoteLines(text)) {
      if (q.shop_id !== shopId) {
        forged.push({ by: shopId, quote: q });
        continue;
      }
      const k = quoteKey(q);
      if (seen.has(k)) continue;
      seen.add(k);
      quotes.push(q);
    }
  }
  return { quotes, forged };
}

/**
 * The quotes to rank. When the shops' replies are given, only the quotes read from them
 * count: a list typed by hand is ignored, so a mis-copied number can't reach the ranking
 * (eval run 03, dev-21). A hand-made list is used only when there are no replies, as for
 * a caller that has quotes from elsewhere. Each quote counts once.
 */
export function mergeQuotes(listed, text) {
  const parsed = parseQuoteLines(text);
  const source = parsed.length ? parsed : (Array.isArray(listed) ? listed : []);
  const seen = new Set();
  const out = [];
  for (const q of source) {
    const k = quoteKey(q);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
  }
  return out;
}
