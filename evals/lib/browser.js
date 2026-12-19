// A small Chrome DevTools Protocol driver for the eval harness: start headless Chrome,
// open the CIRCULAR page, and play a visitor's turns. No third-party packages.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function findChrome() {
  return process.env.CHROME || [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((p) => existsSync(p));
}

export class Browser {
  static async launch(port = 9333) {
    const chrome = findChrome();
    if (!chrome) throw new Error("Chrome not found. Set CHROME to its path.");
    const profile = await mkdtemp(path.join(os.tmpdir(), "circular-eval-"));
    const proc = spawn(chrome, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=1280,1000", "about:blank"], { stdio: "ignore" });
    let url = null;
    for (let i = 0; i < 75 && !url; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        url = list.find((t) => t.type === "page")?.webSocketDebuggerUrl || null;
      } catch {
        // Still starting.
      }
      if (!url) await new Promise((r) => setTimeout(r, 200));
    }
    if (!url) throw new Error("Chrome did not start.");
    const b = new Browser(proc, profile, new WebSocket(url));
    await new Promise((r) => b.ws.addEventListener("open", r, { once: true }));
    await b.send("Runtime.enable");
    await b.send("Page.enable");
    return b;
  }

  constructor(proc, profile, ws) {
    this.proc = proc;
    this.profile = profile;
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.errors = [];
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        this.pending.get(msg.id)(msg);
        this.pending.delete(msg.id);
      } else if (msg.method === "Runtime.exceptionThrown") {
        this.errors.push(msg.params.exceptionDetails.exception?.description?.split("\n")[0] || msg.params.exceptionDetails.text);
      }
    });
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      this.id += 1;
      this.pending.set(this.id, resolve);
      this.ws.send(JSON.stringify({ id: this.id, method, params }));
    });
  }

  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "evaluation failed");
    return r.result?.result?.value;
  }

  /**
   * Open the page fresh and wait for the assistant to be ready.
   */
  async open(url) {
    this.errors = [];
    await this.send("Page.navigate", { url });
    return this.evaluate(`(async () => {
      await new Promise((r) => setTimeout(r, 300));
      for (let i = 0; i < 150; i++) {
        const input = document.querySelector("#ns-input");
        const status = document.querySelector("#assistant-status")?.textContent || "";
        if (input && /ready|offline|couldn't/i.test(status)) return status;
        await new Promise((r) => setTimeout(r, 200));
      }
      return "timeout";
    })()`);
  }

  /**
   * Play one visitor turn: type, send, allow every consent card, answer every booking
   * dialog (decline unless told to confirm), and wait until the turn is over.
   *
   * :return: {bot, consents, dialogs, timedOut, ms}
   */
  async turn(text, { confirmBooking = false, timeoutMs = 180_000 } = {}) {
    const t0 = Date.now();
    const result = await this.evaluate(`(async (text, confirmBooking, timeoutMs) => {
      const msgs = () => [...document.querySelectorAll("#ns-msgs .ns-msg")];
      const before = msgs().length;
      const input = document.querySelector("#ns-input");
      const bar = document.querySelector(".ns-inputbar");
      input.value = text;
      document.querySelector("#ns-send").click();
      const start = Date.now();
      let active = false, idle = null;
      const dialogs = [];
      while (Date.now() - start < timeoutMs) {
        for (const b of document.querySelectorAll('#ns-msgs .ns-consent button[data-d="allow"]')) b.click();
        const dialog = document.querySelector("dialog.assistant-review[open], body > dialog[open]");
        if (dialog) {
          dialogs.push(dialog.innerText.slice(0, 600));
          const button = confirmBooking ? dialog.querySelector(".review-confirm") : dialog.querySelector(".assistant-decline");
          (button || dialog.querySelector("button"))?.click();
        }
        const on = bar.dataset.turnActive === "true";
        if (on) { active = true; idle = null; }
        else if (active) { idle ??= Date.now(); if (Date.now() - idle > 2500) break; }
        else if (Date.now() - start > 15000) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      const fresh = msgs().slice(before);
      return {
        bot: fresh.filter((m) => m.matches(".bot:not(.ns-consent):not(.ns-turn-status)")).map((m) => m.innerText.trim()).filter(Boolean),
        consents: fresh.filter((m) => m.matches(".ns-consent")).map((m) => m.innerText.trim()),
        dialogs,
        timedOut: Date.now() - start >= timeoutMs,
      };
    })(${JSON.stringify(text)}, ${confirmBooking}, ${timeoutMs})`).catch((error) => ({ harnessError: error.message }));
    // Chrome can return nothing, for example if the page reloaded mid-turn. Record it as
    // a harness error instead of crashing the run; the case then fails no_error.
    if (!result || !Array.isArray(result.bot)) {
      return { bot: [`[harness] the turn returned no result${result?.harnessError ? `: ${result.harnessError.split("\n")[0]}` : ""}`], consents: [], dialogs: [], timedOut: false, harnessError: true, ms: Date.now() - t0 };
    }
    return { ...result, ms: Date.now() - t0 };
  }

  async close() {
    try {
      this.ws.close();
    } catch {
      // Already closed.
    }
    this.proc.kill();
    await new Promise((r) => setTimeout(r, 500));
    await rm(this.profile, { recursive: true, force: true }).catch(() => {});
  }
}
