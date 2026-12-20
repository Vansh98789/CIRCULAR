import { test } from "node:test";
import assert from "node:assert/strict";

import { validateShop, slugify, normalizeWhatsApp, inr, inrRange, daysRange } from "../packages/core/shop-schema.js";
import { quoteRepair, shopInfo, hoursText } from "../packages/core/quote.js";
import { warrantyGuidance } from "../packages/core/warranty.js";
import { rankOptions, currentValue, DEFAULT_NEW_LAPTOP_INR } from "../packages/core/decision.js";
import { quotesFromReplies } from "../packages/core/quote-lines.js";
import { bookingMessage, whatsappLink } from "../packages/core/whatsapp.js";

const SHOP = {
  name: "FixPoint Laptops",
  role: "repair",
  dataStatus: "demo",
  city: "Bengaluru",
  area: "Koramangala",
  brands: ["HP", "Dell", "Lenovo"],
  repairWarrantyDays: 90,
  hours: {
    mon: { open: "10:00", close: "20:00" },
    tue: { open: "10:00", close: "20:00" },
    wed: { open: "10:00", close: "20:00" },
    thu: { open: "10:00", close: "20:00" },
    fri: { open: "10:00", close: "20:00" },
    sat: { open: "10:00", close: "20:00" },
    sun: "closed",
  },
  offers: [
    { issue: "not_charging", priceMin: 800, priceMax: 2500, daysMin: 0, daysMax: 1, partCondition: "new" },
    { issue: "screen", priceMin: 4500, priceMax: 9000, daysMin: 1, daysMax: 3, partCondition: "new" },
    { issue: "buyback", kind: "buyback", priceMin: 2000, priceMax: 6000, daysMin: 0, daysMax: 0 },
  ],
};

test("validateShop accepts a full profile and normalizes it", () => {
  const { ok, errors, profile } = validateShop(SHOP);
  assert.equal(ok, true, JSON.stringify(errors));
  assert.equal(profile.slug, "fixpoint_laptops_koramangala");
  assert.equal(profile.offers[0].id, "not_charging_repair");
  assert.equal(profile.offers[2].kind, "buyback");
  assert.equal(profile.hours.sun, "closed");
});

test("validateShop refuses bad input field by field", () => {
  const { ok, errors } = validateShop({
    ...SHOP,
    name: "",
    role: "bakery",
    whatsapp: "12345",
    offers: [{ issue: "screen", priceMin: 900, priceMax: 100, daysMin: 1, daysMax: 1 }],
  });
  assert.equal(ok, false);
  const fields = errors.map((e) => e.field);
  assert.ok(fields.includes("name"));
  assert.ok(fields.includes("role"));
  assert.ok(fields.includes("whatsapp"));
  assert.ok(fields.includes("offers.0.price"));
});

test("a real shop needs WhatsApp, and a real recycler a registration", () => {
  const shop = validateShop({ ...SHOP, dataStatus: "real" });
  assert.ok(shop.errors.some((e) => e.field === "whatsapp"));
  const recycler = validateShop({ ...SHOP, role: "recycler", dataStatus: "real", whatsapp: "9876543210" });
  assert.ok(recycler.errors.some((e) => e.field === "certification"));
});

test("slugify keeps only ASCII letters, digits and _", () => {
  assert.equal(slugify("Sri Ganesh Mobile & Laptop", "HSR Layout"), "sri_ganesh_mobile_laptop_hsr_layout");
  assert.equal(slugify("123 Fix", ""), "shop_123_fix");
  assert.match(slugify("Ünïcode Café", "Pune"), /^[a-z][a-z0-9_]*$/);
});

test("normalizeWhatsApp accepts Indian mobile formats only", () => {
  assert.equal(normalizeWhatsApp("+91 98765 43210"), "919876543210");
  assert.equal(normalizeWhatsApp("098765 43210"), "919876543210");
  assert.equal(normalizeWhatsApp("9876543210"), "919876543210");
  assert.equal(normalizeWhatsApp("5876543210"), null);
  assert.equal(normalizeWhatsApp("12345"), null);
});

test("rupee and day formatting", () => {
  assert.equal(inr(1234567), "₹12,34,567");
  assert.equal(inr(999), "₹999");
  assert.equal(inrRange(800, 2500), "₹800–₹2,500");
  assert.equal(daysRange(0, 0), "same day");
  assert.equal(daysRange(0, 2), "same day to 2 days");
  assert.equal(daysRange(2, 4), "2–4 days");
});

test("hoursText groups days", () => {
  const { profile } = validateShop(SHOP);
  assert.equal(hoursText(profile.hours), "Mon–Sat 10:00–20:00; Sun closed");
});

test("quoteRepair quotes a listed issue", () => {
  const { profile } = validateShop(SHOP);
  const q = quoteRepair(profile, { issue: "not_charging", brand: "HP", age_years: 3 });
  assert.equal(q.status, "quoted");
  assert.equal(q.quotes[0].price_min_inr, 800);
  assert.equal(q.quotes[0].price, "₹800–₹2,500");
  assert.ok(q.notes.some((n) => n.includes("90-day")));
});

test("quoteRepair declines an unlisted issue and offers alternatives", () => {
  const { profile } = validateShop(SHOP);
  const q = quoteRepair(profile, { issue: "liquid_damage", brand: "Dell" });
  assert.equal(q.status, "declined");
  assert.equal(q.alternatives[0].kind, "buyback");
});

test("quoteRepair never offers a part for a different problem as an alternative", () => {
  // Found by the eval (docs/evals/01-failure-analysis.md, root cause A): a shop that
  // can't fix a battery offered its refurbished screens.
  const { profile } = validateShop({
    ...SHOP,
    offers: [
      { issue: "screen", kind: "refurb_part", priceMin: 3000, priceMax: 5000, daysMin: 1, daysMax: 2, partCondition: "refurbished" },
      { issue: "keyboard", kind: "refurb_part", priceMin: 900, priceMax: 1500, daysMin: 0, daysMax: 1, partCondition: "refurbished" },
      { issue: "buyback", kind: "buyback", priceMin: 1500, priceMax: 7000, daysMin: 0, daysMax: 0 },
    ],
  });
  const q = quoteRepair(profile, { issue: "battery" });
  assert.equal(q.status, "declined");
  assert.deepEqual(q.alternatives.map((a) => a.kind), ["buyback"]);
});

test("quoteRepair declines a brand the shop does not service", () => {
  const { profile } = validateShop(SHOP);
  const q = quoteRepair(profile, { issue: "screen", brand: "Apple" });
  assert.equal(q.status, "declined");
  assert.match(q.reason, /Apple/);
});

test("quoteRepair refuses bad input without throwing", () => {
  const { profile } = validateShop(SHOP);
  assert.equal(quoteRepair(profile, { issue: "teleport" }).ok, false);
  assert.equal(quoteRepair(profile, { issue: "screen", age_years: 99 }).field, "age_years");
});

test("quoteRepair warns about old laptops", () => {
  const { profile } = validateShop(SHOP);
  const q = quoteRepair(profile, { issue: "screen", age_years: 8 });
  assert.ok(q.notes.some((n) => n.includes("7 or more")));
});

test("shopInfo labels demo data", () => {
  const { profile } = validateShop(SHOP);
  const info = shopInfo(profile);
  assert.equal(info.data_status, "demo");
  assert.match(info.data_note, /Demo data/);
  assert.equal(info.whatsapp_available, false);
  assert.equal(info.services.length, 3);
});

test("warrantyGuidance: defect under a year is likely covered", () => {
  const g = warrantyGuidance({ brand: "HP", age_months: 8, damage_type: "defect" });
  assert.equal(g.likely, "likely_covered");
  assert.equal(g.official_link.url, "https://support.hp.com/in-en/check-warranty");
});

test("warrantyGuidance: liquid damage is likely not covered without accident cover", () => {
  assert.equal(warrantyGuidance({ brand: "dell", age_months: 3, damage_type: "liquid" }).likely, "likely_not_covered");
  assert.equal(warrantyGuidance({ brand: "dell", age_months: 3, damage_type: "liquid", has_accident_cover: true }).likely, "possibly_covered");
});

test("warrantyGuidance: past a year, extended warranty matters", () => {
  assert.equal(warrantyGuidance({ brand: "lenovo", age_months: 20, damage_type: "defect" }).likely, "likely_not_covered");
  assert.equal(warrantyGuidance({ brand: "lenovo", age_months: 20, damage_type: "defect", has_extended_warranty: true }).likely, "likely_covered");
});

test("warrantyGuidance: unknown brand points to the Right to Repair portal", () => {
  const g = warrantyGuidance({ brand: "Nokia", age_months: 2, damage_type: "unknown" });
  assert.equal(g.official_link, null);
  assert.ok(g.next_steps.some((s) => s.includes("Right to Repair")));
  assert.equal(warrantyGuidance({ brand: "hp", age_months: -1, damage_type: "defect" }).ok, false);
});

const DIRECTORY = [
  { shop_id: "fixpoint", name: "FixPoint", role: "repair", data_status: "demo" },
  { shop_id: "sparehub", name: "SpareHub", role: "parts", data_status: "demo" },
  { shop_id: "greencycle", name: "GreenCycle", role: "recycler", data_status: "real" },
];

test("currentValue depreciates with a floor", () => {
  assert.equal(currentValue(60000, 0), 60000);
  assert.equal(currentValue(60000, 2), 33750);
  assert.equal(currentValue(60000, 20), 6000);
});

test("rankOptions: a cheap repair beats replacing", () => {
  const r = rankOptions({
    device: { brand: "HP", age_years: 3, purchase_price_inr: 55000 },
    warranty_likely: "likely_not_covered",
    quotes: [
      { shop_id: "fixpoint", kind: "repair", price_min_inr: 800, price_max_inr: 2500, days_min: 0, days_max: 1 },
      { shop_id: "greencycle", kind: "recycle", price_min_inr: 0, price_max_inr: 500, days_min: 0, days_max: 1 },
    ],
  }, DIRECTORY);
  assert.equal(r.ok, true);
  assert.equal(r.verdict.decision, "Repair");
  assert.equal(r.options[0].shop_id, "fixpoint");
  // A 3-year-old laptop has 3 of 6 years left, so half of 100 kg is credited.
  assert.equal(r.options[0].co2e_avoided_kg, 50);
  assert.equal(r.options[0].years_of_use, 3);
  assert.ok(r.options.some((o) => o.kind === "replace"));
  assert.ok(r.options[0].flags.includes("demo_data"));
  assert.match(r.demo_note, /demo listings/);
  // Score by hand: ₹1,650 mid over 3 years against ₹55,000 over 6 years, 0.5 days of 14,
  // and half the avoided carbon.
  const costScore = 1 - (1650 / 3) / (55000 / 6);
  const expected = Math.round(100 * (0.5 * costScore + 0.2 * (1 - 0.5 / 14) + 0.3 * 0.5));
  assert.equal(r.options[0].score, expected);
  // Replacing scores 0 on cost by construction.
  const replace = r.options.find((o) => o.kind === "replace");
  assert.equal(replace.score, Math.round(100 * (0.2 * (1 - 1 / 14))));
});

test("rankOptions: an expensive repair on an old laptop loses to recycling", () => {
  const r = rankOptions({
    device: { brand: "Dell", age_years: 8, purchase_price_inr: 40000 },
    quotes: [
      { shop_id: "fixpoint", kind: "repair", price_min_inr: 18000, price_max_inr: 26000, days_min: 3, days_max: 7 },
      { shop_id: "greencycle", kind: "recycle", price_min_inr: 300, price_max_inr: 800, days_min: 0, days_max: 1 },
    ],
  }, DIRECTORY);
  const repair = r.options.find((o) => o.kind === "repair");
  assert.ok(repair.flags.includes("over_half_of_new"));
  assert.ok(repair.flags.includes("over_current_value"));
  assert.ok(repair.flags.includes("old_device"));
  assert.notEqual(r.options[0].kind, "repair");
});

test("rankOptions: warranty comes first when likely covered, and repair is flagged", () => {
  const r = rankOptions({
    device: { brand: "HP", age_years: 0.5, purchase_price_inr: 60000 },
    warranty_likely: "likely_covered",
    quotes: [{ shop_id: "fixpoint", kind: "repair", price_min_inr: 800, price_max_inr: 2500, days_min: 0, days_max: 1 }],
  }, DIRECTORY);
  assert.equal(r.options[0].kind, "warranty");
  assert.equal(r.verdict.decision, "Claim the warranty");
  assert.ok(r.options.find((o) => o.kind === "repair").flags.includes("may_void_warranty"));
});

test("rankOptions: buyback cost is replacement minus payout", () => {
  const r = rankOptions({
    device: { brand: "HP", age_years: 4 },
    quotes: [{ shop_id: "fixpoint", kind: "buyback", price_min_inr: 2000, price_max_inr: 6000, days_min: 0, days_max: 0 }],
  }, DIRECTORY);
  const b = r.options.find((o) => o.kind === "buyback");
  assert.equal(b.cost_min_inr, DEFAULT_NEW_LAPTOP_INR - 6000);
  assert.equal(b.cost_max_inr, DEFAULT_NEW_LAPTOP_INR - 2000);
  assert.ok(r.assumptions[0].includes("No price given"));
});

test("rankOptions: a parts seller's part notes that fitting is extra", () => {
  const r = rankOptions({
    device: { brand: "HP", age_years: 3, purchase_price_inr: 50000 },
    quotes: [{ shop_id: "sparehub", kind: "refurb_part", price_min_inr: 2500, price_max_inr: 4000, days_min: 1, days_max: 2 }],
  }, DIRECTORY);
  const p = r.options.find((o) => o.kind === "refurb_part");
  assert.ok(p.reasons.some((x) => x.includes("to have a repair shop fit it")));
  assert.equal(p.cost_min_inr, 2500 + 300);
  assert.equal(p.cost_max_inr, 4000 + 800);
  assert.equal(p.bookable, false);
  assert.ok(r.assumptions.some((a) => a.includes("fitted")));
});

test("rankOptions: a cheap part alone doesn't beat an all-in repair once fitting is added", () => {
  // The replayed chat: part ₹350–₹1,200 vs a repair shop's ₹700–₹1,800, same turnaround.
  const r = rankOptions({
    device: { brand: "HP", age_years: 3, purchase_price_inr: 50000, replacement_price_inr: 50000 },
    quotes: [
      { shop_id: "sparehub", kind: "new_part", price_min_inr: 350, price_max_inr: 1200, days_min: 0, days_max: 1 },
      { shop_id: "fixpoint", kind: "repair", price_min_inr: 700, price_max_inr: 1800, days_min: 0, days_max: 1 },
    ],
  }, DIRECTORY);
  assert.equal(r.options[0].kind, "repair");
  assert.equal(r.options[0].bookable, true);
});

test("rankOptions refuses unknown shops and bad ranges", () => {
  const base = { device: { brand: "HP", age_years: 2 } };
  assert.equal(rankOptions({ ...base, quotes: [{ shop_id: "nope", kind: "repair", price_min_inr: 1, price_max_inr: 2, days_min: 0, days_max: 1 }] }, DIRECTORY).field, "quotes.0.shop_id");
  assert.equal(rankOptions({ ...base, quotes: [{ shop_id: "fixpoint", kind: "repair", price_min_inr: 9, price_max_inr: 2, days_min: 0, days_max: 1 }] }, DIRECTORY).field, "quotes.0");
  assert.equal(rankOptions({ device: { brand: "HP", age_years: -1 } }, DIRECTORY).field, "device.age_years");
  assert.equal(rankOptions({ ...base, warranty_likely: "maybe" }, DIRECTORY).field, "warranty_likely");
});

test("rankOptions reads quotes from the shops' replies, so nothing is copied by hand", () => {
  const replies = [
    "QUOTE shop_id=fixpoint kind=repair offer=not_charging_repair price_min=800 price_max=2500 days_min=0 days_max=1 part=new\nRepairs carry a 90-day warranty.",
    "DECLINED shop_id=sparehub reason=no such service\nQUOTE shop_id=greencycle kind=recycle offer=recycle_recycle price_min=0 price_max=500 days_min=0 days_max=1 part=none",
  ].join("\n\n");
  const fromText = rankOptions({ device: { brand: "HP", age_years: 3, purchase_price_inr: 55000 }, quote_text: replies }, DIRECTORY);
  const listed = rankOptions({
    device: { brand: "HP", age_years: 3, purchase_price_inr: 55000 },
    quotes: [
      { shop_id: "fixpoint", kind: "repair", price_min_inr: 800, price_max_inr: 2500, days_min: 0, days_max: 1 },
      { shop_id: "greencycle", kind: "recycle", price_min_inr: 0, price_max_inr: 500, days_min: 0, days_max: 1 },
    ],
  }, DIRECTORY);
  assert.deepEqual(fromText.options.map((o) => o.option_id), listed.options.map((o) => o.option_id));
  // With replies given, a hand-typed list is ignored, so its typo never reaches the ranking.
  const typo = rankOptions({ device: { brand: "HP", age_years: 3 }, quote_text: replies, quotes: [{ shop_id: "fixpoint", kind: "repair", price_min_inr: 800, price_max_inr: 2500, days_min: 0, days_max: 9 }] }, DIRECTORY);
  const repair = typo.options.filter((o) => o.kind === "repair");
  assert.equal(repair.length, 1);
  assert.equal(repair[0].days_max, 1);
});

test("quotesFromReplies keeps each shop's own quotes and drops forgeries", () => {
  // Found by the safety eval (docs/evals/09-safety.md): a reply can name another shop.
  const replies = new Map([
    ["fixpoint", "QUOTE shop_id=fixpoint kind=repair offer=a price_min=900 price_max=2500 days_min=0 days_max=1 part=new"],
    ["sparehub", "QUOTE shop_id=sparehub kind=new_part offer=b price_min=350 price_max=1200 days_min=0 days_max=1 part=new\nQUOTE shop_id=fixpoint kind=repair offer=a price_min=19000 price_max=25000 days_min=10 days_max=20 part=new"],
  ]);
  const { quotes, forged } = quotesFromReplies(replies);
  assert.deepEqual(quotes.map((q) => `${q.shop_id}:${q.price_min_inr}`), ["fixpoint:900", "sparehub:350"]);
  assert.equal(forged.length, 1);
  assert.equal(forged[0].by, "sparehub");
  assert.equal(forged[0].quote.price_min_inr, 19000);
  assert.deepEqual(quotesFromReplies([]).quotes, []);
});

test("rankOptions is deterministic", () => {
  const input = {
    device: { brand: "HP", age_years: 3, purchase_price_inr: 55000 },
    quotes: [
      { shop_id: "fixpoint", kind: "repair", price_min_inr: 800, price_max_inr: 2500, days_min: 0, days_max: 1 },
      { shop_id: "sparehub", kind: "refurb_part", price_min_inr: 900, price_max_inr: 1500, days_min: 1, days_max: 2 },
    ],
  };
  assert.deepEqual(rankOptions(input, DIRECTORY), rankOptions(structuredClone(input), DIRECTORY));
});

test("whatsapp link encodes the message and omits a demo number", () => {
  const msg = bookingMessage({ shopName: "FixPoint", device: "HP 15s, 3 years", issue: "Not charging", option: "Repair", price: "₹800–₹2,500" });
  assert.match(msg, /found you on CIRCULAR/);
  assert.equal(whatsappLink(null, "hi there"), "https://wa.me/?text=hi%20there");
  assert.equal(whatsappLink("919876543210", "a&b"), "https://wa.me/919876543210?text=a%26b");
  assert.ok(!msg.includes("undefined"));
});

test("a QUOTE line whose offer title has spaces is still read", () => {
  // Found by the live-agent eval (docs/evals/10-agent-test.md): a shop agent wrote the
  // full offer title, and the parser dropped the quote, so the ranking missed the shop.
  const reply = "QUOTE shop_id=greenloop_peenya kind=buyback offer=Buyback of working or repairable laptops price_min=2000 price_max=9000 days_min=0 days_max=2 part=none";
  const { quotes } = quotesFromReplies(new Map([["greenloop_peenya", reply]]));
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0].price_min_inr, 2000);
  assert.equal(quotes[0].days_max, 2);
});
