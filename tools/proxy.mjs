// Run CIRCULAR's model proxy on this computer, with keys from .env.
//
//   node tools/proxy.mjs        (npm run serve starts it too)
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./paths.mjs";
import { loadEnv } from "./env.mjs";
import { createProxy } from "../server/llm-proxy.js";

loadEnv();
const config = JSON.parse(await readFile(path.join(ROOT, "config", "sites.json"), "utf8"));
const local = config.envs.local;
const proxyUrl = new URL(local.proxy);
if (!process.env.ALLOWED_ORIGINS) {
  process.env.ALLOWED_ORIGINS = Object.entries(local).filter(([k]) => k !== "proxy").map(([, v]) => v).join(",");
}
const proxy = createProxy(process.env);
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
    const request = new Request(new URL(req.url, local.proxy), {
      method: req.method,
      headers: Object.entries(req.headers).filter(([, v]) => typeof v === "string"),
      body: hasBody ? Buffer.concat(chunks) : undefined,
    });
    const response = await proxy.handle(request, req.socket.remoteAddress || "local");
    res.writeHead(response.status, Object.fromEntries(response.headers));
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
  console.log(`CIRCULAR model proxy on ${local.proxy} using ${p.map((x) => `${x.name} (${x.chat})`).join(", then ")}.`);
  console.log(`Limits: ${proxy.config.dailyLimit}/day, ${proxy.config.perVisitorHourly}/visitor/hour.`);
});
