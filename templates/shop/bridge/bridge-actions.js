// The reads this shop shares with other agent sites through its action bridge. When
// another site's assistant (such as CIRCULAR's) calls this shop, these run in a hidden
// frame on this shop's origin, with this shop's own data and quote code. The frame has
// no page, so nothing here reads the DOM, and nothing here can book.
import { SHOP } from "../shop-data.js";
import { shopInfo, quoteRepair } from "../lib/quote.js";
import { ISSUES } from "../lib/shop-schema.js";

class BridgeActions {
  // Both reads return only what the public page shows: the owner's published services,
  // price ranges and hours. So any site may read them.
  static EVERY_SITE = ["*"];

  static PAGE = new URL("../", import.meta.url).href;

  static registerActions(actions) {
    actions.register(BridgeActions.shopInfoAction());
    actions.register(BridgeActions.quoteAction());
  }

  static shopInfoAction() {
    return {
      name: "get_shop_info",
      description: "Read this shop's facts: role, area, hours, languages, brands, pickup, shop warranty, data status (real or demo), every service with its price range and turnaround, and the shop's page link. Call it before answering about the shop or its services. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({ ...shopInfo(SHOP), page_url: BridgeActions.PAGE, booking_section: `${BridgeActions.PAGE}#book` }),
    };
  }

  static quoteAction() {
    return {
      name: "quote_repair",
      description: "Quote one laptop problem from this shop's published price ranges. Returns status quoted (with price_min_inr, price_max_inr, days_min, days_max per service) or declined (with a reason and alternatives such as a refurbished part, buyback or take-back), plus notes. Changes nothing. Prices are ranges, never final.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["issue"],
        properties: {
          issue: { type: "string", enum: Object.keys(ISSUES), description: "The problem, as one issue key." },
          brand: { type: "string", maxLength: 24, description: "The laptop brand, such as HP, if known." },
          age_years: { type: "number", minimum: 0, maximum: 30, description: "The laptop's age in years, if known." },
        },
      },
      execute: (args) => ({ ...quoteRepair(SHOP, args), page_url: BridgeActions.PAGE }),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
