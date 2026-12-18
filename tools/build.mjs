// Build every CIRCULAR site into dist/<env>/<site>/.
//
//   node tools/build.mjs            # local origins
//   node tools/build.mjs --env prod # production origins from config/sites.json
//
// Each output folder is a complete static open agentic website, ready for its own host.
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, DIST, VENDOR_RUNTIME } from "./paths.mjs";
import { validateShop } from "../packages/core/shop-schema.js";
import { generateShopSite } from "../packages/sitegen/shop-site.js";

const args = process.argv.slice(2);
const env = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const origins = config.envs[env];
if (!origins) {
  console.error(`ERROR: unknown env "${env}". Use one of: ${Object.keys(config.envs).join(", ")}.`);
  process.exit(1);
}
const out = path.join(DIST, env);
await rm(out, { recursive: true, force: true });
const proxy = origins.proxy || null;
if (!proxy) {
  console.log(`note: envs.${env}.proxy is not set, so these sites ask visitors for their own AI key.`);
}

const readText = (dir) => (name) => readFile(path.join(dir, name), "utf8");

async function writeSite(dir, files) {
  for (const [rel, text] of files) {
    const file = path.join(dir, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
  }
  await cp(VENDOR_RUNTIME, path.join(dir, "runtime"), { recursive: true });
}

// Shops -----------------------------------------------------------------------------
const shopDir = path.join(ROOT, "data", "shops");
const directory = [];
let failed = false;
for (const file of (await readdir(shopDir)).filter((f) => f.endsWith(".json")).sort()) {
  const raw = JSON.parse(await readFile(path.join(shopDir, file), "utf8"));
  const { ok, errors, profile } = validateShop(raw);
  if (!ok) {
    failed = true;
    for (const e of errors) console.error(`ERROR: ${file}: ${e.field}: ${e.reason}`);
    continue;
  }
  if (!origins[profile.slug]) {
    failed = true;
    console.error(`ERROR: ${file}: no origin for ${profile.slug} in config/sites.json envs.${env}.`);
    continue;
  }
  const files = await generateShopSite(profile, readText(path.join(ROOT, "templates", "shop")), readText(path.join(ROOT, "packages", "core")), { proxy });
  await writeSite(path.join(out, profile.slug), files);
  directory.push({ profile, origin: origins[profile.slug] });
  console.log(`built ${profile.slug} -> ${origins[profile.slug]}/${profile.slug}`);
}
if (failed) process.exit(1);
if (args.includes("--shops-only")) process.exit(0);

// Front -----------------------------------------------------------------------------
const { generateFrontSite } = await import("../packages/sitegen/front-site.js");
const front = await generateFrontSite({
  proxy,
  origin: origins[config.front],
  shops: directory,
  readSite: readText(path.join(ROOT, "sites", "front")),
  readLib: readText(path.join(ROOT, "packages", "core")),
  readSitegen: readText(path.join(ROOT, "packages", "sitegen")),
  readShopTemplate: readText(path.join(ROOT, "templates", "shop")),
  runtimeFiles: await listFiles(VENDOR_RUNTIME),
});
await writeSite(path.join(out, "front"), front);
console.log(`built front -> ${origins[config.front]}/circular`);

async function listFiles(dir, prefix = "") {
  const result = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) result.push(...await listFiles(path.join(dir, entry.name), rel));
    else result.push(rel);
  }
  return result.sort();
}
