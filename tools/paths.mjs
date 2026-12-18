// Shared paths for the build and check tools.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DIST = path.join(ROOT, "dist");
export const VENDOR_RUNTIME = path.join(ROOT, "vendor", "runtime");

/**
 * Find the clone of cognizant-ai-labs/agentic-web, for its build and check scripts.
 *
 * :return: The folder, or null when none is found.
 */
export function agenticWebDir() {
  const candidates = [
    process.env.AGENTIC_WEB_DIR,
    path.join(ROOT, "..", "agentic-web"),
    path.join(ROOT, "..", "agentic-web-ref"),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "skills", "agentify-website", "scripts", "build_network.mjs"))) {
      return path.resolve(dir);
    }
  }
  return null;
}

export function skillDir() {
  const dir = agenticWebDir();
  return dir ? path.join(dir, "skills", "agentify-website") : null;
}
