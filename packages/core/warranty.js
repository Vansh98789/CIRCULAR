// Rules-based warranty guidance for laptops sold in India.
//
// This is guidance, not a legal opinion and not a warranty check. It tells the visitor
// what usually applies and sends them to the brand's own warranty page, which is the
// only source that knows their serial number. CIRCULAR's manufacturer step is a clearly
// labelled stand-in: big brands do not publish agent networks.

export const BRAND_LINKS = {
  hp: { name: "HP", url: "https://support.hp.com/in-en/check-warranty" },
  dell: { name: "Dell", url: "https://www.dell.com/support/home/en-in" },
  lenovo: { name: "Lenovo", url: "https://pcsupport.lenovo.com/in/en/" },
  asus: { name: "ASUS", url: "https://www.asus.com/in/support/" },
  acer: { name: "Acer", url: "https://www.acer.com/in-en/support" },
  apple: { name: "Apple", url: "https://checkcoverage.apple.com/in/en/" },
  msi: { name: "MSI", url: "https://www.msi.com/support" },
  samsung: { name: "Samsung", url: "https://www.samsung.com/in/support/" },
};

export const CONSUMER_LINKS = [
  {
    title: "Right to Repair portal (Department of Consumer Affairs)",
    url: "https://righttorepairindia.gov.in/",
    why: "Brands list their repair, spare-part and service-centre information here.",
  },
  {
    title: "National Consumer Helpline",
    url: "https://consumerhelpline.gov.in/",
    why: "File a grievance if a seller or brand refuses a valid warranty claim (Consumer Protection Act, 2019).",
  },
];

export const DAMAGE_TYPES = ["defect", "accidental", "liquid", "wear", "unknown"];

// Most laptop brands in India sell a 12-month standard warranty, often extendable. The
// visitor's invoice and the brand's page decide; this number only frames the guidance.
export const TYPICAL_STANDARD_MONTHS = 12;

/**
 * Give warranty guidance for one laptop problem.
 *
 * :param input: {brand, age_months, damage_type, has_extended_warranty?, has_accident_cover?}
 * :return: {ok, likely: "likely_covered"|"possibly_covered"|"likely_not_covered"|"unknown",
 *   summary, reasons, next_steps, official_link, consumer_links, disclaimer}
 *   or {ok: false, field, reason}.
 */
export function warrantyGuidance(input) {
  const brandKey = String(input?.brand || "").trim().toLowerCase();
  const age = Number(input?.age_months);
  if (!Number.isFinite(age) || age < 0 || age > 360) {
    return { ok: false, field: "age_months", reason: "Give the laptop's age in months, 0 to 360." };
  }
  const damage = DAMAGE_TYPES.includes(input?.damage_type) ? input.damage_type : null;
  if (!damage) {
    return { ok: false, field: "damage_type", reason: `damage_type must be one of: ${DAMAGE_TYPES.join(", ")}.` };
  }
  const extended = input?.has_extended_warranty === true;
  const accident = input?.has_accident_cover === true;
  const link = BRAND_LINKS[brandKey] || null;
  const reasons = [];
  let likely = "unknown";

  const inStandard = age < TYPICAL_STANDARD_MONTHS;
  const inAny = inStandard || extended;

  if (damage === "accidental" || damage === "liquid") {
    if (accident && inAny) {
      likely = "possibly_covered";
      reasons.push("Standard warranties exclude accidental and liquid damage, but you said you have accidental damage cover.");
    } else {
      likely = "likely_not_covered";
      reasons.push("Standard manufacturer warranties usually exclude accidental and liquid damage.");
    }
  } else if (damage === "wear") {
    likely = inAny ? "possibly_covered" : "likely_not_covered";
    reasons.push("Batteries and wear parts often have shorter or conditional cover. Check the brand's terms.");
  } else if (damage === "defect") {
    likely = inAny ? "likely_covered" : "likely_not_covered";
    reasons.push(inStandard
      ? `The laptop is under ${TYPICAL_STANDARD_MONTHS} months old, the usual standard warranty period.`
      : extended
        ? "You said you have an extended warranty."
        : `The laptop is ${age} months old, past the usual ${TYPICAL_STANDARD_MONTHS}-month standard warranty.`);
  } else {
    likely = inAny ? "possibly_covered" : "likely_not_covered";
    reasons.push("The cause is not known yet. A service centre decides after inspection.");
  }

  const nextSteps = [];
  if (likely === "likely_covered" || likely === "possibly_covered") {
    nextSteps.push("Check the serial number on the brand's official warranty page before paying any shop.");
    nextSteps.push("Opening the laptop at an independent shop can void a valid warranty. Ask the brand first.");
  } else {
    nextSteps.push("An independent repair shop is usually the cheaper route for a laptop out of warranty.");
  }
  if (!link) {
    nextSteps.push("Find the brand's support page on the Right to Repair portal.");
  }

  const summaries = {
    likely_covered: "Likely covered by the manufacturer's warranty.",
    possibly_covered: "Possibly covered. Check with the brand.",
    likely_not_covered: "Likely not covered by the manufacturer's warranty.",
    unknown: "Not enough information.",
  };

  return {
    ok: true,
    likely,
    summary: summaries[likely],
    reasons,
    next_steps: nextSteps,
    official_link: link ? { brand: link.name, url: link.url } : null,
    consumer_links: CONSUMER_LINKS,
    disclaimer: "Guidance only, based on typical terms. The brand's warranty page and your invoice decide.",
  };
}
