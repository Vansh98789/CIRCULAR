// The shop page: renders the shop's profile and owns its operations. The page's own
// forms and the assistant's site actions call the same methods on App.page, so both
// follow one set of rules.
import { SHOP } from "./shop-data.js";
import { ISSUES, inrRange, daysRange } from "./lib/shop-schema.js";
import { shopInfo, quoteRepair, hoursText } from "./lib/quote.js";
import { bookingMessage, whatsappLink } from "./lib/whatsapp.js";

const ROLE_LABEL = { repair: "Laptop repair shop", parts: "Laptop parts seller", recycler: "E-waste recycler" };
const PART_LABEL = { new: "New", refurbished: "Refurbished", used: "Used", none: "—" };

/**
 * One page object, created at startup, with a state reader and one method per operation.
 */
class ShopPage {
  constructor(shop) {
    this.shop = shop;
    this.lastQuote = null;
    this.lastBooking = null;
  }

  /** Offer ids, for the booking action's enum. */
  offerIds() {
    return this.shop.offers.map((o) => o.id);
  }

  /** Issue keys, for the quote action's enum. */
  issueKeys() {
    return Object.keys(ISSUES);
  }

  /**
   * The page's data and state as plain JSON.
   */
  getState() {
    const now = new Date();
    return {
      ...shopInfo(this.shop),
      today: now.toISOString().slice(0, 10),
      today_text: now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }),
      page_url: new URL("./", document.baseURI).href,
      booking_section: new URL("#book", document.baseURI).href,
      last_estimate: this.lastQuote,
      last_booking: this.lastBooking,
    };
  }

  /**
   * Quote a laptop problem. Changes nothing.
   */
  quote(args) {
    return quoteRepair(this.shop, args);
  }

  /**
   * The read-only check for a booking: what will be sent, or the reason it can't be.
   */
  checkBooking(args) {
    const offer = this.shop.offers.find((o) => o.id === args?.offer_id);
    if (!offer) {
      return { ok: false, field: "offer_id", reason: "Choose one of this shop's services." };
    }
    const device = String(args.device || "").trim();
    if (device.length < 2) {
      return { ok: false, field: "device", reason: "Say which laptop it is, such as HP 15s, 3 years old." };
    }
    const message = bookingMessage({
      shopName: this.shop.name,
      device,
      issue: ISSUES[offer.issue],
      option: offer.label,
      price: inrRange(offer.priceMin, offer.priceMax),
      preferredTime: args.preferred_time,
    });
    return {
      ok: true,
      offer,
      device,
      message,
      link: whatsappLink(this.shop.whatsapp, message),
      demo: !this.shop.whatsapp,
    };
  }

  /**
   * Open WhatsApp with the booking message. The visitor sends it themselves.
   */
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
      service: check.offer.label,
      price: inrRange(check.offer.priceMin, check.offer.priceMax),
      device: check.device,
      whatsapp_opened: opened,
      demo_shop: check.demo,
    };
    this.renderBooking(check, opened);
    return {
      ok: true,
      status: opened ? "whatsapp_opened" : "link_ready",
      what_happens_next: opened
        ? "WhatsApp opened in a new tab with the message. The visitor sends it; the shop confirms the price and time."
        : "The browser blocked the new tab. The page now shows an Open WhatsApp button with the message.",
      demo_shop: check.demo,
      service: this.lastBooking.service,
      price: this.lastBooking.price,
    };
  }

  // Rendering -------------------------------------------------------------------------

  render() {
    const s = this.shop;
    const $ = (id) => document.getElementById(id);
    $("shop-tagline").textContent = s.tagline || "";
    $("shop-role").textContent = ROLE_LABEL[s.role];
    $("shop-hours").textContent = hoursText(s.hours);
    $("shop-address").textContent = s.address || `${s.area}, ${s.city}`;
    $("shop-languages").textContent = s.languages.join(", ") || "—";
    $("shop-brands").textContent = s.brands.join(", ") || "All common brands";
    $("shop-pickup").textContent = s.pickup ? "Yes, from home" : "No, visit the shop";
    $("shop-warranty").textContent = s.repairWarrantyDays ? `${s.repairWarrantyDays} days on repairs` : "Ask the shop";
    if (s.certification) {
      $("cert-label").hidden = false;
      $("shop-cert").hidden = false;
      $("shop-cert").textContent = s.certification;
    }
    const badge = $("data-badge");
    badge.hidden = false;
    badge.textContent = s.dataStatus === "demo" ? "Demo data" : "Owner-verified data";
    badge.classList.toggle("demo", s.dataStatus === "demo");
    $("data-footnote").textContent = s.dataStatus === "demo"
      ? "Demo shop: the name, prices and hours are illustrative and there is no real WhatsApp number. Booking opens WhatsApp without a recipient."
      : "The shop owner supplied these details. Prices are ranges; the shop confirms the final price.";
    if (s.whatsapp) {
      const cta = $("whatsapp-cta");
      cta.hidden = false;
      cta.href = whatsappLink(s.whatsapp, `Hello ${s.name}, I found you on CIRCULAR.`);
      cta.target = "_blank";
      cta.rel = "noopener";
    }

    const body = document.querySelector("#services tbody");
    body.replaceChildren(...s.offers.map((o) => {
      const tr = document.createElement("tr");
      for (const text of [o.label, inrRange(o.priceMin, o.priceMax), daysRange(o.daysMin, o.daysMax), PART_LABEL[o.partCondition]]) {
        const td = document.createElement("td");
        td.textContent = text;
        tr.append(td);
      }
      return tr;
    }));

    const issueSelect = $("quote-issue");
    const listed = new Set(s.offers.map((o) => o.issue));
    issueSelect.replaceChildren(...Object.entries(ISSUES)
      .sort(([a], [b]) => Number(listed.has(b)) - Number(listed.has(a)))
      .map(([key, label]) => new Option(label, key)));
    $("book-offer").replaceChildren(...s.offers.map((o) => new Option(`${o.label} · ${inrRange(o.priceMin, o.priceMax)}`, o.id)));
  }

  renderQuote(result) {
    const box = document.getElementById("quote-result");
    box.replaceChildren();
    const p = document.createElement("p");
    if (!result.ok) {
      p.className = "error";
      p.textContent = result.reason;
      box.append(p);
      return;
    }
    if (result.status === "declined") {
      p.textContent = result.reason;
      box.append(p);
    }
    const list = document.createElement("ul");
    for (const q of result.status === "quoted" ? result.quotes : result.alternatives) {
      const li = document.createElement("li");
      li.textContent = `${q.label}: ${q.price}, ${q.turnaround}`;
      list.append(li);
    }
    if (list.children.length) box.append(list);
    for (const note of result.notes || []) {
      const n = document.createElement("p");
      n.className = "hint";
      n.textContent = note;
      box.append(n);
    }
  }

  renderBooking(check, opened) {
    const box = document.getElementById("book-result");
    box.replaceChildren();
    const p = document.createElement("p");
    p.textContent = opened
      ? "WhatsApp opened in a new tab. Send the message there; the shop confirms the price and time."
      : "Your message is ready.";
    const a = document.createElement("a");
    a.className = "button";
    a.href = check.link;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Open WhatsApp";
    const pre = document.createElement("pre");
    pre.className = "message";
    pre.textContent = check.message;
    box.append(p, a, pre);
    if (check.demo) {
      const d = document.createElement("p");
      d.className = "hint";
      d.textContent = "Demo shop: WhatsApp will ask you to choose a recipient.";
      box.append(d);
    }
  }

  // Page handlers ---------------------------------------------------------------------

  bindForms() {
    document.getElementById("quote-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const age = form.age.value === "" ? undefined : Number(form.age.value);
      const result = this.quote({ issue: form.issue.value, brand: form.brand.value, age_years: age });
      this.lastQuote = result.ok ? { issue: result.issue, status: result.status } : null;
      this.renderQuote(result);
    });
    document.getElementById("book-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const args = { offer_id: form.offer.value, device: form.device.value, preferred_time: form.time.value };
      const check = this.checkBooking(args);
      form.device.setCustomValidity(check.ok || check.field !== "device" ? "" : check.reason);
      if (!check.ok) {
        form.reportValidity();
        return;
      }
      // The page's own form already shows what will be sent, and the visitor clicked it.
      this.bookOnWhatsApp(args);
    });
  }
}

export class App {
  static page = new ShopPage(SHOP);
}

if (typeof document !== "undefined" && document.getElementById("services")) {
  App.page.render();
  App.page.bindForms();
}
