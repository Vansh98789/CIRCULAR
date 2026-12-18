// Check every built site with the agentify-website skill's own build_network.mjs --check.
// It parses each network with the runtime, runs the runtime's validator and the skill's
// checks, and fails when any generated file differs from what the skill would write.
//
//   node tools/check.mjs [--env local|prod]
import { spawnSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { DIST, skillDir } from "./paths.mjs";

const args = process.argv.slice(2);
const env = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const skill = skillDir();
if (!skill) {
  console.error("ERROR: agentic-web clone not found. Clone it next to this repo, or set AGENTIC_WEB_DIR.");
  process.exit(2);
}
const root = path.join(DIST, env);
if (!existsSync(root)) {
  console.error(`ERROR: ${root} does not exist. Run node tools/build.mjs --env ${env} first.`);
  process.exit(2);
}
let failures = 0;
for (const entry of (await readdir(root, { withFileTypes: true })).filter((e) => e.isDirectory())) {
  const site = path.join(root, entry.name);
  const manifest = JSON.parse(await readFile(path.join(site, "agent-manifest.json"), "utf8"));
  const name = manifest.networks[0].name;
  const result = spawnSync(process.execPath, [
    path.join(skill, "scripts", "build_network.mjs"),
    path.join(site, `${name}.hocon`),
    "--manifest", path.join(site, "agent-manifest.json"),
    "--check",
  ], { encoding: "utf8" });
  const output = `${result.stdout}${result.stderr}`;
  const problems = output.split("\n").filter((l) => /^(ERROR|WARNING)/.test(l.trim()));
  const ok = result.status === 0;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${entry.name} (${name})`);
  for (const line of problems) console.log(`  ${line.trim()}`);
  if (!ok && !problems.length) console.log(output);
  if (args.includes("--verbose")) console.log(output);
}
process.exit(failures ? 1 : 0);
