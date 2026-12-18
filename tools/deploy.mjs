// Deploy every production site to its own Cloudflare Pages project, so each one gets its
// own origin. Needs a Cloudflare account: run `npx wrangler login` once first.
//
//   node tools/build.mjs --env prod && node tools/check.mjs --env prod
//   node tools/deploy.mjs            # prints the commands
//   node tools/deploy.mjs --yes      # runs them
//
// The project name is the host's first label in config/sites.json envs.prod, such as
// circular-india for https://circular-india.pages.dev. If Cloudflare gives a project a
// different address, put the real one in config/sites.json and build and deploy again:
// the front site's allowed_peers and partner URLs must match the shops' real origins.
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { ROOT, DIST } from "./paths.mjs";

const run = process.argv.includes("--yes");
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
let failed = 0;
for (const [slug, origin] of Object.entries(config.envs.prod)) {
  const dir = path.join(DIST, "prod", slug);
  if (!existsSync(dir)) {
    console.error(`ERROR: ${dir} is missing. Run node tools/build.mjs --env prod first.`);
    process.exit(1);
  }
  const project = new URL(origin).hostname.split(".")[0];
  const args = ["wrangler", "pages", "deploy", dir, "--project-name", project, "--branch", "main", "--commit-dirty=true"];
  console.log(`${run ? "Deploying" : "Would run"}: npx ${args.join(" ")}`);
  if (run) {
    const r = spawnSync(npx, args, { stdio: "inherit", shell: process.platform === "win32" });
    if (r.status !== 0) failed += 1;
  }
}
if (!run) console.log("\nAdd --yes to deploy. Then check each site with node conformance/check_site.mjs <origin>/ in the agentic-web repo.");
process.exit(failed ? 1 : 0);
