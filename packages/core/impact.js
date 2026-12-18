// Environmental figures used by the CIRCULAR decision view.
//
// Every number here has a source or is marked as an assumption, and the decision view
// shows both. These are estimates for comparing options, not a carbon audit.

export const SOURCES = {
  dell_pcf: {
    title: "Dell product carbon footprint reports (Dell 14 DC14255, Dell Pro 14 PC14255, Dell Pro 15 Essential, Dell 15 DC15255)",
    url: "https://www.delltechnologies.com/asset/en-my/products/laptops-and-2-in-1s/technical-support/dell-15-dc15255-laptop-pcf-report.pdf",
    finding: "Total footprints of 96.8 to 170 kg CO2e per laptop (EU baseline).",
  },
  ewaste_rules: {
    title: "E-Waste (Management) Rules, 2022, CPCB EPR portal",
    url: "https://eprewaste.cpcb.gov.in/",
    finding: "In force since 1 April 2023. Recyclers and refurbishers must be registered on the CPCB portal.",
  },
  assumption_mass: {
    title: "CIRCULAR assumption",
    url: null,
    finding: "A typical 14 to 15 inch laptop weighs about 1.4 to 2.2 kg; CIRCULAR uses 1.8 kg.",
  },
};

// A new laptop's lifetime footprint, from the Dell reports above.
export const NEW_LAPTOP_FOOTPRINT_KG = { min: 97, max: 170 };

// What CIRCULAR counts as avoided when a laptop keeps working instead of being replaced.
// The low end of the range is used so the estimate does not overstate the saving. Repair
// has its own small footprint (parts, transport) that is not subtracted.
export const AVOIDED_CO2E_KG = 100;

export const LAPTOP_MASS_KG = 1.8;

// CIRCULAR assumption: a laptop is useful for about 6 years. A repair is credited only
// with the share of a new laptop's footprint that the extra years of use defer.
export const EXPECTED_LIFE_YEARS = 6;

/**
 * Years of use a repaired laptop is expected to have left, at least 1.
 *
 * :param ageYears: The laptop's age.
 * :return: Years, from 1 to EXPECTED_LIFE_YEARS.
 */
export function remainingYears(ageYears) {
  return Math.max(1, Math.min(EXPECTED_LIFE_YEARS, EXPECTED_LIFE_YEARS - ageYears));
}

/**
 * Estimate the impact of one outcome.
 *
 * :param outcome: "keep" (the laptop keeps working: repair, warranty, part swap),
 *   "reuse" (someone else uses it: resale, buyback), "recycle" (certified recycler),
 *   or "replace" (buy new and the old one goes nowhere known).
 * :param ageYears: The laptop's age, used for "keep".
 * :return: {co2e_avoided_kg, ewaste_avoided_kg, label, basis}
 */
export function impactOf(outcome, ageYears = 0) {
  switch (outcome) {
    case "keep": {
      const years = remainingYears(ageYears);
      const kg = Math.round((AVOIDED_CO2E_KG * years) / EXPECTED_LIFE_YEARS);
      return {
        co2e_avoided_kg: kg,
        ewaste_avoided_kg: LAPTOP_MASS_KG,
        label: `≈${kg} kg CO2e and ${LAPTOP_MASS_KG} kg of e-waste avoided`,
        basis: `About ${years} more year${years === 1 ? "" : "s"} of use before a new laptop is needed.`,
      };
    }
    case "reuse":
      return {
        co2e_avoided_kg: Math.round(AVOIDED_CO2E_KG / 2),
        ewaste_avoided_kg: LAPTOP_MASS_KG,
        label: `≈${Math.round(AVOIDED_CO2E_KG / 2)} kg CO2e avoided, laptop reused`,
        basis: "You buy new, but the old laptop or its parts replace someone else's purchase. Counted at half.",
      };
    case "recycle":
      return {
        co2e_avoided_kg: 0,
        ewaste_avoided_kg: LAPTOP_MASS_KG,
        label: `${LAPTOP_MASS_KG} kg kept out of informal scrap`,
        basis: "A registered recycler recovers materials safely. You still buy new.",
      };
    default:
      return {
        co2e_avoided_kg: 0,
        ewaste_avoided_kg: 0,
        label: "No saving: a new laptop is made",
        basis: "Baseline for comparison.",
      };
  }
}
