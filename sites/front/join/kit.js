// Join CIRCULAR: a four-step signup that builds a shop's complete open agentic website
// in the browser, with the same generator as CIRCULAR's own build, and downloads it.
import { ISSUES, DAYS, validateShop, slugify, inrRange, normalizeWhatsApp } from "../packages/core/shop-schema.js";
import { hoursText } from "../packages/core/quote.js";
import { generateShopSite } from "../packages/sitegen/shop-site.js";
import { makeZip } from "./zip.js";

const BASE = new URL("../", import.meta.url);
const DAY_LABEL = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
const LANGS = ["English", "Hindi", "Kannada", "Tamil", "Telugu", "Marathi", "Bengali", "Malayalam"];
const PARTS = [["new", "New"], ["refurbished", "Refurbished"], ["used", "Used"], ["none", "No part"]];
const ROLE = {
  repair: { label: "Repair shop", icon: "🛠️", issues: Object.keys(ISSUES).filter((k) => k !== "recycle") },
  parts: { label: "Parts seller", icon: "🔩", issues: ["battery", "screen", "keyboard", "not_charging", "slow_storage", "overheating", "hinge_body"] },
  recycler: { label: "Recycler", icon: "♻️", issues: ["buyback", "recycle", "data_recovery"] },
};
const PAYOUT = new Set(["buyback", "recycle"]);
const STEP_FIELDS = {
  1: ["name", "area", "city", "role", "slug", "whatsapp"],
  2: ["offers"],
  3: ["hours", "repairWarrantyDays", "certification"],
  4: ["whatsapp", "certification", "offers", "name", "area", "city", "hours"],
};

const EXAMPLE = {
  name: "Sri Balaji Laptop Point",
  role: "repair",
  area: "Jayanagar",
  city: "Bengaluru",
  whatsapp: "",
  tagline: "Honest laptop repairs since 2011",
  brands: "HP, Dell, Lenovo, Acer",
  lang: ["English", "Kannada", "Hindi"],
  pickup: true,
  repairWarrantyDays: 60,
  open: "10:00",
  close: "20:30",
  days: ["mon", "tue", "wed", "thu", "fri", "sat"],
  services: {
    not_charging: [800, 2200, 0, 1, "new"],
    battery: [2600, 5000, 0, 2, "new"],
    screen: [4200, 8800, 1, 3, "new"],
    keyboard: [1600, 3500, 1, 2, "refurbished"],
    software: [500, 1000, 0, 0, "none"],
  },
};

const $ = (id) => document.getElementById(id);

class Kit {
  static form = $("kit");
  static step = 1;

  static init() {
    Kit.renderPills();
    Kit.renderServices();
    const f = Kit.form;
    for (const radio of f.querySelectorAll("input[name=role]")) radio.addEventListener("change", Kit.syncRole);
    f.addEventListener("input", Kit.updatePreview);
    f.addEventListener("change", Kit.updatePreview);
    f.addEventListener("submit", Kit.onSubmit);
    $("next").addEventListener("click", Kit.next);
    $("back").addEventListener("click", () => Kit.go(Kit.step - 1));
    $("load-example").addEventListener("click", Kit.loadExample);
    $("copy-entry").addEventListener("click", Kit.copyEntry);
    $("restart").addEventListener("click", Kit.restart);
    Kit.syncRole();
    Kit.go(1, false);
  }

  static role() {
    return Kit.form.querySelector("input[name=role]:checked")?.value || "repair";
  }

  // Rendering -------------------------------------------------------------------------

  static renderPills() {
    $("days").replaceChildren(...DAYS.map((d) => Kit.pill("checkbox", "day", d, DAY_LABEL[d], d !== "sun")));
    $("langs").replaceChildren(...LANGS.map((l) => Kit.pill("checkbox", "lang", l, l, l === "English")));
  }

  static pill(type, name, value, text, checked) {
    const label = document.createElement("label");
    const input = Object.assign(document.createElement("input"), { type, name, value, checked });
    const span = Object.assign(document.createElement("span"), { textContent: text });
    label.append(input, span);
    return label;
  }

  static renderServices() {
    $("services").replaceChildren(...Object.entries(ISSUES).map(([key, label]) => {
      const row = document.createElement("div");
      row.className = "svc";
      row.dataset.issue = key;
      const payout = PAYOUT.has(key);
      row.innerHTML = `
        <label class="svc-toggle">
          <input type="checkbox" name="svc_${key}">
          <span class="svc-check" aria-hidden="true">✓</span>
          <span class="svc-name"></span>
        </label>
        <div class="svc-fields" hidden>
          <label class="field">${payout ? "You pay from" : "Price from"}<span class="prefix"><span>₹</span><input name="min_${key}" type="number" min="0" max="500000" inputmode="numeric" placeholder="800"></span></label>
          <label class="field">${payout ? "You pay up to" : "Price up to"}<span class="prefix"><span>₹</span><input name="max_${key}" type="number" min="0" max="500000" inputmode="numeric" placeholder="2500"></span></label>
          <label class="field">Ready in (from)<span class="suffix"><input name="dmin_${key}" type="number" min="0" max="60" inputmode="numeric" value="0"><span>days</span></span></label>
          <label class="field">Ready in (up to)<span class="suffix"><input name="dmax_${key}" type="number" min="0" max="60" inputmode="numeric" value="${payout ? 0 : 1}"><span>days</span></span></label>
          <div class="field wide"${payout ? " hidden" : ""}><span class="field-label">Part used</span><div class="pills seg-sm"></div></div>
        </div>`;
      row.querySelector(".svc-name").textContent = label;
      row.querySelector(".seg-sm").append(...PARTS.map(([v, t]) => Kit.pill("radio", `part_${key}`, v, t, v === (payout ? "none" : "new"))));
      const toggle = row.querySelector("input[type=checkbox]");
      toggle.addEventListener("change", () => Kit.setService(row, toggle.checked));
      return row;
    }));
  }

  static setService(row, on) {
    row.querySelector("input[type=checkbox]").checked = on;
    row.classList.toggle("on", on);
    row.querySelector(".svc-fields").hidden = !on;
  }

  static syncRole() {
    const role = Kit.role();
    const allowed = new Set(ROLE[role].issues);
    for (const row of document.querySelectorAll(".svc")) row.hidden = !allowed.has(row.dataset.issue);
    $("cert-field").hidden = role !== "recycler";
    Kit.updatePreview();
  }

  static updatePreview() {
    const raw = Kit.readForm(false);
    const role = ROLE[raw.role] || ROLE.repair;
    $("pv-icon").textContent = role.icon;
    $("pv-name").textContent = raw.name.trim() || "Your shop";
    $("pv-meta").textContent = `${role.label} · ${raw.area.trim() || "Area"}${raw.city.trim() ? `, ${raw.city.trim()}` : ""}`;
    $("pv-hours").textContent = hoursText(raw.hours);
    const list = $("pv-services");
    const items = raw.offers.slice(0, 5).map((o) => {
      const li = document.createElement("li");
      const min = Number(o.priceMin) || 0;
      const max = Number(o.priceMax) || min;
      li.append(Object.assign(document.createElement("span"), { textContent: ISSUES[o.issue] }), Object.assign(document.createElement("b"), { textContent: max ? inrRange(min, Math.max(min, max)) : "—" }));
      return li;
    });
    list.replaceChildren(...(items.length ? items : [Object.assign(document.createElement("li"), { className: "empty", textContent: "Your services appear here" })]));
  }

  // Steps -----------------------------------------------------------------------------

  static go(step, focus = true) {
    Kit.step = Math.max(1, Math.min(4, step));
    for (const section of Kit.form.querySelectorAll(".step")) section.hidden = Number(section.dataset.step) !== Kit.step;
    for (const li of Kit.form.querySelectorAll(".progress li")) {
      const n = Number(li.dataset.for);
      li.classList.toggle("on", n === Kit.step);
      li.classList.toggle("done", n < Kit.step);
    }
    $("back").hidden = Kit.step === 1;
    $("next").hidden = Kit.step === 4;
    $("generate").hidden = Kit.step !== 4;
    Kit.showErrors([]);
    if (Kit.step === 4) Kit.renderSummary();
    if (focus) {
      Kit.form.scrollIntoView({ behavior: "smooth", block: "start" });
      Kit.form.querySelector(`.step[data-step="${Kit.step}"] h2`)?.focus?.();
    }
  }

  static stepErrors(step) {
    const raw = Kit.readForm(step === 4);
    const { errors } = validateShop(raw);
    const fields = STEP_FIELDS[step];
    return errors.filter((e) => fields.some((f) => e.field === f || e.field.startsWith(`${f}.`)));
  }

  static next() {
    const errors = Kit.stepErrors(Kit.step);
    if (errors.length) {
      Kit.showErrors(errors);
      return;
    }
    Kit.go(Kit.step + 1);
  }

  static renderSummary() {
    const raw = Kit.readForm(true);
    const rows = [
      ["Shop", raw.name],
      ["Type", ROLE[raw.role].label],
      ["Area", `${raw.area}, ${raw.city}`],
      ["Services", `${raw.offers.length}`],
      ["Hours", hoursText(raw.hours)],
      ["WhatsApp", normalizeWhatsApp(Kit.form.whatsapp.value) ? `+${normalizeWhatsApp(Kit.form.whatsapp.value)}` : "Not added"],
    ];
    $("summary").replaceChildren(...rows.map(([k, v]) => {
      const div = document.createElement("div");
      div.append(Object.assign(document.createElement("span"), { textContent: k }), Object.assign(document.createElement("strong"), { textContent: v }));
      return div;
    }));
  }

  // Form ------------------------------------------------------------------------------

  static loadExample() {
    const f = Kit.form;
    f.querySelector(`input[name=role][value=${EXAMPLE.role}]`).checked = true;
    for (const key of ["name", "area", "city", "whatsapp", "tagline", "brands", "repairWarrantyDays", "open", "close"]) f[key].value = EXAMPLE[key];
    f.pickup.checked = EXAMPLE.pickup;
    for (const box of f.querySelectorAll("input[name=lang]")) box.checked = EXAMPLE.lang.includes(box.value);
    for (const box of f.querySelectorAll("input[name=day]")) box.checked = EXAMPLE.days.includes(box.value);
    for (const row of document.querySelectorAll(".svc")) {
      const key = row.dataset.issue;
      const v = EXAMPLE.services[key];
      Kit.setService(row, Boolean(v));
      if (v) {
        [f[`min_${key}`].value, f[`max_${key}`].value, f[`dmin_${key}`].value, f[`dmax_${key}`].value] = v;
        const part = f.querySelector(`input[name=part_${key}][value=${v[4]}]`);
        if (part) part.checked = true;
      }
    }
    Kit.syncRole();
    Kit.showErrors([]);
  }

  /**
   * Read the form into a raw shop profile for validateShop.
   *
   * :param publish: True on the last step: the owner's consent decides real or demo.
   */
  static readForm(publish) {
    const f = Kit.form;
    const open = new Set([...f.querySelectorAll("input[name=day]:checked")].map((b) => b.value));
    const hours = {};
    for (const day of DAYS) hours[day] = open.has(day) ? { open: f.open.value, close: f.close.value } : "closed";
    const role = Kit.role();
    const allowed = new Set(ROLE[role].issues);
    const offers = [];
    for (const row of document.querySelectorAll(".svc")) {
      const key = row.dataset.issue;
      if (!allowed.has(key) || !row.querySelector("input[type=checkbox]").checked) continue;
      const part = f.querySelector(`input[name=part_${key}]:checked`)?.value || "none";
      offers.push({
        issue: key,
        kind: PAYOUT.has(key) ? key : part === "refurbished" ? "refurb_part" : role === "parts" ? "new_part" : "repair",
        priceMin: f[`min_${key}`].value,
        priceMax: f[`max_${key}`].value,
        daysMin: f[`dmin_${key}`].value,
        daysMax: f[`dmax_${key}`].value,
        partCondition: PAYOUT.has(key) ? "none" : part,
      });
    }
    const real = publish && f.owner.checked;
    return {
      name: f.name.value,
      role,
      dataStatus: real ? "real" : "demo",
      city: f.city.value,
      area: f.area.value,
      address: f.address.value,
      tagline: f.tagline.value,
      whatsapp: publish && !real ? null : f.whatsapp.value,
      languages: [...f.querySelectorAll("input[name=lang]:checked")].map((b) => b.value),
      brands: f.brands.value.split(",").map((s) => s.trim()).filter(Boolean),
      pickup: f.pickup.checked,
      repairWarrantyDays: f.repairWarrantyDays.value,
      certification: f.certification.value,
      hours,
      offers,
      slug: slugify(f.name.value, f.area.value),
    };
  }

  static showErrors(errors) {
    const box = $("errors");
    for (const input of Kit.form.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
    box.hidden = !errors.length;
    box.replaceChildren();
    if (!errors.length) return;
    for (const e of errors) {
      const input = Kit.form.elements[e.field];
      if (input && input.setAttribute) input.setAttribute("aria-invalid", "true");
    }
    const ul = document.createElement("ul");
    for (const reason of new Set(errors.map((e) => e.reason))) ul.append(Object.assign(document.createElement("li"), { textContent: reason }));
    box.append(Object.assign(document.createElement("strong"), { textContent: "Almost there:" }), ul);
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Build -----------------------------------------------------------------------------

  static async onSubmit(event) {
    event.preventDefault();
    const { ok, errors, profile } = validateShop(Kit.readForm(true));
    if (!ok) {
      Kit.showErrors(errors);
      return;
    }
    const button = $("generate");
    const progress = $("progress");
    button.disabled = true;
    try {
      progress.textContent = "Building your website…";
      const text = (dir) => async (name) => {
        const r = await fetch(new URL(`${dir}/${name}`, BASE));
        if (!r.ok) throw new Error(`Could not load ${dir}/${name} (${r.status}).`);
        return r.text();
      };
      const files = await generateShopSite(profile, text("templates/shop"), text("packages/core"));
      const entries = [...files].map(([path, data]) => ({ path: `${profile.slug}/${path}`, data }));
      const runtimeList = await (await fetch(new URL("join/runtime-files.json", BASE))).json();
      let done = 0;
      for (const name of runtimeList) {
        const r = await fetch(new URL(`runtime/${name}`, BASE));
        if (!r.ok) throw new Error(`Could not load runtime/${name} (${r.status}).`);
        entries.push({ path: `${profile.slug}/runtime/${name}`, data: new Uint8Array(await r.arrayBuffer()) });
        done += 1;
        progress.textContent = `Adding the assistant… ${Math.round((done / runtimeList.length) * 100)}%`;
      }
      const zip = makeZip(entries);
      const name = `${profile.slug}-website.zip`;
      const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      progress.textContent = "";
      Kit.showDone(profile, name);
    } catch (error) {
      progress.textContent = `Something went wrong: ${error.message} Please try again.`;
    } finally {
      button.disabled = false;
    }
  }

  static showDone(profile, zipName) {
    Kit.entry = JSON.stringify({
      shop_id: profile.slug,
      name: profile.name,
      role: profile.role,
      area: profile.area,
      city: profile.city,
      data_status: profile.dataStatus,
      site: "https://YOUR-SITE-ADDRESS/",
      network: `https://YOUR-SITE-ADDRESS/${profile.slug}`,
    }, null, 2);
    $("zip-name").textContent = zipName;
    $("directory-entry").textContent = Kit.entry;
    $("share-entry").href = `https://wa.me/?text=${encodeURIComponent(`Please add my shop to CIRCULAR. My site: https://YOUR-SITE-ADDRESS/\n\n${Kit.entry}`)}`;
    $("intro").hidden = true;
    $("builder").hidden = true;
    $("done").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    $("done-heading").focus();
  }

  static restart() {
    $("done").hidden = true;
    $("intro").hidden = false;
    $("builder").hidden = false;
    Kit.go(1);
  }

  static async copyEntry() {
    const button = $("copy-entry");
    try {
      await navigator.clipboard.writeText(Kit.entry);
      button.textContent = "Copied ✓";
    } catch {
      button.textContent = "Copy failed. Use Show details";
    }
  }
}

Kit.init();
