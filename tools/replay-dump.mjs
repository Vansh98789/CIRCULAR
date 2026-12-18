// Replay a request the proxy saved with --dump, after the proxy's own fixes, to check that
// the provider now accepts it. Prints the status and the start of the reply; never a key.
//
//   node tools/replay-dump.mjs dist/e2e-dumps/rejected-001.json
import { readFile } from "node:fs/promises";
import { loadEnv } from "./env.mjs";
import { PROVIDERS, fitToolCalls } from "../server/llm-proxy.js";

loadEnv();
const file = process.argv[2];
if (!file) {
  console.error("Usage: node tools/replay-dump.mjs <dump.json>");
  process.exit(2);
}
const dump = JSON.parse(await readFile(file, "utf8"));
const provider = PROVIDERS[dump.provider];
const key = process.env[provider.keyVar]?.trim();
const body = { ...dump.request, stream: false, messages: fitToolCalls(dump.request.messages, dump.provider) };
const t0 = Date.now();
const r = await fetch(`${provider.url}/chat/completions`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(60_000),
});
const text = (await r.text()).split(key).join("[key]");
console.log(`was ${dump.status} on ${dump.provider} ${dump.model}; now ${r.status} in ${Date.now() - t0}ms`);
try {
  const m = JSON.parse(text).choices[0].message;
  console.log(m.tool_calls ? `tool calls: ${m.tool_calls.map((c) => c.function.name).join(", ")}` : `text: ${String(m.content).slice(0, 200)}`);
} catch {
  console.log(text.replace(/\s+/g, " ").slice(0, 300));
}
