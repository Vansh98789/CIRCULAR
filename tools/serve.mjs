// Serve every built local site on its own origin with the skill's serve_site.mjs, which
// sends the CORS headers real hosts must send. Stop with Ctrl+C.
//
//   node tools/build.mjs && node tools/serve.mjs
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, DIST, skillDir } from "./paths.mjs";

const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const script = path.join(skillDir(), "scripts", "serve_site.mjs");
const children = [];
for (const [slug, origin] of Object.entries(config.envs.local)) {
  const url = new URL(origin);
  const host = url.hostname === "[::1]" ? "::1" : "127.0.0.1";
  const args = [script, path.join(DIST, "local", slug), "--port", url.port, "--host", host];
  if (host !== "::1") args.push("--open-as", url.hostname);
  if (process.argv.includes("--log")) args.push("--log", path.join(DIST, `serve-${slug}.log`));
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => process.stdout.write(`[${slug}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${slug}] ${d}`));
  children.push(child);
}
console.log(`Open ${config.envs.local.front}/ for CIRCULAR and ${config.envs.local.front}/join/ for the kit.`);
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
