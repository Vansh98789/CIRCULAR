// Serve every built local site on its own origin with the skill's serve_site.mjs (which
// sends the CORS headers real hosts must send), plus CIRCULAR's model proxy with keys
// from .env. Stop with Ctrl+C.
//
//   npm run build && npm run serve
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, DIST, skillDir } from "./paths.mjs";

const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const script = path.join(skillDir(), "scripts", "serve_site.mjs");
const children = [];

function run(label, args) {
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => process.stdout.write(`[${label}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${label}] ${d}`));
  children.push(child);
  return child;
}

const local = config.envs.local;
if (local.proxy) {
  const proxy = run("proxy", [path.join(ROOT, "tools", "proxy.mjs")]);
  proxy.on("exit", (code) => {
    if (code) console.error("[proxy] stopped. The sites will ask for a key until it runs. Check .env.");
  });
}
for (const [slug, origin] of Object.entries(local)) {
  if (slug === "proxy") continue;
  const url = new URL(origin);
  const host = url.hostname === "[::1]" ? "::1" : "127.0.0.1";
  const args = [script, path.join(DIST, "local", slug), "--port", url.port, "--host", host];
  if (host !== "::1") args.push("--open-as", url.hostname);
  if (process.argv.includes("--log")) args.push("--log", path.join(DIST, `serve-${slug}.log`));
  run(slug, args);
}
console.log(`\nCIRCULAR: ${local.front}/   Join as a shop: ${local.front}/join/\n`);
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
