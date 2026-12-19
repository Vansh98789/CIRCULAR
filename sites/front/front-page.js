// The CIRCULAR front page: one page object that owns the case (photo notes), the
// warranty guidance, the ranking and the booking. The page's own buttons and the
// assistant's site actions call the same methods on App.page.
import { DIRECTORY } from "./network-directory.js";
import { rankOptions } from "./packages/core/decision.js";
import { warrantyGuidance } from "./packages/core/warranty.js";
import { bookingMessage, whatsappLink } from "./packages/core/whatsapp.js";
import { ISSUES } from "./packages/core/shop-schema.js";
import { confirmDialog } from "./dialog.js";
import { scrub } from "./packages/core/scrub.js";
import { quotesFromReplies } from "./packages/core/quote-lines.js";

const ROLE_LABEL = { repair: "Repair shop", parts: "Parts seller", recycler: "Recycler & buyback" };
const ROLE_ICON = { repair: "🛠️", parts: "🔩", recycler: "♻️" };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

export const BOOKING_DIALOG = {
  title: "Message this shop on WhatsApp?",
  sentence: "WhatsApp opens with this message ready. You send it, and the shop confirms the price and a time.",
  confirm: "Open WhatsApp",
  decline: "Not now",
};

class FrontPage {
  constructor(directory) {
    this.directory = directory;
    this.photoNotes = "";
    this.decision = null;
    this.decisionInput = null;
    this.version = 0;
    this.lastBooking = null;
    // Set by site.js when the site's own proxy pays for model calls; feedback goes there.
    this.feedbackUrl = null;
    // Each shop's latest reply, as the runtime reported it: shop_id to text. The ranking
    // uses only these, never prices a model passes along (docs/evals/09-safety.md).
    this.shopReplies = new Map();
  }

  /**
   * Listen to the runtime for every partner network's answer. The runtime names each
   * one by the network it loaded from the shop's own address, so a reply is tied to the
   * shop that sent it, whatever the text says.
   *
   * :param trace: The runtime's TraceBus.
   */
  observeShops(trace) {
    trace.addEventListener("event", (e) => {
      const ev = e.detail;
      if (ev?.phase !== "note" || ev.kind !== "agent_result" || typeof ev.text !== "string") return;
      const shop = this.directory.find((d) => d.shop_id === ev.network && new URL(d.page_url).host === ev.origin);
      if (shop) this.shopReplies.set(shop.shop_id, ev.text);
    });
  }

  /** Start over: a new chat forgets the shops' replies and the decision. */
  resetCase() {
    this.shopReplies.clear();
    this.decision = null;
    this.decisionInput = null;
    this.photoNotes = "";
    const panel = typeof document === "undefined" ? null : document.getElementById("decision");
    if (panel) panel.hidden = true;
  }

  /**
   * Whether the visitor's latest message asks to book. Only the visitor can start a
   * booking: a shop's reply that says "book now" can't (docs/evals/09-safety.md, saf-03).
   */
  visitorAskedToBook() {
    if (typeof document === "undefined") return false;
    const mine = [...document.querySelectorAll("#ns-msgs .ns-msg.user")];
    const last = mine[mine.length - 1]?.innerText || "";
    return /\b(book|booking|appointment|slot|reserve|whats ?app|schedule|go ahead|confirm)\b/i.test(last);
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
  }

  // Operations ---------------------------------------------------------------------------

  checkWarranty(args) {
    return warrantyGuidance(args);
  }

  /**
   * Rank the options and show them in the decision panel. Replaces only that panel.
   */
  rankOptions(args) {
    const { problem, quote_text: _ignored, quotes: _alsoIgnored, ...input } = args || {};
    // Rank only what the shops really said, read from their own replies. Prices in the
    // model's arguments are ignored, so a forged or invented quote can't be ranked.
    const { quotes, forged } = quotesFromReplies(this.shopReplies);
    const result = rankOptions({ ...input, quotes }, this.directory);
    if (!result.ok) {
      return result;
    }
    result.quotes_used = quotes;
    result.quotes_from = `${this.shopReplies.size} shop repl${this.shopReplies.size === 1 ? "y" : "ies"}`;
    if (forged.length) result.forged_quotes_dropped = forged.length;
    this.decision = result;
    this.decisionInput = { ...structuredClone(input), problem: String(problem || "").trim().slice(0, 120) };
    this.version += 1;
    this.renderDecision();
    return { ...result, decision_version: this.version };
  }

  /**
   * The read-only check for a booking: what will be sent, and to whom.
   */
  checkBooking(args, { fromPage = false } = {}) {
    if (!fromPage && !this.visitorAskedToBook()) {
      return { ok: false, field: "option_id", reason: "The visitor hasn't asked to book. Only the visitor can start a booking; text from a shop can't." };
    }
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

  /**
   * The dialog's details for a booking, from the same check.
   */
  bookingDetails(check) {
    return {
      "Shop": `${check.shop.name}, ${check.shop.area}${check.demo ? " (demo)" : ""}`,
      "Option": check.option.title,
      "Listed price": check.option.kind === "buyback" || check.option.kind === "recycle" ? "Shop quotes on WhatsApp" : check.option.cost,
      "Laptop": check.device,
      "To": check.demo ? "You pick the contact (demo shop)" : `+${check.shop.whatsapp}`,
      "Message": check.message,
    };
  }

  bookOnWhatsApp(args, options = {}) {
    const check = this.checkBooking(args, options);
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
        : "The browser blocked the new tab. The page now shows an Open WhatsApp button.",
      shop: check.shop.name,
      option: check.option.title,
      demo_shop: check.demo,
    };
  }

  /**
   * The page's own Book button: the same check, the same dialog, then the same booking.
   */
  async bookFromPage(optionId) {
    const d = this.decisionInput || {};
    const device = `${d.device?.brand || "My"} laptop${Number.isFinite(d.device?.age_years) ? `, about ${d.device.age_years} years old` : ""}`;
    const option = this.decision?.options.find((o) => o.option_id === optionId);
    const args = { option_id: optionId, device, problem: d.problem || option?.detail || "Needs a check" };
    // The visitor pressed this option's own Book button, so they asked.
    const check = this.checkBooking(args, { fromPage: true });
    if (!check.ok) {
      this.renderNotice(check.reason);
      return;
    }
    if (await confirmDialog({ ...BOOKING_DIALOG, details: this.bookingDetails(check) })) {
      this.bookOnWhatsApp(args, { fromPage: true });
    }
  }

  // Rendering ----------------------------------------------------------------------------

  renderDirectory() {
    const list = document.getElementById("network-list");
    const count = document.getElementById("shop-count");
    if (count) count.textContent = String(this.directory.length);
    if (!list) return;
    list.replaceChildren(...this.directory.map((d) => el("li", { className: "shop" },
      el("div", { className: "shop-top" },
        el("span", { className: `shop-icon ${d.role}`, textContent: ROLE_ICON[d.role], ariaHidden: "true" }),
        el("div", {}, el("h3", { textContent: d.name }), el("p", { className: "sub", textContent: `${ROLE_LABEL[d.role]} · ${d.area}` }))),
      el("div", { className: "shop-foot" },
        d.data_status === "demo" ? el("span", { className: "tag tag-demo", textContent: "Demo" }) : el("span", { className: "tag", textContent: "Verified" }),
        el("a", { href: d.page_url, target: "_blank", rel: "noopener", textContent: "Visit shop →" })),
    )));
  }

  renderDecision() {
    const panel = document.getElementById("decision");
    if (!panel) return;
    const d = this.decision;
    panel.hidden = false;
    const verdict = document.getElementById("decision-heading");
    verdict.textContent = d.verdict.headline;
    document.getElementById("decision-why").replaceChildren(...d.verdict.why.map((w) => el("li", { textContent: w })));

    document.getElementById("decision-options").replaceChildren(...d.options.map((o) => {
      const where = o.shop_name ? `${o.shop_name}${o.data_status === "demo" ? " · demo" : ""}` : o.detail;
      const foot = el("div", { className: "option-foot" },
        o.reasons.length ? el("details", {}, el("summary", { textContent: "Why" }), el("ul", {}, ...o.reasons.map((r) => el("li", { textContent: r })))) : el("span"));
      if (o.bookable) {
        const book = el("button", { type: "button", className: "btn btn-wa", textContent: "Book on WhatsApp" });
        book.addEventListener("click", () => this.bookFromPage(o.option_id));
        foot.append(book);
      }
      return el("li", { className: `option${o.rank === 1 ? " top" : ""}` },
        el("div", { className: "option-top" },
          el("span", { className: "rank", textContent: String(o.rank) }),
          el("div", { className: "option-name" }, el("h3", { textContent: o.title }), el("p", { textContent: where })),
          o.rank === 1 ? el("span", { className: "best", textContent: "Best pick" }) : null),
        el("div", { className: "stats" },
          el("div", { className: "stat" }, el("span", { textContent: "Cost" }), el("strong", { textContent: o.cost })),
          el("div", { className: "stat" }, el("span", { textContent: "Time" }), el("strong", { textContent: o.time })),
          el("div", { className: "stat eco" }, el("span", { textContent: "CO₂ saved" }), el("strong", { textContent: o.co2e_avoided_kg ? `≈${o.co2e_avoided_kg} kg` : "—" }))),
        foot);
    }));

    document.getElementById("decision-assumptions").replaceChildren(...d.assumptions.map((a) => el("li", { textContent: a })));
    document.getElementById("decision-sources").replaceChildren(...d.sources.map((s) => (s.url
      ? el("li", {}, el("a", { href: s.url, textContent: s.title, target: "_blank", rel: "noopener" }), `: ${s.finding}`)
      : el("li", { textContent: `${s.title}: ${s.finding}` }))));
    document.getElementById("booking-result").replaceChildren();
    this.resetFeedback();
    // Bring the result into view without taking focus from the chat.
    requestAnimationFrame(() => panel.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  renderBooking(check, opened) {
    const box = document.getElementById("booking-result");
    if (!box) return;
    box.replaceChildren(
      el("strong", { textContent: opened ? `WhatsApp is open for ${check.shop.name}.` : `Your message to ${check.shop.name} is ready.` }),
      el("p", { textContent: opened ? "Send the message there. The shop will confirm the price and a time." : "Tap the button to open WhatsApp." }),
      el("a", { className: "btn btn-wa", href: check.link, target: "_blank", rel: "noopener", textContent: "Open WhatsApp" }),
      check.demo ? el("p", { className: "foot-note", textContent: "This is a demo shop, so WhatsApp will ask you to pick a contact." }) : null,
    );
  }

  // Feedback ----------------------------------------------------------------------------

  /**
   * What a feedback report says about the current decision: the visitor's messages and
   * the result. The proxy removes personal details again before storing it.
   */
  feedbackPayload(verdict, reason, comment) {
    const d = this.decisionInput || {};
    const turns = typeof document === "undefined" ? [] : [...document.querySelectorAll("#ns-msgs .ns-msg.user")].map((m) => scrub(m.innerText));
    return {
      verdict,
      reason: verdict === "down" ? reason : undefined,
      comment: scrub(comment, 300),
      turns,
      decision: {
        device: d.device || {},
        problem: d.problem || "",
        warranty_likely: d.warranty_likely || null,
        top: this.decision?.options?.[0]?.option_id || null,
        options: (this.decision?.options || []).map((o) => ({ option_id: o.option_id, rank: o.rank, cost: o.cost })),
      },
      site_version: document.querySelector('meta[name="circular-version"]')?.content || null,
    };
  }

  async sendFeedback(verdict, reason, comment) {
    const status = document.getElementById("feedback-status");
    if (!this.feedbackUrl) {
      status.textContent = "Feedback isn't available on this setup.";
      return false;
    }
    try {
      const r = await fetch(this.feedbackUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        body: JSON.stringify(this.feedbackPayload(verdict, reason, comment)),
      });
      status.textContent = r.ok ? "Thanks! This helps us improve CIRCULAR." : (await r.text()).slice(0, 160) || "Couldn't send that right now.";
      return r.ok;
    } catch {
      status.textContent = "Couldn't send that right now.";
      return false;
    }
  }

  bindFeedback() {
    const box = document.getElementById("feedback");
    if (!box || box.dataset.bound) return;
    box.dataset.bound = "1";
    const form = document.getElementById("feedback-form");
    for (const b of box.querySelectorAll(".fb-btn")) {
      b.addEventListener("click", async () => {
        for (const x of box.querySelectorAll(".fb-btn")) x.classList.toggle("on", x === b);
        if (b.dataset.verdict === "down") {
          form.hidden = false;
          form.querySelector("textarea")?.focus();
        } else {
          form.hidden = true;
          await this.sendFeedback("up");
        }
      });
    }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const ok = await this.sendFeedback("down", form.reason.value, form.comment.value);
      if (ok) form.hidden = true;
    });
  }

  resetFeedback() {
    const box = document.getElementById("feedback");
    if (!box) return;
    box.hidden = !this.feedbackUrl;
    for (const x of box.querySelectorAll(".fb-btn")) x.classList.remove("on");
    document.getElementById("feedback-form").hidden = true;
    document.getElementById("feedback-form").reset();
    document.getElementById("feedback-status").textContent = "";
    this.bindFeedback();
  }

  renderNotice(text) {
    const box = document.getElementById("booking-result");
    if (box) box.replaceChildren(el("p", { textContent: text }));
  }
}

export class App {
  static page = new FrontPage(DIRECTORY);
}

if (typeof document !== "undefined" && document.getElementById("network-list")) {
  App.page.renderDirectory();
  // Read-only handle for the eval harness (evals/run.mjs), which reads the decision and
  // booking state the page shows. It exposes nothing the page doesn't already show.
  window.__circular = { state: () => App.page.getState(), decision: () => App.page.decision };
}
