// Shop profile schema for CIRCULAR participant sites.
//
// One profile describes one independently owned site: a repair shop, a parts seller or a
// recycler. The same function validates a profile in the Node build, in the shop site
// itself and in the Join CIRCULAR starter kit, so every generated site follows one set of
// rules. It returns {ok, errors, profile} and never throws on bad input.

export const ROLES = ["repair", "parts", "recycler"];

export const DATA_STATUS = ["real", "demo"];

// The issues CIRCULAR understands for laptops. A shop lists the ones it handles.
export const ISSUES = {
  not_charging: "Not charging / charging port",
  battery: "Battery drains fast or swollen",
  screen: "Cracked or dead screen",
  keyboard: "Keyboard or touchpad",
  liquid_damage: "Liquid spill",
  no_power: "Does not turn on (motherboard)",
  slow_storage: "Slow, or storage upgrade (SSD)",
  overheating: "Overheating or fan noise",
  hinge_body: "Broken hinge or body",
  software: "Software, OS reinstall or virus",
  data_recovery: "Data recovery",
  buyback: "Buys old or broken laptops",
  recycle: "Certified e-waste take-back",
};

export const OFFER_KINDS = ["repair", "refurb_part", "new_part", "buyback", "recycle"];

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const SLUG_RE = /^[a-z][a-z0-9_]{2,47}$/;
const PHONE_RE = /^91[6-9][0-9]{9}$/;
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const MAX_OFFERS = 40;

/**
 * Turn a shop name into a network-safe slug, such as "fixpoint_koramangala".
 *
 * Only ASCII letters, digits and "_" are kept, so the network name survives in a URL
 * unchanged (conformance check R1 warns about other characters).
 *
 * :param name: The shop name.
 * :param area: The area, added to keep slugs unique within a city.
 * :return: A slug of 3 to 48 characters.
 */
export function slugify(name, area = "") {
  const base = `${name} ${area}`
    .normalize("NFKD")
    .replace(/[^\x00-\x7F]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_+/g, "_");
  let slug = base || "shop";
  if (!/^[a-z]/.test(slug)) {
    slug = `shop_${slug}`;
  }
  return slug.slice(0, 48).replace(/_+$/, "");
}

/**
 * Normalize an Indian WhatsApp number to the digits wa.me expects, such as "919876543210".
 *
 * :param raw: What the owner typed, such as "+91 98765 43210" or "098765 43210".
 * :return: The digits, or null when it is not a valid Indian mobile number.
 */
export function normalizeWhatsApp(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return null;
  }
  let digits = String(raw).replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  return PHONE_RE.test(digits) ? digits : null;
}

function text(value, max) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function int(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return Number.isInteger(n) ? n : null;
}

/**
 * Validate and normalize a shop profile.
 *
 * :param input: The raw profile, from a JSON file or the kit's form.
 * :return: {ok, errors: [{field, reason}], profile}. profile is the normalized copy,
 *   also when ok is false, so a form can show what it kept.
 */
export function validateShop(input) {
  const errors = [];
  const fail = (field, reason) => errors.push({ field, reason });
  const raw = input && typeof input === "object" ? input : {};

  const name = text(raw.name, 60);
  if (name.length < 2) fail("name", "Enter the shop name (2 to 60 characters).");
  const area = text(raw.area, 60);
  if (area.length < 2) fail("area", "Enter the area or locality, such as Koramangala.");
  const city = text(raw.city, 40);
  if (city.length < 2) fail("city", "Enter the city.");
  const role = ROLES.includes(raw.role) ? raw.role : null;
  if (!role) fail("role", `Choose one of: ${ROLES.join(", ")}.`);
  const dataStatus = DATA_STATUS.includes(raw.dataStatus) ? raw.dataStatus : "demo";

  let slug = text(raw.slug, 48) || slugify(name, area);
  if (!SLUG_RE.test(slug)) {
    fail("slug", "The site id must start with a letter and use only a-z, 0-9 and _ (3 to 48 characters).");
  }

  let whatsapp = null;
  if (raw.whatsapp !== undefined && raw.whatsapp !== null && raw.whatsapp !== "") {
    whatsapp = normalizeWhatsApp(raw.whatsapp);
    if (!whatsapp) fail("whatsapp", "Enter a 10-digit Indian mobile number, such as 98765 43210.");
  }
  if (dataStatus === "real" && !whatsapp) {
    fail("whatsapp", "A real shop needs a WhatsApp number so customers can confirm.");
  }

  const tagline = text(raw.tagline, 120);
  const address = text(raw.address, 160);
  const languages = Array.isArray(raw.languages)
    ? raw.languages.map((l) => text(l, 20)).filter(Boolean).slice(0, 6)
    : [];
  const brands = Array.isArray(raw.brands)
    ? raw.brands.map((b) => text(b, 24)).filter(Boolean).slice(0, 16)
    : [];
  const pickup = raw.pickup === true;
  const warrantyDays = int(raw.repairWarrantyDays);
  if (raw.repairWarrantyDays !== undefined && raw.repairWarrantyDays !== null && raw.repairWarrantyDays !== ""
      && (warrantyDays === null || warrantyDays < 0 || warrantyDays > 730)) {
    fail("repairWarrantyDays", "Repair warranty must be 0 to 730 days.");
  }

  const hours = {};
  const rawHours = raw.hours && typeof raw.hours === "object" ? raw.hours : {};
  for (const day of DAYS) {
    const slot = rawHours[day];
    if (slot === undefined || slot === null || slot === "closed") {
      hours[day] = "closed";
      continue;
    }
    const open = text(slot.open, 5);
    const close = text(slot.close, 5);
    if (!TIME_RE.test(open) || !TIME_RE.test(close) || open >= close) {
      fail(`hours.${day}`, `Opening hours for ${day} must be HH:MM to a later HH:MM, or closed.`);
      hours[day] = "closed";
    } else {
      hours[day] = { open, close };
    }
  }

  const offers = [];
  const rawOffers = Array.isArray(raw.offers) ? raw.offers : [];
  if (!rawOffers.length) fail("offers", "Add at least one service with a price range.");
  if (rawOffers.length > MAX_OFFERS) fail("offers", `Add at most ${MAX_OFFERS} services.`);
  const seen = new Set();
  rawOffers.slice(0, MAX_OFFERS).forEach((offer, i) => {
    const where = `offers.${i}`;
    const o = offer && typeof offer === "object" ? offer : {};
    const issue = Object.hasOwn(ISSUES, o.issue) ? o.issue : null;
    if (!issue) fail(`${where}.issue`, "Choose an issue from the list.");
    const kind = OFFER_KINDS.includes(o.kind) ? o.kind : "repair";
    const label = text(o.label, 80) || (issue ? ISSUES[issue] : "");
    const priceMin = int(o.priceMin);
    const priceMax = int(o.priceMax);
    if (priceMin === null || priceMax === null || priceMin < 0 || priceMax < priceMin || priceMax > 500000) {
      fail(`${where}.price`, "Price range must be whole rupees, with the lowest not above the highest (max 5,00,000).");
    }
    const daysMin = int(o.daysMin);
    const daysMax = int(o.daysMax);
    if (daysMin === null || daysMax === null || daysMin < 0 || daysMax < daysMin || daysMax > 60) {
      fail(`${where}.days`, "Turnaround must be whole days, with the lowest not above the highest (max 60).");
    }
    const id = `${issue || "x"}_${kind}`;
    if (seen.has(id)) fail(`${where}.issue`, `The same issue and kind is listed twice (${id}).`);
    seen.add(id);
    offers.push({
      id,
      issue,
      kind,
      label,
      priceMin: priceMin ?? 0,
      priceMax: priceMax ?? 0,
      daysMin: daysMin ?? 0,
      daysMax: daysMax ?? 0,
      partCondition: ["new", "refurbished", "used", "none"].includes(o.partCondition) ? o.partCondition : "none",
      brands: Array.isArray(o.brands) ? o.brands.map((b) => text(b, 24)).filter(Boolean).slice(0, 16) : [],
      note: text(o.note, 160),
    });
  });

  const certification = text(raw.certification, 120);
  if (role === "recycler" && dataStatus === "real" && !certification) {
    fail("certification", "A real recycler must give its CPCB registration or authorisation number.");
  }

  const profile = {
    slug,
    name,
    tagline,
    role,
    dataStatus,
    city,
    area,
    address,
    whatsapp,
    languages,
    brands,
    pickup,
    repairWarrantyDays: warrantyDays ?? 0,
    certification,
    hours,
    offers,
  };
  return { ok: errors.length === 0, errors, profile };
}

/**
 * Format a rupee amount the Indian way, such as "₹12,500".
 *
 * :param amount: Whole rupees.
 * :return: The formatted amount.
 */
export function inr(amount) {
  const n = Math.round(Number(amount) || 0);
  const s = String(Math.abs(n));
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}₹${rest ? `${rest},${last3}` : last3}`;
}

/**
 * Format a price range, such as "₹1,800–₹3,500".
 */
export function inrRange(min, max) {
  return min === max ? inr(min) : `${inr(min)}–${inr(max)}`;
}

/**
 * Format a turnaround range, such as "same day" or "2–4 days".
 */
export function daysRange(min, max) {
  if (max === 0) return "same day";
  if (min === max) return `${min} day${min === 1 ? "" : "s"}`;
  if (min === 0) return `same day to ${max} day${max === 1 ? "" : "s"}`;
  return `${min}–${max} days`;
}
