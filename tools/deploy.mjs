// Deploy CIRCULAR to Cloudflare: the model proxy as a Worker, and every site as its own
// Pages project (its own origin). Run `npx wrangler login` once first.
//
//   node tools/deploy.mjs --proxy       # deploy the model proxy (keys from .env become secrets)
//   node tools/build.mjs --env prod && node tools/check.mjs --env prod
//   node tools/deploy.mjs               # shows the site commands
//   node tools/deploy.mjs --yes         # deploys every site
//
// After the proxy's first deploy, put its URL plus /v1 in config/sites.json envs.prod.proxy
// and build again, so the sites pay for visitors' AI calls.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, DIST } from "./paths.mjs";
import { loadEnv } from "./env.mjs";

const args = process.argv.slice(2);
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const prod = config.envs.prod;
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const wrangler = (list, input) => spawnSync(npx, ["wrangler", ...list], { stdio: input === undefined ? "inherit" : ["pipe", "inherit", "inherit"], input, shell: process.platform === "win32" });

if (args.includes("--proxy")) {
  loadEnv();
  const toml = path.join(ROOT, "server", "wrangler.toml");
  const origins = Object.entries(prod).filter(([k, v]) => k !== "proxy" && v).map(([, v]) => v).join(",");
  for (const name of ["GEMINI_API_KEY", "GROQ_API_KEY"]) {
    if (!process.env[name]) continue;
    console.log(`Setting the ${name} secret on the Worker…`);
    if (wrangler(["secret", "put", name, "--config", toml], process.env[name]).status !== 0) process.exit(1);
  }
  const shopTools = Object.keys(prod).filter((k) => k !== "proxy" && k !== config.front).join(",");
  const r = wrangler(["deploy", "--config", toml, "--var", `ALLOWED_ORIGINS:${origins}`, "--var", `SHOP_TOOLS:${shopTools}`]);
  if (r.status === 0) console.log("\nNow put the Worker's URL plus /v1 in config/sites.json envs.prod.proxy, then build and deploy the sites.");
  process.exit(r.status ?? 1);
}

const run = args.includes("--yes");
let failed = 0;
for (const [slug, origin] of Object.entries(prod)) {
  if (slug === "proxy") continue;
  const dir = path.join(DIST, "prod", slug);
  if (!existsSync(dir)) {
    console.error(`ERROR: ${dir} is missing. Run node tools/build.mjs --env prod first.`);
    process.exit(1);
  }
  const project = new URL(origin).hostname.split(".")[0];
  const list = ["pages", "deploy", dir, "--project-name", project, "--branch", "main", "--commit-dirty=true"];
  console.log(`${run ? "Deploying" : "Would run"}: npx wrangler ${list.join(" ")}`);
  if (run && wrangler(list).status !== 0) failed += 1;
}
if (!prod.proxy) console.log("\nnote: envs.prod.proxy is not set, so the live sites will ask visitors for a key. Run node tools/deploy.mjs --proxy first.");
if (!run) console.log("\nAdd --yes to deploy.");
process.exit(failed ? 1 : 0);
