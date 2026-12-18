// Drive a real conversation on the served front site in headless Chrome, as a visitor
// would: type each message, allow every consent card, wait for the turn to finish, and
// print the chat and the decision panel. Uses the real model through CIRCULAR's proxy.
//
//   node tools/build.mjs --env e2e
//   node tools/serve.mjs --env e2e --dump dist/e2e-dumps     (in another terminal)
//   node tools/chat-e2e.mjs --env e2e "My 3 year old HP won't charge" "No warranty, it just stopped"
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ROOT } from "./paths.mjs";

const args = process.argv.slice(2);
const envName = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const messages = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--env");
if (!messages.length) {
  console.error('Usage: node tools/chat-e2e.mjs [--env e2e] "first message" ["second message" ...]');
  process.exit(2);
}
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const front = `${config.envs[envName].front}/`;
const chrome = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find((p) => existsSync(p));
const port = 9333;
const profile = await mkdtemp(path.join(os.tmpdir(), "circular-e2e-"));
const browser = spawn(chrome, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1280,1000", "about:blank"], { stdio: "ignore" });

async function target() {
  for (let i = 0; i < 50; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // Chrome is still starting.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Chrome did not start.");
}

const ws = new WebSocket(await target());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === "Runtime.exceptionThrown") {
    console.log(`  [page exception] ${msg.params.exceptionDetails.exception?.description?.split("\n")[0] || msg.params.exceptionDetails.text}`);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
    console.log(`  [console.error] ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)}`);
  }
});
const send = (method, params = {}) => new Promise((resolve) => {
  id += 1;
  pending.set(id, resolve);
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluation failed");
  return r.result?.result?.value;
};

try {
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Page.navigate", { url: front });
  const ready = await evaluate(`(async () => {
    for (let i = 0; i < 100; i++) {
      const input = document.querySelector("#ns-input");
      const status = document.querySelector("#assistant-status")?.textContent || "";
      if (input && /ready|offline|couldn't/i.test(status)) return status;
      await new Promise((r) => setTimeout(r, 200));
    }
    return "timeout";
  })()`);
  console.log(`page: ${front} (${ready})`);
  let seen = await evaluate(`document.querySelectorAll("#ns-msgs .ns-msg").length`);
  for (const text of messages) {
    console.log(`\n> ${text}`);
    const t0 = Date.now();
    const result = await evaluate(`(async (text) => {
      const input = document.querySelector("#ns-input");
      const bar = document.querySelector(".ns-inputbar");
      input.value = text;
      document.querySelector("#ns-send").click();
      const start = Date.now();
      let active = false, idle = null, consents = 0;
      while (Date.now() - start < 240000) {
        for (const b of document.querySelectorAll('#ns-msgs .ns-consent button[data-d="allow"]')) { b.click(); consents++; }
        const on = bar.dataset.turnActive === "true";
        if (on) { active = true; idle = null; }
        else if (active) { idle ??= Date.now(); if (Date.now() - idle > 2500) break; }
        else if (Date.now() - start > 15000) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      return { consents, timedOut: Date.now() - start >= 240000 };
    })(${JSON.stringify(text)})`);
    const msgs = await evaluate(`[...document.querySelectorAll("#ns-msgs .ns-msg")].map((m) => ({ cls: m.className, text: m.innerText }))`);
    for (const m of msgs.slice(seen)) {
      const who = m.cls.includes("user") ? "you" : m.cls.includes("consent") ? "card" : m.cls.includes("turn-status") ? "status" : "bot";
      if (who === "you") continue;
      console.log(`  [${who}] ${m.text.replace(/\n{2,}/g, "\n").replace(/\n/g, "\n         ").slice(0, 1500)}`);
    }
    seen = msgs.length;
    console.log(`  (${Math.round((Date.now() - t0) / 1000)}s, ${result.consents} consent card(s) allowed${result.timedOut ? ", TIMED OUT" : ""})`);
  }
  const decision = await evaluate(`(() => {
    const panel = document.querySelector("#decision");
    if (!panel || panel.hidden) return null;
    return {
      verdict: document.querySelector("#decision-heading").textContent,
      options: [...document.querySelectorAll("#decision-options .option")].map((o) => o.querySelector("h3").textContent + " | " + o.querySelector(".option-name p").textContent + " | " + [...o.querySelectorAll(".stat strong")].map((s) => s.textContent).join(" | ") + (o.querySelector(".btn-wa") ? " | [Book]" : "")),
    };
  })()`);
  console.log(decision ? `\nDECISION: ${decision.verdict}\n  ${decision.options.join("\n  ")}` : "\nDECISION: none shown");
} finally {
  ws.close();
  browser.kill();
  await new Promise((r) => setTimeout(r, 500));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
