// The CIRCULAR decision engine: repair, reuse, resell or recycle.
//
// Plain code, so the ranking is checkable and the same every time. The front agent
// collects the facts and the shops' quotes, calls rankOptions through a site action, and
// then explains the result. It never ranks by itself.

import { impactOf, remainingYears, SOURCES, AVOIDED_CO2E_KG, EXPECTED_LIFE_YEARS } from "./impact.js";
import { inr, inrRange, daysRange } from "./shop-schema.js";
import { mergeQuotes } from "./quote-lines.js";

// Assumptions, shown in the decision view next to the result.
export const DEFAULT_NEW_LAPTOP_INR = 45000;
export const YEARLY_DEPRECIATION = 0.25;
export const MIN_VALUE_SHARE = 0.1;
export const HALF_RULE = 0.5;
export const OLD_LAPTOP_YEARS = 7;
export const WARRANTY_DAYS = { min: 3, max: 14 };
export const WEIGHTS = { cost: 0.5, time: 0.2, impact: 0.3 };
// What a repair shop typically charges to fit a part the customer brings. An assumption,
// shown with every decision that uses it.
export const FITTING_INR = { min: 300, max: 800 };
const TIME_SCALE_DAYS = 14;

export const QUOTE_KINDS = ["repair", "refurb_part", "new_part", "buyback", "recycle"];
export const WARRANTY_LIKELY = ["likely_covered", "possibly_covered", "likely_not_covered", "unknown"];

const KIND_LABEL = {
  repair: "Repair",
  refurb_part: "Repair with a refurbished part",
  new_part: "Repair with a new part",
  buyback: "Resell and replace",
  recycle: "Recycle and replace",
  warranty: "Repair under warranty",
  replace: "Buy a new laptop",
};

const KIND_OUTCOME = {
  repair: "keep",
  refurb_part: "keep",
  new_part: "keep",
  buyback: "reuse",
  recycle: "recycle",
  warranty: "keep",
  replace: "replace",
};

/**
 * Estimate what the laptop would be worth now if it worked.
 *
 * :param price: What it cost new, in rupees.
 * :param ageYears: Its age in years.
 * :return: Whole rupees.
 */
export function currentValue(price, ageYears) {
  const share = Math.max(MIN_VALUE_SHARE, (1 - YEARLY_DEPRECIATION) ** Math.max(0, ageYears));
  return Math.round(price * share);
}

function mid(a, b) {
  return (a + b) / 2;
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

/**
 * Validate the input before anything is ranked.
 *
 * :return: null when it is fine, else {ok: false, field, reason}.
 */
function refuse(input, shops) {
  const device = input?.device;
  if (!device || typeof device !== "object") {
    return { ok: false, field: "device", reason: "Give the laptop's brand and age." };
  }
  if (!Number.isFinite(device.age_years) || device.age_years < 0 || device.age_years > 30) {
    return { ok: false, field: "device.age_years", reason: "Laptop age must be 0 to 30 years." };
  }
  for (const key of ["purchase_price_inr", "replacement_price_inr"]) {
    const v = device[key];
    if (v !== undefined && v !== null && (!Number.isFinite(v) || v < 5000 || v > 1000000)) {
      return { ok: false, field: `device.${key}`, reason: "Prices must be between ₹5,000 and ₹10,00,000." };
    }
  }
  if (input.warranty_likely !== undefined && !WARRANTY_LIKELY.includes(input.warranty_likely)) {
    return { ok: false, field: "warranty_likely", reason: `warranty_likely must be one of: ${WARRANTY_LIKELY.join(", ")}.` };
  }
  const quotes = Array.isArray(input.quotes) ? input.quotes : [];
  for (const [i, q] of quotes.entries()) {
    if (!q || !shops.has(q.shop_id)) {
      return { ok: false, field: `quotes.${i}.shop_id`, reason: `Quote ${i + 1} names a shop that is not in the CIRCULAR network.` };
    }
    if (!QUOTE_KINDS.includes(q.kind)) {
      return { ok: false, field: `quotes.${i}.kind`, reason: `Quote ${i + 1} has an unknown kind.` };
    }
    const nums = [q.price_min_inr, q.price_max_inr, q.days_min, q.days_max];
    if (!nums.every((n) => Number.isFinite(n) && n >= 0) || q.price_min_inr > q.price_max_inr || q.days_min > q.days_max) {
      return { ok: false, field: `quotes.${i}`, reason: `Quote ${i + 1} needs price and day ranges with the lowest first.` };
    }
  }
  return null;
}

/**
 * Rank the options for one broken laptop.
 *
 * :param input: {device: {brand, age_years, purchase_price_inr?, replacement_price_inr?},
 *   warranty_likely?, quotes: [{shop_id, kind, price_min_inr, price_max_inr, days_min,
 *   days_max, label?}]}
 * :param directory: The network's shops, [{shop_id, name, role, data_status}].
 * :return: {ok: true, verdict, options, assumptions, sources} or {ok: false, field, reason}.
 */
export function rankOptions(rawInput, directory) {
  // Quotes come from the shops' replies, read in code (quote_text), plus any the caller
  // listed. Reading them in code means a model never copies a price by hand.
  const input = rawInput && typeof rawInput === "object"
    ? { ...rawInput, quotes: mergeQuotes(rawInput.quotes, rawInput.quote_text) }
    : rawInput;
  const shops = new Map((directory || []).map((s) => [s.shop_id, s]));
  const refusal = refuse(input, shops);
  if (refusal) return refusal;

  const device = input.device;
  const age = device.age_years;
  const priceKnown = Number.isFinite(device.purchase_price_inr);
  const replacement = device.replacement_price_inr ?? device.purchase_price_inr ?? DEFAULT_NEW_LAPTOP_INR;
  const value = currentValue(device.purchase_price_inr ?? replacement, age);
  const warranty = input.warranty_likely ?? "unknown";
  const assumptions = [];
  if (!Number.isFinite(device.replacement_price_inr)) {
    assumptions.push(priceKnown
      ? `A comparable new laptop is assumed to cost what this one did: ${inr(replacement)}.`
      : `No price given, so a comparable new laptop is assumed to cost ${inr(DEFAULT_NEW_LAPTOP_INR)}.`);
  }
  assumptions.push(`A working laptop is assumed to lose ${YEARLY_DEPRECIATION * 100}% of its value each year (floor ${MIN_VALUE_SHARE * 100}%): about ${inr(value)} now.`);
  assumptions.push(`A laptop is assumed to be useful for ${EXPECTED_LIFE_YEARS} years, so a repair buys about ${remainingYears(age)} more year${remainingYears(age) === 1 ? "" : "s"}. Costs are compared per year of use.`);
  assumptions.push(`A new laptop's footprint is counted as ≈${AVOIDED_CO2E_KG} kg CO2e, the low end of published figures; a repair is credited with the share its extra years defer.`);

  const raw = [];
  let fittingAdded = false;
  for (const q of input.quotes || []) {
    const shop = shops.get(q.shop_id);
    const kind = q.kind;
    let costMin = q.price_min_inr;
    let costMax = q.price_max_inr;
    const extra = [];
    if (kind === "buyback" || kind === "recycle") {
      // For these, the shop's range is what it pays the visitor. They still need a laptop.
      costMin = Math.max(0, replacement - q.price_max_inr);
      costMax = Math.max(0, replacement - q.price_min_inr);
      extra.push(q.price_max_inr > 0
        ? `${shop.name} pays ${inrRange(q.price_min_inr, q.price_max_inr)}; you then buy new for about ${inr(replacement)}.`
        : `${shop.name} takes it back free; you then buy new for about ${inr(replacement)}.`);
    }
    if ((kind === "refurb_part" || kind === "new_part") && shop.role === "parts") {
      // A parts seller quotes the part alone. Add fitting, so it compares fairly with a
      // repair shop's all-in price.
      costMin += FITTING_INR.min;
      costMax += FITTING_INR.max;
      fittingAdded = true;
      extra.push(`Part ${inrRange(q.price_min_inr, q.price_max_inr)} from ${shop.name}, plus about ${inrRange(FITTING_INR.min, FITTING_INR.max)} to have a repair shop fit it.`);
    }
    raw.push({ kind, shop, costMin, costMax, daysMin: q.days_min, daysMax: q.days_max, label: q.label, extra, quote: q });
  }
  if (fittingAdded) {
    assumptions.push(`A part bought from a parts seller is assumed to cost ${inrRange(FITTING_INR.min, FITTING_INR.max)} more to have fitted at a repair shop.`);
  }
  if (warranty === "likely_covered" || warranty === "possibly_covered") {
    raw.push({
      kind: "warranty",
      shop: null,
      costMin: 0,
      costMax: 0,
      daysMin: WARRANTY_DAYS.min,
      daysMax: WARRANTY_DAYS.max,
      label: "Manufacturer service centre",
      extra: [warranty === "likely_covered"
        ? "Guidance says this is likely covered. Confirm on the brand's warranty page."
        : "Guidance says this may be covered. Confirm on the brand's warranty page first."],
    });
  }
  raw.push({
    kind: "replace",
    shop: null,
    costMin: replacement,
    costMax: replacement,
    daysMin: 0,
    daysMax: 2,
    label: "Comparable new laptop",
    extra: ["Baseline for comparison. The old laptop's fate is unknown."],
  });

  // Money is compared per year of use: a repair buys the years the laptop has left, a
  // new laptop buys a full life. Replacing costs exactly the baseline per year.
  const baselinePerYear = replacement / EXPECTED_LIFE_YEARS;
  const options = raw.map((o) => {
    const outcome = KIND_OUTCOME[o.kind];
    const impact = impactOf(outcome, age);
    const costMid = mid(o.costMin, o.costMax);
    const daysMid = mid(o.daysMin, o.daysMax);
    const years = outcome === "keep" ? remainingYears(age) : EXPECTED_LIFE_YEARS;
    const costPerYear = costMid / years;
    const costScore = 1 - clamp01(costPerYear / baselinePerYear);
    const timeScore = 1 - clamp01(daysMid / TIME_SCALE_DAYS);
    const impactScore = clamp01(impact.co2e_avoided_kg / AVOIDED_CO2E_KG);
    let score = WEIGHTS.cost * costScore + WEIGHTS.time * timeScore + WEIGHTS.impact * impactScore;
    const flags = [];
    const reasons = [...o.extra];
    const keeps = outcome === "keep" && o.kind !== "warranty";

    if (keeps && o.costMax > HALF_RULE * replacement) {
      flags.push("over_half_of_new");
      reasons.push(`Could cost more than half of a new laptop (${inr(Math.round(HALF_RULE * replacement))}).`);
      score *= 0.85;
    }
    if (keeps && o.costMin > value) {
      flags.push("over_current_value");
      reasons.push(`Costs more than the laptop is worth working (about ${inr(value)}).`);
      score *= 0.9;
    }
    if (outcome === "keep" && age >= OLD_LAPTOP_YEARS) {
      flags.push("old_device");
      reasons.push(`At ${age} years old, other parts may fail soon and spares can be scarce.`);
      score *= 0.9;
    }
    if (keeps && warranty === "likely_covered") {
      flags.push("may_void_warranty");
      reasons.push("Likely under warranty: an independent repair may void it, so check the warranty first.");
      score *= 0.8;
    }
    if (o.shop && o.shop.data_status === "demo") {
      flags.push("demo_data");
    }
    if (keeps && !flags.includes("over_half_of_new") && !flags.includes("over_current_value")) {
      reasons.unshift(`Costs ${inrRange(o.costMin, o.costMax)}, well under a new laptop at ${inr(replacement)}.`);
    }

    return {
      option_id: o.shop ? `${o.shop.shop_id}:${o.kind}` : o.kind,
      title: KIND_LABEL[o.kind],
      kind: o.kind,
      outcome,
      shop_id: o.shop ? o.shop.shop_id : null,
      shop_name: o.shop ? o.shop.name : null,
      data_status: o.shop ? o.shop.data_status : null,
      detail: o.label || "",
      cost_min_inr: o.costMin,
      cost_max_inr: o.costMax,
      cost: inrRange(o.costMin, o.costMax),
      years_of_use: years,
      cost_per_year: `${inr(Math.round(costPerYear))}/year`,
      days_min: o.daysMin,
      days_max: o.daysMax,
      time: daysRange(o.daysMin, o.daysMax),
      co2e_avoided_kg: impact.co2e_avoided_kg,
      ewaste_avoided_kg: impact.ewaste_avoided_kg,
      impact: impact.label,
      score: Math.round(score * 100),
      exact_score: score,
      cost_mid_inr: costMid,
      flags,
      reasons,
      bookable: Boolean(o.shop && (o.shop.role === "repair" || o.kind === "buyback" || o.kind === "recycle")),
    };
  });

  // Rank by the exact score (the shown score is rounded), then the mid-range price.
  options.sort((a, b) => b.exact_score - a.exact_score || a.cost_mid_inr - b.cost_mid_inr || a.option_id.localeCompare(b.option_id));
  options.forEach((o, i) => {
    o.rank = i + 1;
    delete o.exact_score;
    delete o.cost_mid_inr;
  });
  const top = options[0];
  const verdictWord = {
    keep: top.kind === "warranty" ? "Claim the warranty" : "Repair",
    reuse: "Resell",
    recycle: "Recycle",
    replace: "Replace",
  }[top.outcome];

  return {
    ok: true,
    verdict: {
      decision: verdictWord,
      option_id: top.option_id,
      headline: `${verdictWord}: ${top.title}${top.shop_name ? ` at ${top.shop_name}` : ""}, ${top.cost}, ${top.time}.`,
      why: top.reasons.slice(0, 3),
    },
    device_value_now_inr: value,
    replacement_price_inr: replacement,
    weights: WEIGHTS,
    options,
    assumptions,
    sources: [SOURCES.dell_pcf, SOURCES.ewaste_rules, SOURCES.assumption_mass],
    honesty: "Prices are the shops' published ranges. The final price is confirmed with the shop on WhatsApp.",
    // The sentence to repeat to the visitor when any quoted shop is a demo listing.
    demo_note: options.some((o) => o.data_status === "demo")
      ? "Note: these shops are demo listings, so the prices are samples."
      : null,
  };
}
