// The CIRCULAR front page: one page object that owns the case (photo notes), the
// warranty guidance, the ranking and the booking. The page's own controls and the
// assistant's site actions call the same methods on App.page.
import { DIRECTORY } from "./network-directory.js";
import { rankOptions } from "./packages/core/decision.js";
import { warrantyGuidance } from "./packages/core/warranty.js";
import { bookingMessage, whatsappLink } from "./packages/core/whatsapp.js";
import { ISSUES } from "./packages/core/shop-schema.js";

const ROLE_LABEL = { repair: "Repair shop", parts: "Parts seller", recycler: "Recycler" };

class FrontPage {
  constructor(directory) {
    this.directory = directory;
    this.photoNotes = "";
    this.decision = null;
    this.decisionInput = null;
    this.version = 0;
    this.lastBooking = null;
  }

  shopIds() {
    return this.directory.map((d) => d.shop_id);
  }

  // State ------------------------------------------------------------------------------

  getState() {
    const now = new Date();
    return {
      today: now.toISOString().slice(0, 10),
      today_text: now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
      network: this.directory.map((d) => ({
        shop_id: d.shop_id,
        name: d.name,
        role: d.role,
        area: d.area,
        city: d.city,
        data_status: d.data_status,
        partner_tool: d.tool,
        page_link: d.page_url,
        whatsapp_available: Boolean(d.whatsapp),
      })),
      issue_keys: Object.keys(ISSUES),
      photo_notes: this.photoNotes || null,
      latest_decision: this.decision ? this.decisionSummary() : null,
      last_booking: this.lastBooking,
      join_link: new URL("join/", document.baseURI).href,
    };
  }

  decisionSummary() {
    const d = this.decision;
    return {
      verdict: d.verdict.headline,
      options: d.options.map((o) => ({
        option_id: o.option_id,
        rank: o.rank,
        title: o.title,
        shop_name: o.shop_name,
        cost: o.cost,
        time: o.time,
        impact: o.impact,
        bookable: o.bookable,
      })),
    };
  }

  setPhotoNotes(text) {
    this.photoNotes = String(text || "").replace(/\s+/g, " ").trim().slice(0, 600);
    this.renderPhotoNotes();
  }

  // Operations ---------------------------------------------------------------------------

  checkWarranty(args) {
    return warrantyGuidance(args);
  }

  /**
   * Rank the options and show them in the decision panel. Replaces only that panel.
   */
  rankOptions(args) {
    const result = rankOptions(args, this.directory);
    if (!result.ok) {
      return result;
    }
    this.decision = result;
    this.decisionInput = structuredClone(args);
    this.version += 1;
    this.renderDecision();
    return { ...result, decision_version: this.version };
  }

  /**
   * The read-only check for a booking: what will be sent, and to whom.
   */
  checkBooking(args) {
    if (!this.decision) {
      return { ok: false, field: "option_id", reason: "There is no decision yet. Rank the options first." };
    }
    const option = this.decision.options.find((o) => o.option_id === args?.option_id);
    if (!option) {
      return { ok: false, field: "option_id", reason: "That option is not in the latest decision." };
    }
    if (!option.bookable) {
      return { ok: false, field: "option_id", reason: `"${option.title}" is not booked with a shop. Pick a repair, resale or recycling option.` };
    }
    const shop = this.directory.find((d) => d.shop_id === option.shop_id);
    const device = String(args.device || "").trim();
    if (device.length < 2) {
      return { ok: false, field: "device", reason: "Say which laptop it is, such as HP 15s, 3 years old." };
    }
    const issue = String(args.problem || "").trim();
    if (issue.length < 2) {
      return { ok: false, field: "problem", reason: "Say what is wrong with it, in a few words." };
    }
    const message = bookingMessage({
      shopName: shop.name,
      device,
      issue,
      option: option.detail || option.title,
      price: option.kind === "buyback" || option.kind === "recycle" ? "" : option.cost,
      preferredTime: args.preferred_time,
    });
    return { ok: true, option, shop, device, message, link: whatsappLink(shop.whatsapp, message), demo: !shop.whatsapp };
  }

  bookOnWhatsApp(args) {
    const check = this.checkBooking(args);
    if (!check.ok) {
      return check;
    }
    let opened = false;
    try {
      opened = Boolean(window.open(check.link, "_blank", "noopener"));
    } catch {
      opened = false;
    }
    this.lastBooking = {
      shop: check.shop.name,
      option: check.option.title,
      whatsapp_opened: opened,
      demo_shop: check.demo,
    };
    this.renderBooking(check, opened);
    return {
      ok: true,
      status: opened ? "whatsapp_opened" : "link_ready",
      what_happens_next: opened
        ? "WhatsApp opened in a new tab with the message. The visitor sends it; the shop confirms the price and time."
        : "The browser blocked the new tab. The decision panel now shows an Open WhatsApp button.",
      shop: check.shop.name,
      option: check.option.title,
      demo_shop: check.demo,
    };
  }

  // Rendering ----------------------------------------------------------------------------

  renderDirectory() {
    const list = document.getElementById("network-list");
    if (!list) return;
    list.replaceChildren(...this.directory.map((d) => {
      const li = document.createElement("li");
      li.className = `site site-${d.role}`;
      const a = document.createElement("a");
      a.href = d.page_url;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = d.name;
      const meta = document.createElement("span");
      meta.className = "site-meta";
      meta.textContent = `${ROLE_LABEL[d.role]} · ${d.area}`;
      const badge = document.createElement("span");
      badge.className = `badge ${d.data_status}`;
      badge.textContent = d.data_status === "demo" ? "Demo data" : "Owner-verified";
      const origin = document.createElement("code");
      origin.textContent = new URL(d.page_url).host;
      li.append(a, meta, badge, origin);
      return li;
    }));
  }

  renderPhotoNotes() {
    const box = document.getElementById("photo-notes");
    if (!box) return;
    box.textContent = this.photoNotes ? `Photo notes: ${this.photoNotes}` : "";
    box.hidden = !this.photoNotes;
  }

  renderDecision() {
    const panel = document.getElementById("decision");
    if (!panel) return;
    const d = this.decision;
    panel.hidden = false;
    document.getElementById("decision-verdict").textContent = d.verdict.headline;
    const why = document.getElementById("decision-why");
    why.replaceChildren(...d.verdict.why.map((w) => Object.assign(document.createElement("li"), { textContent: w })));

    const list = document.getElementById("decision-options");
    const max = Math.max(...d.options.map((o) => o.score), 1);
    list.replaceChildren(...d.options.map((o) => {
      const li = document.createElement("li");
      li.className = `option outcome-${o.outcome}${o.rank === 1 ? " top" : ""}`;
      const head = document.createElement("div");
      head.className = "option-head";
      const title = document.createElement("strong");
      title.textContent = `${o.rank}. ${o.title}`;
      const where = document.createElement("span");
      where.className = "option-where";
      where.textContent = o.shop_name ? `${o.shop_name}${o.data_status === "demo" ? " (demo)" : ""}` : o.detail;
      head.append(title, where);
      const bar = document.createElement("div");
      bar.className = "score";
      bar.style.setProperty("--w", `${Math.round((o.score / max) * 100)}%`);
      bar.setAttribute("aria-label", `Score ${o.score} of 100`);
      bar.textContent = `${o.score}`;
      const facts = document.createElement("dl");
      facts.className = "option-facts";
      for (const [k, v] of [["Cost", o.cost], ["Per year of use", o.cost_per_year], ["Time", o.time], ["Impact", o.impact]]) {
        facts.append(Object.assign(document.createElement("dt"), { textContent: k }), Object.assign(document.createElement("dd"), { textContent: v }));
      }
      const reasons = document.createElement("ul");
      reasons.className = "option-reasons";
      reasons.replaceChildren(...o.reasons.map((r) => Object.assign(document.createElement("li"), { textContent: r })));
      li.append(head, bar, facts, reasons);
      return li;
    }));

    const assumptions = document.getElementById("decision-assumptions");
    assumptions.replaceChildren(...d.assumptions.map((a) => Object.assign(document.createElement("li"), { textContent: a })));
    const sources = document.getElementById("decision-sources");
    sources.replaceChildren(...d.sources.map((s) => {
      const li = document.createElement("li");
      if (s.url) {
        const a = Object.assign(document.createElement("a"), { href: s.url, textContent: s.title, target: "_blank", rel: "noopener" });
        li.append(a, document.createTextNode(`: ${s.finding}`));
      } else {
        li.textContent = `${s.title}: ${s.finding}`;
      }
      return li;
    }));
    document.getElementById("booking-result").replaceChildren();
  }

  renderBooking(check, opened) {
    const box = document.getElementById("booking-result");
    if (!box) return;
    box.replaceChildren();
    const p = document.createElement("p");
    p.textContent = opened
      ? `WhatsApp opened in a new tab for ${check.shop.name}. Send the message there; the shop confirms the price and time.`
      : `Your message to ${check.shop.name} is ready.`;
    const a = Object.assign(document.createElement("a"), { className: "button", href: check.link, target: "_blank", rel: "noopener", textContent: "Open WhatsApp" });
    const pre = Object.assign(document.createElement("pre"), { className: "message", textContent: check.message });
    box.append(p, a, pre);
    if (check.demo) {
      box.append(Object.assign(document.createElement("p"), { className: "hint", textContent: "Demo shop: no real number, so WhatsApp asks you to pick a recipient." }));
    }
  }
}

export class App {
  static page = new FrontPage(DIRECTORY);
}

if (typeof document !== "undefined" && document.getElementById("network-list")) {
  App.page.renderDirectory();
}
