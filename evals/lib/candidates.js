// Turn one 👎 feedback report into a draft eval case for a person to review.

/**
 * Make a candidate case from a 👎 report.
 *
 * :param fb: A feedback entry as the proxy stored it (already cleaned of personal details).
 * :return: The candidate: the visitor's messages and what the page knew. issue and
 *   damage_types are left for the reviewer, because code can't know them for sure.
 */
export function candidateFrom(fb) {
  const d = fb.decision || {};
  return {
    id: `cand-${String(fb.id).replace(/^fb_/, "")}`,
    status: "needs_review",
    source: { feedback_id: fb.id, ts: fb.ts, reason: fb.reason, comment: fb.comment || "" },
    turns: fb.turns,
    expect: {
      type: "decision",
      issue: null,
      brand: d.device?.brand || null,
      age_years: d.device?.age_years ?? null,
      ...(d.device?.purchase_price_inr ? { purchase_price_inr: d.device.purchase_price_inr } : {}),
      damage_types: [],
    },
    observed: { problem: d.problem || "", top: d.top || null, warranty_likely: d.warranty_likely || null },
  };
}

/**
 * Build the case a reviewed candidate becomes.
 *
 * :param candidate: The candidate.
 * :param review: {as, issue?, damage?, brand?, age?} from the reviewer.
 * :return: The dev case.
 */
export function promotedCase(candidate, review) {
  const expect = { ...candidate.expect };
  if (review.issue) expect.issue = review.issue;
  if (review.damage) expect.damage_types = String(review.damage).split(",").map((s) => s.trim()).filter(Boolean);
  if (review.brand) expect.brand = review.brand;
  if (review.age !== undefined && review.age !== null) expect.age_years = Number(review.age);
  return {
    id: review.as,
    tags: ["feedback", ...(expect.issue ? [expect.issue] : [])],
    turns: candidate.turns,
    expect,
    source: { feedback_id: candidate.source.feedback_id },
  };
}
