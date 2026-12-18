// Serve every built site of one environment on its own origin with the skill's
// serve_site.mjs (which sends the CORS headers real hosts must send), plus CIRCULAR's model
// proxy with keys from .env. Stop with Ctrl+C.
//
//   npm run build && npm run serve
//   node tools/build.mjs --env e2e && node tools/serve.mjs --env e2e   (a second copy on other ports)
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT, DIST, skillDir } from "./paths.mjs";

const args = process.argv.slice(2);
const envName = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const sites = config.envs[envName];
const script = path.join(skillDir(), "scripts", "serve_site.mjs");
const children = [];

function run(label, list) {
  const child = spawn(process.execPath, list, { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => process.stdout.write(`[${label}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${label}] ${d}`));
  children.push(child);
  return child;
}

if (sites.proxy) {
  const proxyArgs = [path.join(ROOT, "tools", "proxy.mjs"), "--env", envName];
  if (args.includes("--dump")) proxyArgs.push("--dump", args[args.indexOf("--dump") + 1]);
  if (args.includes("--eval")) proxyArgs.push("--eval");
  const proxy = run("proxy", proxyArgs);
  proxy.on("exit", (code) => {
    if (code) console.error("[proxy] stopped. The sites will ask for a key until it runs. Check .env.");
  });
}
for (const [slug, origin] of Object.entries(sites)) {
  if (slug === "proxy") continue;
  const url = new URL(origin);
  const host = url.hostname === "[::1]" ? "::1" : "127.0.0.1";
  const list = [script, path.join(DIST, envName, slug), "--port", url.port, "--host", host];
  if (host !== "::1") list.push("--open-as", url.hostname);
  if (args.includes("--log")) list.push("--log", path.join(DIST, `serve-${envName}-${slug}.log`));
  run(slug, list);
}
console.log(`\nCIRCULAR: ${sites.front}/   Join as a shop: ${sites.front}/join/\n`);
const stop = () => { for (const c of children) c.kill(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
