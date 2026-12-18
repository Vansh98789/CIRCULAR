// Take desktop and phone screenshots of the served local sites with headless Chrome,
// for design review and the submission. Serve the sites first (npm run serve).
//
//   node tools/shots.mjs
import { spawnSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, DIST } from "./paths.mjs";

const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const local = config.envs.local;
const chrome = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => existsSync(p));
if (!chrome) {
  console.error("ERROR: Chrome not found. Set CHROME to its path.");
  process.exit(1);
}
const out = path.join(DIST, "shots");
await mkdir(out, { recursive: true });
const profile = path.join(os.tmpdir(), "circular-shots");

function shot(name, url, size) {
  spawnSync(chrome, ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${profile}`,
    "--virtual-time-budget=10000", `--window-size=${size}`, `--screenshot=${path.join(out, `${name}.png`)}`, url], { stdio: "ignore" });
  console.log(`dist/shots/${name}.png`);
}

const pages = { front: `${local.front}/`, join: `${local.front}/join/`, shop: `${local.fixpoint_koramangala}/` };
for (const [name, url] of Object.entries(pages)) shot(`${name}-desktop`, url, "1440,2000");

// Phones: headless Chrome won't make a window narrower than about 500px, so the pages
// are shown in 390px frames side by side.
const frameDir = path.join(DIST, "local", "front", "_shots");
await mkdir(frameDir, { recursive: true });
const frames = Object.values(pages).map((u) => `<iframe src="${u}" style="width:390px;height:1800px;border:0;background:#fff"></iframe>`).join("");
await writeFile(path.join(frameDir, "phones.html"), `<!doctype html><body style="margin:0;display:flex;gap:16px;background:#888">${frames}</body>`);
shot("phones", `${local.front}/_shots/phones.html`, "1210,1800");
await rm(frameDir, { recursive: true, force: true });
