// Registers this shop site's operations with the agent runtime. Only the names in the
// manifest's actions.agentTools become model tools, called website_<name>.
import { App } from "./shop-page.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.shopInfoAction());
    actions.register(SiteActions.quoteAction());
    actions.register(SiteActions.bookAction());
  }

  static shopInfoAction() {
    return {
      name: "get_shop_info",
      description: "Read this shop's facts: role, area, hours, address, languages, brands, pickup, shop warranty, data status (real or demo), every service with its price range and turnaround, today's date and the page's links. Call it before answering about the shop, its hours or its services. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static quoteAction() {
    return {
      name: "quote_repair",
      description: "Quote one laptop problem from this shop's published price ranges. Returns status quoted (with price_min_inr, price_max_inr, days_min, days_max per service) or declined (with a reason and alternatives such as a refurbished part, buyback or take-back), plus notes. Changes nothing. Prices are ranges, never final.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["issue"],
        properties: {
          issue: {
            type: "string",
            enum: App.page.issueKeys(),
            description: "The problem, as one issue key.",
          },
          brand: {
            type: "string",
            maxLength: 24,
            description: "The laptop brand, such as HP, if known.",
          },
          age_years: {
            type: "number",
            minimum: 0,
            maximum: 30,
            description: "The laptop's age in years, if known.",
          },
        },
      },
      execute: (args) => App.page.quote(args),
    };
  }

  static bookAction() {
    return {
      name: "book_on_whatsapp",
      description: "Call it only when the visitor asks to book. Opens WhatsApp with a pre-filled booking message for one service, which the visitor sends themselves. The browser asks them to confirm first. Never ask for or pass their name or phone number. Returns what happens next, or ok false with a reason.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["offer_id", "device"],
        properties: {
          offer_id: {
            type: "string",
            enum: App.page.offerIds(),
            description: "The service's offer_id from website_get_shop_info or website_quote_repair.",
          },
          device: {
            type: "string",
            maxLength: 80,
            description: "The laptop as the visitor described it, such as HP 15s, 3 years old.",
          },
          preferred_time: {
            type: "string",
            maxLength: 40,
            description: "When the visitor would like to come, if they said.",
          },
        },
      },
      execute: (args) => App.page.bookOnWhatsApp(args),
    };
  }
}

export const registerActions = SiteActions.registerActions;
