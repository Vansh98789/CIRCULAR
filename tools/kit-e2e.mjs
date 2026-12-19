// End-to-end check of the Join CIRCULAR kit, as a browser runs it: fetch every file the
// kit loads from the served front site, generate a shop site with the kit's generator,
// pack it with the kit's zip writer, unzip it, and run build_network.mjs --check on it.
//
//   node tools/serve.mjs   (in another terminal)
//   node tools/kit-e2e.mjs
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, DIST, skillDir } from "./paths.mjs";

const envName = process.argv.includes("--env") ? process.argv[process.argv.indexOf("--env") + 1] : "local";
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const base = `${config.envs[envName].front}/`;
const front = path.join(DIST, envName, "front");
const imp = (rel) => import(pathToFileURL(path.join(front, rel)).href);
const { validateShop } = await imp("packages/core/shop-schema.js");
const { generateShopSite } = await imp("packages/sitegen/shop-site.js");
const { makeZip } = await imp("join/zip.js");

const fetchText = (dir) => async (name) => {
  const r = await fetch(new URL(`${dir}/${name}`, base));
  if (!r.ok) throw new Error(`${dir}/${name}: HTTP ${r.status}`);
  return r.text();
};

// What a shop owner might type on the kit's form.
const { ok, errors, profile } = validateShop({
  name: "Sri Balaji Laptop Point",
  role: "repair",
  dataStatus: "real",
  city: "Bengaluru",
  area: "Jayanagar",
  whatsapp: "+91 90000 00000",
  languages: ["English", "Kannada"],
  brands: ["HP", "Dell"],
  pickup: true,
  repairWarrantyDays: "60",
  hours: { mon: { open: "10:00", close: "20:30" }, sun: "closed" },
  offers: [
    { issue: "not_charging", priceMin: "800", priceMax: "2200", daysMin: "0", daysMax: "1", partCondition: "new" },
    { issue: "screen", kind: "refurb_part", priceMin: "3000", priceMax: "6000", daysMin: "1", daysMax: "2", partCondition: "refurbished" },
  ],
});
if (!ok) {
  console.error("FAIL: the kit's sample profile is invalid", errors);
  process.exit(1);
}

const files = await generateShopSite(profile, fetchText("templates/shop"), fetchText("packages/core"));
const entries = [...files].map(([p, data]) => ({ path: `${profile.slug}/${p}`, data }));
const runtimeList = await (await fetch(new URL("join/runtime-files.json", base))).json();
for (const name of runtimeList) {
  const r = await fetch(new URL(`runtime/${name}`, base));
  if (!r.ok) throw new Error(`runtime/${name}: HTTP ${r.status}`);
  entries.push({ path: `${profile.slug}/runtime/${name}`, data: new Uint8Array(await r.arrayBuffer()) });
}
const zip = makeZip(entries);
const outDir = path.join(DIST, "kit-e2e");
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const zipFile = path.join(outDir, `${profile.slug}.zip`);
await writeFile(zipFile, zip);
console.log(`zip: ${entries.length} files, ${(zip.length / 1024 / 1024).toFixed(2)} MB`);

// Unzip with the system's own tool, so the check covers the format too.
const unzip = process.platform === "win32"
  ? spawnSync("powershell", ["-NoProfile", "-Command", `Expand-Archive -LiteralPath '${zipFile}' -DestinationPath '${outDir}' -Force`], { encoding: "utf8" })
  : spawnSync("unzip", ["-q", zipFile, "-d", outDir], { encoding: "utf8" });
if (unzip.status !== 0) {
  console.error("FAIL: could not unzip", unzip.stderr);
  process.exit(1);
}
const site = path.join(outDir, profile.slug);
const check = spawnSync(process.execPath, [
  path.join(skillDir(), "scripts", "build_network.mjs"),
  path.join(site, `${profile.slug}.hocon`),
  "--manifest", path.join(site, "agent-manifest.json"),
  "--check",
], { encoding: "utf8" });
process.stdout.write(check.stdout);
process.stderr.write(check.stderr);
const shop = JSON.parse(await readFile(path.join(site, "shop.json"), "utf8"));
if (shop.whatsapp !== "919000000000" || shop.dataStatus !== "real") {
  console.error("FAIL: shop.json lost the owner's details");
  process.exit(1);
}
console.log(check.status === 0 ? `PASS: the kit's site for ${profile.slug} passes build_network.mjs --check.` : "FAIL");
process.exit(check.status);
