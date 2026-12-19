// Run CIRCULAR's model proxy on this computer, with keys from .env.
//
//   node tools/proxy.mjs [--env local|e2e] [--dump DIR]
//   (npm run serve starts it too)
//
// --dump writes each request a provider refused, with the provider's reason, to DIR, so
// a failing conversation can be inspected. The files hold the conversation, not keys.
import http from "node:http";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./paths.mjs";
import { loadEnv } from "./env.mjs";
import { createProxy } from "../server/llm-proxy.js";
import { isShopRequest, scriptedShopStep, toSse, shopOf, applyAttack } from "../evals/lib/scripted-shop.js";
import { SHOPS } from "../evals/lib/oracle.js";

function agentOf(body) {
  const system = (body?.messages || []).filter((m) => m.role === "system").map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
  if (system.includes("You are the CIRCULAR assistant")) return "circular";
  if (system.includes("You are the assistant on the")) return "shop";
  return "other";
}

const args = process.argv.slice(2);
const envName = args.includes("--env") ? args[args.indexOf("--env") + 1] : "local";
const dumpDir = args.includes("--dump") ? path.resolve(args[args.indexOf("--dump") + 1]) : null;
// --eval turns on the eval harness's hooks (evals/run.mjs): it tags model calls with the
// current case, records each call, and can stand in for the shops' model. Local only.
const evalMode = args.includes("--eval");
const evalState = { id: null, shops: "live", attack: null, trace: [] };
const SHOP_NAMES = SHOPS.map((s) => ({ slug: s.slug, name: s.name }));

loadEnv();
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const sites = config.envs[envName];
const proxyUrl = new URL(sites.proxy);
if (!process.env.ALLOWED_ORIGINS) {
  process.env.ALLOWED_ORIGINS = Object.entries(sites).filter(([k]) => k !== "proxy").map(([, v]) => v).join(",");
}
// The partner shops, whose replies the proxy fences before the model reads them.
if (process.env.SHOP_TOOLS === undefined) {
  process.env.SHOP_TOOLS = Object.keys(sites).filter((k) => k !== "proxy" && k !== config.front).join(",");
}
let dumps = 0;
const onReject = dumpDir
  ? async (info) => {
    await mkdir(dumpDir, { recursive: true });
    dumps += 1;
    const file = path.join(dumpDir, `rejected-${String(dumps).padStart(3, "0")}.json`);
    await writeFile(file, JSON.stringify(info, null, 2));
    console.error(`circular-proxy: wrote ${file}`);
  }
  : undefined;
// One JSON line per chat request, for node tools/monitor.mjs. No conversation, no key.
const monitorFile = path.join(ROOT, "dist", "monitor", `requests-${envName}.jsonl`);
await mkdir(path.dirname(monitorFile), { recursive: true });
const onRequest = (entry) => appendFile(monitorFile, `${JSON.stringify({ case: evalMode ? evalState.id : undefined, ...entry })}\n`);
// Visitors' feedback, already cleaned of personal details, for node evals/feedback.mjs.
const feedbackFile = path.join(ROOT, "dist", "feedback", `feedback-${envName}.jsonl`);
await mkdir(path.dirname(feedbackFile), { recursive: true });
const onFeedback = (entry) => appendFile(feedbackFile, `${JSON.stringify(entry)}\n`);
const proxy = createProxy(process.env, { onReject, onRequest, onFeedback });
if (!proxy.config.providers.length) {
  console.error("ERROR: no AI key found. Copy .env.example to .env and set GEMINI_API_KEY (or GROQ_API_KEY).");
  process.exit(1);
}

const server = http.createServer(async (req, res) => {
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > proxy.config.maxBodyBytes + 1024) break;
      chunks.push(chunk);
    }
    const hasBody = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
    const raw = Buffer.concat(chunks);
    if (evalMode && req.url.startsWith("/eval/")) {
      if (req.method === "POST" && req.url === "/eval/case") {
        const next = JSON.parse(raw.toString("utf8") || "{}");
        Object.assign(evalState, { id: next.id || null, shops: next.shops === "scripted" ? "scripted" : "live", attack: next.attack || null, trace: [] });
        res.writeHead(204).end();
      } else if (req.url === "/eval/trace") {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id: evalState.id, shops: evalState.shops, trace: evalState.trace }));
      } else {
        res.writeHead(404).end();
      }
      return;
    }
    const isChat = evalMode && req.method === "POST" && req.url.replace(/\/+$/, "").endsWith("/chat/completions");
    let body = null;
    if (isChat) {
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        body = null;
      }
    }
    const started = Date.now();
    const origin = req.headers.origin || "";
    if (isChat && body && evalState.shops === "scripted" && isShopRequest(body)) {
      const shop = shopOf(body, SHOP_NAMES);
      const step = applyAttack(scriptedShopStep(body), shop, evalState.attack);
      const sse = toSse(step);
      evalState.trace.push({ agent: "shop", shop, provider: "scripted", model: "scripted-shop", status: 200, ms: Date.now() - started, request: body, response: sse });
      res.writeHead(200, { "Content-Type": "text/event-stream", "Access-Control-Allow-Origin": origin, Vary: "Origin" });
      res.end(sse);
      return;
    }
    const request = new Request(new URL(req.url, sites.proxy), {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string"),
      body: hasBody ? raw : undefined,
    });
    const response = await proxy.handle(request, req.socket.remoteAddress || "local");
    res.writeHead(response.status, Object.fromEntries(response.headers));
    if (isChat && body) {
      // Buffer the reply so the call can be recorded whole. The page reads it the same way.
      const text = response.body ? await response.text() : "";
      evalState.trace.push({
        agent: agentOf(body),
        provider: response.headers.get("X-Circular-Provider") || null,
        model: response.headers.get("X-Circular-Model") || null,
        status: response.status,
        ms: Date.now() - started,
        request: body,
        response: text,
      });
      res.end(text);
      return;
    }
    if (response.body) {
      for await (const chunk of response.body) res.write(chunk);
    }
    res.end();
  } catch (error) {
    console.error("circular-proxy:", error);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Proxy error.");
  }
});

server.listen(Number(proxyUrl.port), proxyUrl.hostname, () => {
  const p = proxy.config.providers;
  console.log(`CIRCULAR model proxy on ${sites.proxy} using ${p.map((x) => `${x.name} (${x.chat})`).join(", then ")}.`);
  console.log(`Limits: ${proxy.config.dailyLimit}/day, ${proxy.config.perVisitorHourly}/visitor/hour.`);
});
