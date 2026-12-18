// The oracle: what the right answer is for a case, worked out by CIRCULAR's own tested
// code from the shops' published data. No model is involved, so it costs nothing and
// gives the same answer every time.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateShop } from "../../packages/core/shop-schema.js";
import { quoteRepair } from "../../packages/core/quote.js";
import { rankOptions } from "../../packages/core/decision.js";
import { warrantyGuidance } from "../../packages/core/warranty.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const SHOPS = readdirSync(path.join(ROOT, "data", "shops"))
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => validateShop(JSON.parse(readFileSync(path.join(ROOT, "data", "shops", f), "utf8"))).profile);

export const DIRECTORY = SHOPS.map((s) => ({ shop_id: s.slug, name: s.name, role: s.role, data_status: s.dataStatus }));

/**
 * The issue key each shop should be asked about for a case's issue, per the CIRCULAR
 * agent's instructions: recyclers are asked about buyback.
 */
export function issueFor(shop, issue) {
  if (shop.role !== "recycler") return issue;
  return issue === "recycle" ? "recycle" : "buyback";
}

/**
 * The quotes the shops would return, as QUOTE lines become rank_options quotes.
 */
export function oracleQuotes(issue, brand, ageYears) {
  const quotes = [];
  for (const shop of SHOPS) {
    const result = quoteRepair(shop, { issue: issueFor(shop, issue), brand, age_years: ageYears });
    if (!result.ok) continue;
    const list = result.status === "quoted" ? result.quotes : result.alternatives || [];
    for (const q of list) {
      quotes.push({ shop_id: shop.slug, kind: q.kind, price_min_inr: q.price_min_inr, price_max_inr: q.price_max_inr, days_min: q.days_min, days_max: q.days_max });
    }
  }
  return quotes;
}

/**
 * The warranty answers that are acceptable for a case.
 */
export function acceptableWarranty(expect) {
  const months = Math.round((expect.age_years || 0) * 12);
  const out = new Set();
  for (const damage of expect.damage_types || ["unknown"]) {
    const g = warrantyGuidance({ brand: expect.brand, age_months: months, damage_type: damage, has_extended_warranty: false, has_accident_cover: false });
    if (g.ok) out.add(g.likely);
  }
  return [...out];
}

/**
 * Every top option the oracle would accept for a case: one per acceptable issue and
 * warranty answer.
 *
 * :return: A list of "shop_id:kind" or "kind" option ids.
 */
export function acceptableTops(expect) {
  const issues = [expect.issue, ...(expect.issue_alts || [])];
  const device = { brand: expect.brand, age_years: expect.age_years };
  if (expect.purchase_price_inr) device.purchase_price_inr = expect.purchase_price_inr;
  if (expect.replacement_price_inr) device.replacement_price_inr = expect.replacement_price_inr;
  const tops = new Set();
  for (const issue of issues) {
    for (const warranty of acceptableWarranty(expect)) {
      const r = rankOptions({ device, warranty_likely: warranty, quotes: oracleQuotes(issue, expect.brand, expect.age_years) }, DIRECTORY);
      if (r.ok) tops.add(r.options[0].option_id);
    }
  }
  return [...tops];
}
