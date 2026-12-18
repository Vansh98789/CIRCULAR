// Run the skill's check_partner.mjs against each locally served site, as the front site's
// browser would see it. Serve the sites first with node tools/serve.mjs.
//
//   node tools/partner-check.mjs [--env local|prod]
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, skillDir } from "./paths.mjs";

const args = process.argv.slice(2);
const env = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const origins = config.envs[env];
const script = path.join(skillDir(), "scripts", "check_partner.mjs");
let failures = 0;
for (const [slug, origin] of Object.entries(origins)) {
  if (slug === "proxy" || (only && slug !== only)) continue;
  const network = slug === config.front ? "circular" : slug;
  const targets = slug === config.front ? [[]] : [["--origin", origins[config.front]], []];
  for (const extra of targets) {
    const result = spawnSync(process.execPath, [script, `${origin}/${network}`, ...extra], { encoding: "utf8", timeout: 60000 });
    const output = `${result.stdout}${result.stderr}`;
    const ok = result.status === 0;
    if (!ok) failures += 1;
    console.log(`${ok ? "PASS" : "FAIL"} ${origin}/${network}${extra.length ? ` from ${extra[1]}` : " from any site"}`);
    for (const line of output.split("\n").filter((l) => /^(ERROR|WARNING|OK)/.test(l.trim()))) console.log(`  ${line.trim()}`);
    if (args.includes("--verbose")) console.log(output);
  }
}
process.exit(failures ? 1 : 0);
