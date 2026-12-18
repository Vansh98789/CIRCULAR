// Join CIRCULAR starter kit. Runs the same generator as the CIRCULAR build, in the
// browser, so a shop owner gets a complete open agentic website with no build step.
import { ISSUES, DAYS, validateShop, slugify } from "../packages/core/shop-schema.js";
import { generateShopSite } from "../packages/sitegen/shop-site.js";
import { makeZip } from "./zip.js";

const BASE = new URL("../", import.meta.url);
const PART_OPTIONS = [["new", "New part"], ["refurbished", "Refurbished part"], ["used", "Used part"], ["none", "No part"]];
const KIND_FOR = { buyback: "buyback", recycle: "recycle" };

const EXAMPLE = {
  name: "Sri Balaji Laptop Point",
  role: "repair",
  area: "Jayanagar",
  city: "Bengaluru",
  tagline: "Honest laptop repairs since 2011",
  brands: "HP, Dell, Lenovo, Acer",
  lang: ["English", "Kannada", "Hindi"],
  pickup: true,
  repairWarrantyDays: 60,
  open: "10:00",
  close: "20:30",
  closed: ["sun"],
  services: {
    not_charging: [800, 2200, 0, 1, "new"],
    battery: [2600, 5000, 0, 2, "new"],
    screen: [4200, 8800, 1, 3, "new"],
    keyboard: [1600, 3500, 1, 2, "new"],
    software: [500, 1000, 0, 0, "none"],
  },
};

class Kit {
  static form = document.getElementById("kit");

  static init() {
    Kit.renderServices();
    Kit.form.role.addEventListener("change", Kit.syncRole);
    Kit.form.addEventListener("submit", Kit.onSubmit);
    document.getElementById("load-example").addEventListener("click", Kit.loadExample);
    document.getElementById("copy-entry").addEventListener("click", Kit.copyEntry);
    Kit.syncRole();
  }

  static renderServices() {
    const box = document.getElementById("services");
    box.replaceChildren(...Object.entries(ISSUES).map(([key, label]) => {
      const row = document.createElement("div");
      row.className = "svc";
      row.dataset.issue = key;
      row.innerHTML = `
        <label class="check svc-name"><input type="checkbox" name="svc_${key}"> <span></span></label>
        <div class="svc-fields" hidden>
          <label>From ₹ <input name="min_${key}" type="number" min="0" max="500000" inputmode="numeric"></label>
          <label>To ₹ <input name="max_${key}" type="number" min="0" max="500000" inputmode="numeric"></label>
          <label>Days from <input name="dmin_${key}" type="number" min="0" max="60" inputmode="numeric" value="0"></label>
          <label>Days to <input name="dmax_${key}" type="number" min="0" max="60" inputmode="numeric" value="1"></label>
          <label>Part <select name="part_${key}"></select></label>
        </div>`;
      row.querySelector("span").textContent = label;
      const select = row.querySelector("select");
      for (const [value, text] of PART_OPTIONS) select.append(new Option(text, value));
      if (KIND_FOR[key]) select.value = "none";
      const toggle = row.querySelector("input[type=checkbox]");
      toggle.addEventListener("change", () => { row.querySelector(".svc-fields").hidden = !toggle.checked; });
      return row;
    }));
  }

  static syncRole() {
    const role = Kit.form.role.value;
    document.getElementById("cert-field").hidden = role !== "recycler";
  }

  static loadExample() {
    const f = Kit.form;
    for (const key of ["name", "role", "area", "city", "tagline", "brands", "repairWarrantyDays", "open", "close"]) {
      f[key].value = EXAMPLE[key];
    }
    f.pickup.checked = EXAMPLE.pickup;
    for (const box of f.querySelectorAll("input[name=lang]")) box.checked = EXAMPLE.lang.includes(box.value);
    for (const box of f.querySelectorAll("input[name=closed]")) box.checked = EXAMPLE.closed.includes(box.value);
    for (const row of document.querySelectorAll(".svc")) {
      const key = row.dataset.issue;
      const v = EXAMPLE.services[key];
      const toggle = row.querySelector("input[type=checkbox]");
      toggle.checked = Boolean(v);
      row.querySelector(".svc-fields").hidden = !v;
      if (v) {
        [f[`min_${key}`].value, f[`max_${key}`].value, f[`dmin_${key}`].value, f[`dmax_${key}`].value, f[`part_${key}`].value] = v;
      }
    }
    Kit.syncRole();
    f.name.focus();
  }

  /**
   * Read the form into a raw shop profile for validateShop.
   */
  static readForm() {
    const f = Kit.form;
    const closed = new Set([...f.querySelectorAll("input[name=closed]:checked")].map((b) => b.value));
    const hours = {};
    for (const day of DAYS) hours[day] = closed.has(day) ? "closed" : { open: f.open.value, close: f.close.value };
    const offers = [];
    for (const row of document.querySelectorAll(".svc")) {
      const key = row.dataset.issue;
      if (!row.querySelector("input[type=checkbox]").checked) continue;
      const part = f[`part_${key}`].value;
      offers.push({
        issue: key,
        kind: KIND_FOR[key] || (part === "refurbished" ? "refurb_part" : "repair"),
        priceMin: f[`min_${key}`].value,
        priceMax: f[`max_${key}`].value,
        daysMin: f[`dmin_${key}`].value,
        daysMax: f[`dmax_${key}`].value,
        partCondition: part,
      });
    }
    return {
      name: f.name.value,
      role: f.role.value,
      dataStatus: f.owner.checked ? "real" : "demo",
      city: f.city.value,
      area: f.area.value,
      address: f.address.value,
      tagline: f.tagline.value,
      whatsapp: f.owner.checked ? f.whatsapp.value : null,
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
    const box = document.getElementById("errors");
    box.hidden = !errors.length;
    box.replaceChildren();
    if (!errors.length) return;
    const p = document.createElement("p");
    p.textContent = "Please fix these:";
    const ul = document.createElement("ul");
    for (const e of errors) ul.append(Object.assign(document.createElement("li"), { textContent: e.reason }));
    box.append(p, ul);
    box.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  static async onSubmit(event) {
    event.preventDefault();
    const raw = Kit.readForm();
    const { ok, errors, profile } = validateShop(raw);
    Kit.showErrors(errors);
    if (!ok) return;
    const button = document.getElementById("generate");
    const progress = document.getElementById("progress");
    button.disabled = true;
    try {
      progress.textContent = "Building your site…";
      const text = (dir) => async (name) => {
        const r = await fetch(new URL(`${dir}/${name}`, BASE));
        if (!r.ok) throw new Error(`Could not load ${dir}/${name} (${r.status}).`);
        return r.text();
      };
      const files = await generateShopSite(profile, text("templates/shop"), text("packages/core"));
      const entries = [...files].map(([path, data]) => ({ path: `${profile.slug}/${path}`, data }));
      progress.textContent = "Adding the agent runtime…";
      const runtimeList = await (await fetch(new URL("join/runtime-files.json", BASE))).json();
      for (const name of runtimeList) {
        const r = await fetch(new URL(`runtime/${name}`, BASE));
        if (!r.ok) throw new Error(`Could not load runtime/${name} (${r.status}).`);
        entries.push({ path: `${profile.slug}/runtime/${name}`, data: new Uint8Array(await r.arrayBuffer()) });
      }
      progress.textContent = "Packing…";
      const zip = makeZip(entries);
      const name = `${profile.slug}-circular-site.zip`;
      const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      progress.textContent = `Done: ${entries.length} files, ${(zip.length / 1024 / 1024).toFixed(1)} MB.`;
      Kit.showDone(profile, name);
    } catch (error) {
      progress.textContent = `Something went wrong: ${error.message}`;
    } finally {
      button.disabled = false;
    }
  }

  static showDone(profile, zipName) {
    const entry = {
      shop_id: profile.slug,
      name: profile.name,
      role: profile.role,
      area: profile.area,
      city: profile.city,
      data_status: profile.dataStatus,
      site: "https://YOUR-SITE-ADDRESS/",
      network: `https://YOUR-SITE-ADDRESS/${profile.slug}`,
    };
    Kit.entry = JSON.stringify(entry, null, 2);
    document.getElementById("zip-name").textContent = zipName;
    document.getElementById("done-slug").textContent = profile.name;
    document.getElementById("directory-entry").textContent = Kit.entry;
    document.getElementById("share-entry").href = `https://wa.me/?text=${encodeURIComponent(`Please add my shop to CIRCULAR:\n${Kit.entry}`)}`;
    const done = document.getElementById("done");
    done.hidden = false;
    done.scrollIntoView({ behavior: "smooth" });
  }

  static async copyEntry() {
    try {
      await navigator.clipboard.writeText(Kit.entry);
      document.getElementById("copy-entry").textContent = "Copied";
    } catch {
      document.getElementById("copy-entry").textContent = "Select and copy the text above";
    }
  }
}

Kit.init();
