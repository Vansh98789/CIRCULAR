// Visitor feedback on a CIRCULAR decision: what the page sends, and how the proxy checks
// and cleans it before storing. Shared by the page, the proxy and the eval tools.
import { scrub } from "./scrub.js";

export const VERDICTS = ["up", "down"];
export const REASONS = {
  wrong_recommendation: "The recommendation was wrong",
  wrong_prices: "Prices or shops looked wrong",
  misunderstood: "It didn't understand my problem",
  other: "Something else",
};
export const MAX_TURNS = 6;

/**
 * Check and clean a feedback payload. Everything the visitor typed goes through scrub().
 *
 * :param raw: The payload the page sent.
 * :return: {ok: true, feedback} or {ok: false, reason}.
 */
export function cleanFeedback(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  if (!VERDICTS.includes(p.verdict)) return { ok: false, reason: "verdict must be up or down" };
  const reason = Object.hasOwn(REASONS, p.reason) ? p.reason : p.verdict === "down" ? "other" : null;
  const turns = (Array.isArray(p.turns) ? p.turns : []).slice(-MAX_TURNS).map((t) => scrub(t, 400)).filter(Boolean);
  if (!turns.length) return { ok: false, reason: "feedback needs the conversation it is about" };
  const d = p.decision && typeof p.decision === "object" ? p.decision : {};
  const device = d.device && typeof d.device === "object" ? d.device : {};
  const num = (v, lo, hi) => (Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const options = (Array.isArray(d.options) ? d.options : []).slice(0, 12).map((o) => ({
    option_id: String(o?.option_id ?? "").slice(0, 80),
    rank: num(o?.rank, 1, 50),
    cost: String(o?.cost ?? "").slice(0, 40),
  }));
  return {
    ok: true,
    feedback: {
      verdict: p.verdict,
      reason,
      comment: scrub(p.comment, 300),
      turns,
      decision: {
        device: {
          brand: scrub(device.brand, 24),
          age_years: num(device.age_years, 0, 30),
          purchase_price_inr: num(device.purchase_price_inr, 5000, 1000000),
        },
        problem: scrub(d.problem, 120),
        warranty_likely: String(d.warranty_likely ?? "").slice(0, 30) || null,
        top: String(d.top ?? "").slice(0, 80) || null,
        options,
      },
      site_version: String(p.site_version ?? "").slice(0, 40) || null,
    },
  };
}
