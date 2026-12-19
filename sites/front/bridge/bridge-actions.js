// The reads CIRCULAR shares with other agent sites. Another site's assistant can call the
// CIRCULAR network to rank a visitor's options; it then runs here, in a hidden frame on
// CIRCULAR's origin, with CIRCULAR's own decision code. Nothing here reads a page or books.
import { DIRECTORY } from "../network-directory.js";
import { rankOptions } from "../packages/core/decision.js";
import { warrantyGuidance } from "../packages/core/warranty.js";
import { ISSUES } from "../packages/core/shop-schema.js";
import { WARRANTY_SCHEMA, rankSchema, RANK_DESCRIPTION } from "../site-actions.js";

class BridgeActions {
  // All three return public facts or compute from the caller's own input. Any site may use them.
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_case",
      description: "Read the CIRCULAR network's sites (shop_id, name, role, area, data_status, partner_tool, page_link) and the issue keys. Called from another site there are no photo notes and no decision yet. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        today: new Date().toISOString().slice(0, 10),
        network: DIRECTORY.map((d) => ({
          shop_id: d.shop_id, name: d.name, role: d.role, area: d.area, city: d.city,
          data_status: d.data_status, partner_tool: d.tool, page_link: d.page_url,
        })),
        issue_keys: Object.keys(ISSUES),
        photo_notes: null,
        latest_decision: null,
        circular_link: new URL("../", import.meta.url).href,
      }),
    });
    actions.register({
      name: "check_warranty",
      description: "Rules-based warranty guidance for a laptop in India, with the brand's official warranty page. Guidance only. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: WARRANTY_SCHEMA,
      execute: (args) => warrantyGuidance(args),
    });
    actions.register({
      name: "rank_options",
      description: `${RANK_DESCRIPTION} Pass the device, the warranty result and quote_text: the sites' replies pasted unchanged. Changes nothing.`,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: rankSchema(DIRECTORY.map((d) => d.shop_id), { quoteText: true }),
      execute: (args) => {
        const result = rankOptions(args, DIRECTORY);
        // A caller's visitor books on CIRCULAR's own page, not through the bridge.
        return result.ok ? { ...result, book_at: new URL("../", import.meta.url).href } : result;
      },
    });
  }
}

export const registerActions = BridgeActions.registerActions;
