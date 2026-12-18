// Quote logic for a CIRCULAR shop site.
//
// A shop's own page, its action bridge (used when another site's assistant asks) and the
// tests all call quoteRepair, so a shop answers the same way wherever it is asked.
// It only reads the shop's published profile: prices are the owner's ranges, never a
// final price, and the result always says to confirm on WhatsApp.

import { ISSUES, DAYS, inrRange, daysRange } from "./shop-schema.js";

const DAY_NAMES = {
  mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
};

/**
 * Describe the opening hours in one line, such as "Mon–Sat 10:00–20:00; Sun closed".
 *
 * :param hours: The profile's hours, keyed by day.
 * :return: The readable line.
 */
export function hoursText(hours) {
  const groups = [];
  for (const day of DAYS) {
    const slot = hours?.[day] ?? "closed";
    const key = slot === "closed" ? "closed" : `${slot.open}–${slot.close}`;
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.days.push(day);
    } else {
      groups.push({ key, days: [day] });
    }
  }
  return groups
    .map((g) => {
      const first = DAY_NAMES[g.days[0]];
      const end = DAY_NAMES[g.days[g.days.length - 1]];
      const span = g.days.length === 1 ? first : `${first}–${end}`;
      return `${span} ${g.key}`;
    })
    .join("; ");
}

function brandOk(list, brand) {
  if (!brand || !list || !list.length) return true;
  const b = brand.trim().toLowerCase();
  return list.some((x) => x.toLowerCase() === b);
}

/**
 * The shop facts that are safe to share with any site: what the public page shows.
 *
 * :param profile: A validated shop profile.
 * :return: Plain JSON data.
 */
export function shopInfo(profile) {
  return {
    shop_id: profile.slug,
    name: profile.name,
    role: profile.role,
    data_status: profile.dataStatus,
    data_note: profile.dataStatus === "demo"
      ? "Demo data: illustrative prices, not a real shop. Do not present it as real."
      : "Data supplied by the shop owner. Prices are ranges; the shop confirms the final price.",
    tagline: profile.tagline,
    city: profile.city,
    area: profile.area,
    address: profile.address,
    hours: hoursText(profile.hours),
    languages: profile.languages,
    brands_serviced: profile.brands.length ? profile.brands : "all common brands",
    pickup_available: profile.pickup,
    repair_warranty_days: profile.repairWarrantyDays,
    certification: profile.certification || null,
    whatsapp_available: Boolean(profile.whatsapp),
    services: profile.offers.map((o) => ({
      offer_id: o.id,
      issue: o.issue,
      kind: o.kind,
      label: o.label,
      price: inrRange(o.priceMin, o.priceMax),
      turnaround: daysRange(o.daysMin, o.daysMax),
      part_condition: o.partCondition,
    })),
  };
}

/**
 * Quote a laptop issue from the shop's own price ranges.
 *
 * :param profile: A validated shop profile.
 * :param request: {issue, brand?, age_years?}. issue is a key of ISSUES.
 * :return: {ok: true, status: "quoted"|"declined", ...} or {ok: false, reason, field}
 *   for input the site refuses.
 */
export function quoteRepair(profile, request) {
  const issue = request?.issue;
  if (!Object.hasOwn(ISSUES, issue)) {
    return { ok: false, field: "issue", reason: `Unknown issue. Use one of: ${Object.keys(ISSUES).join(", ")}.` };
  }
  const brand = typeof request.brand === "string" ? request.brand.trim().slice(0, 24) : "";
  const age = Number.isFinite(request.age_years) ? request.age_years : null;
  if (age !== null && (age < 0 || age > 30)) {
    return { ok: false, field: "age_years", reason: "Laptop age must be 0 to 30 years." };
  }

  const base = {
    ok: true,
    shop_id: profile.slug,
    shop_name: profile.name,
    role: profile.role,
    data_status: profile.dataStatus,
    issue,
    issue_label: ISSUES[issue],
    confirm_step: profile.whatsapp
      ? "Prices are ranges. The shop confirms the final price on WhatsApp after seeing the laptop."
      : "Prices are ranges. This is a demo shop with no WhatsApp number.",
  };

  if (!brandOk(profile.brands, brand)) {
    return {
      ...base,
      status: "declined",
      reason: `${profile.name} does not service ${brand} laptops.`,
      alternatives: [],
      quotes: [],
    };
  }

  const matching = profile.offers.filter((o) => o.issue === issue && brandOk(o.brands, brand));
  const notes = [];
  if (age !== null && age >= 7 && profile.role !== "recycler") {
    notes.push("Parts for laptops 7 or more years old can be hard to find. The shop checks availability first.");
  }
  if (profile.repairWarrantyDays > 0 && profile.role === "repair") {
    notes.push(`Repairs carry a ${profile.repairWarrantyDays}-day shop warranty.`);
  }
  if (profile.pickup) {
    notes.push("Pickup from home is available.");
  }

  if (!matching.length) {
    // A shop that cannot do this job can still point to what it does, such as a
    // refurbished part for a related issue, a buyback, or e-waste take-back.
    // Only alternatives that still help with this laptop: a part for the same problem
    // (for another brand or condition), or selling it or taking it back. Never parts for
    // a different problem, such as a refurbished screen for a battery fault.
    const alternatives = profile.offers
      .filter((o) => o.kind === "buyback" || o.kind === "recycle" || (o.issue === issue && ["refurb_part", "new_part"].includes(o.kind)))
      .slice(0, 3)
      .map((o) => quoteLine(o));
    return {
      ...base,
      status: "declined",
      reason: `${profile.name} does not list "${ISSUES[issue]}".`,
      alternatives,
      quotes: [],
      notes,
    };
  }

  return {
    ...base,
    status: "quoted",
    quotes: matching.map((o) => quoteLine(o)),
    notes,
  };
}

function quoteLine(o) {
  return {
    offer_id: o.id,
    kind: o.kind,
    label: o.label,
    issue: o.issue,
    price_min_inr: o.priceMin,
    price_max_inr: o.priceMax,
    price: inrRange(o.priceMin, o.priceMax),
    days_min: o.daysMin,
    days_max: o.daysMax,
    turnaround: daysRange(o.daysMin, o.daysMax),
    part_condition: o.partCondition,
    note: o.note || undefined,
  };
}
