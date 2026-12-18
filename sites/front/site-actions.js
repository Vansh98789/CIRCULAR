// Registers the CIRCULAR front site's operations with the agent runtime.
import { App } from "./front-page.js";
import { DAMAGE_TYPES } from "./packages/core/warranty.js";
import { QUOTE_KINDS, WARRANTY_LIKELY } from "./packages/core/decision.js";

// Shared with bridge/bridge-actions.js, so both sides take the same input.
export const WARRANTY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["brand", "age_months", "damage_type"],
  properties: {
    brand: { type: "string", maxLength: 24, description: "The laptop brand, such as HP." },
    age_months: { type: "integer", minimum: 0, maximum: 360, description: "The laptop's age in months, from the visitor." },
    damage_type: { type: "string", enum: DAMAGE_TYPES, description: "defect (stopped working by itself), accidental (dropped or cracked), liquid, wear (battery, keys) or unknown." },
    has_extended_warranty: { type: "boolean", description: "True only if the visitor said they bought an extended warranty." },
    has_accident_cover: { type: "boolean", description: "True only if the visitor said they have accidental damage cover." },
  },
};

export function rankSchema(shopIds) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["device", "quote_text"],
    properties: {
      quote_text: { type: "string", maxLength: 8000, description: "Every site's reply, pasted unchanged, one after another. The site reads the QUOTE lines itself, so never retype or summarize them." },
      problem: { type: "string", maxLength: 120, description: "What is wrong, in the visitor's words, such as Won't charge." },
      device: {
        type: "object",
        additionalProperties: false,
        required: ["brand", "age_years"],
        properties: {
          brand: { type: "string", maxLength: 24, description: "The laptop brand." },
          age_years: { type: "number", minimum: 0, maximum: 30, description: "Age in years, from the visitor." },
          purchase_price_inr: { type: "integer", minimum: 5000, maximum: 1000000, description: "What it cost new, in rupees, only if the visitor said." },
          replacement_price_inr: { type: "integer", minimum: 5000, maximum: 1000000, description: "What a replacement would cost, only if the visitor said." },
        },
      },
      warranty_likely: { type: "string", enum: WARRANTY_LIKELY, description: "The likely field from website_check_warranty." },
      quotes: {
        type: "array",
        maxItems: 24,
        description: "Optional. Leave it out: quote_text already carries every quote.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["shop_id", "kind", "price_min_inr", "price_max_inr", "days_min", "days_max"],
          properties: {
            shop_id: { type: "string", enum: shopIds, description: "shop_id from the QUOTE line." },
            kind: { type: "string", enum: QUOTE_KINDS, description: "kind from the QUOTE line." },
            label: { type: "string", maxLength: 80, description: "What the service is, in a few words." },
            price_min_inr: { type: "integer", minimum: 0, maximum: 1000000, description: "price_min from the QUOTE line." },
            price_max_inr: { type: "integer", minimum: 0, maximum: 1000000, description: "price_max from the QUOTE line." },
            days_min: { type: "integer", minimum: 0, maximum: 60, description: "days_min from the QUOTE line." },
            days_max: { type: "integer", minimum: 0, maximum: 60, description: "days_max from the QUOTE line." },
          },
        },
      },
    },
  };
}

export const RANK_DESCRIPTION = "Rank what to do with the laptop: repair, a refurbished part, warranty, resell, recycle or buy new, by cost per year of use, time and carbon. Pass the device, the warranty result and quote_text: the sites' replies pasted unchanged. Returns a verdict, ranked options with option_id, cost, time, impact, flags, reasons and bookable, plus assumptions and sources. Never rank yourself.";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.caseAction());
    actions.register(SiteActions.warrantyAction());
    actions.register(SiteActions.rankAction());
    actions.register(SiteActions.bookAction());
  }

  static caseAction() {
    return {
      name: "get_case",
      description: "Read the case: today's date, the CIRCULAR network's sites (shop_id, name, role, area, data_status, partner_tool, page_link), the issue keys, photo notes the visitor added, the latest decision and the last booking. Call it first in each turn. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static warrantyAction() {
    return {
      name: "check_warranty",
      description: "Rules-based warranty guidance for a laptop in India: likely_covered, possibly_covered or likely_not_covered, with reasons, next steps, the brand's official warranty page and consumer-rights links. Guidance only, not a serial-number check. Changes nothing.",
      effect: "read",
      inputSchema: WARRANTY_SCHEMA,
      execute: (args) => App.page.checkWarranty(args),
    };
  }

  static rankAction() {
    return {
      name: "rank_options",
      description: `${RANK_DESCRIPTION} Also shows the ranking in the page's decision panel, replacing the previous one.`,
      effect: "write",
      inputSchema: rankSchema(App.page.shopIds()),
      execute: (args) => App.page.rankOptions(args),
    };
  }

  static bookAction() {
    return {
      name: "book_on_whatsapp",
      description: "Call it only when the visitor asks to book. Opens WhatsApp with a pre-filled message to the shop of one bookable option from the latest decision, which the visitor sends themselves. The browser asks them to confirm first. Never ask for or pass their name or phone number. Returns what happens next, or ok false with a reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["option_id", "device", "problem"],
        properties: {
          option_id: { type: "string", maxLength: 80, description: "option_id of a bookable option from website_rank_options." },
          device: { type: "string", maxLength: 80, description: "The laptop, such as HP 15s, 3 years old." },
          problem: { type: "string", maxLength: 120, description: "What is wrong, in the visitor's words." },
          preferred_time: { type: "string", maxLength: 40, description: "When the visitor would like to go, if they said." },
        },
      },
      execute: (args) => App.page.bookOnWhatsApp(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
