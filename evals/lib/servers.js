// Build and start the e2e copy of the sites and the model proxy in eval mode, for the
// eval scripts. Ports come from config/sites.json envs.e2e, so a running dev copy on the
// local ports is never touched.
import { spawn, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "../../tools/paths.mjs";

export async function e2eSites() {
  const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
  return config.envs.e2e;
}

/**
 * Build the e2e sites, start them and the proxy, and wait until the proxy answers.
 *
 * :return: {sites, control, stop()} where control is the proxy's base without /v1.
 */
export async function startE2e({ env = {} } = {}) {
  // EVAL_MAX_WAIT_MS lets the proxy wait longer for a per-minute rate limit to refill in
  // eval runs on free tiers. Production keeps the default, so visitors aren't kept waiting.
  if (process.env.EVAL_MAX_WAIT_MS) env = { MAX_WAIT_MS: process.env.EVAL_MAX_WAIT_MS, ...env };
  const build = spawnSync(process.execPath, [path.join(ROOT, "tools", "build.mjs"), "--env", "e2e"], { cwd: ROOT, encoding: "utf8" });
  if (build.status !== 0) throw new Error(`build failed:\n${build.stdout}${build.stderr}`);
  const sites = await e2eSites();
  const control = sites.proxy.replace(/\/v1$/, "");
  const server = spawn(process.execPath, [path.join(ROOT, "tools", "serve.mjs"), "--env", "e2e", "--eval"], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    // The harness sends every case from one address, so the per-visitor limit is lifted.
    env: { ...process.env, PER_VISITOR_HOURLY: "1000000", DAILY_LIMIT: "1000000", FEEDBACK_PER_VISITOR_HOURLY: "1000", ...env },
  });
  const log = [];
  server.stdout.on("data", (d) => log.push(String(d)));
  server.stderr.on("data", (d) => log.push(String(d)));
  const stop = () => server.kill();
  process.on("exit", stop);
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await fetch(`${control}/eval/trace`)).ok) return { sites, control, stop, log };
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  stop();
  throw new Error(`the proxy did not start:\n${log.join("")}`);
}
