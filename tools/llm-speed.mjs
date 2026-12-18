// Time a small tool-calling request on each provider and model, with keys from .env.
// Prints only timings, status and the tool called; never a key.
//
//   node tools/llm-speed.mjs
import { loadEnv } from "./env.mjs";
import { PROVIDERS } from "../server/llm-proxy.js";

loadEnv();
const keys = [process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY].filter(Boolean).map((k) => k.trim());
const hide = (s) => keys.reduce((t, k) => t.split(k).join("[key]"), s);

const tools = [{
  type: "function",
  function: {
    name: "website_check_warranty",
    description: "Warranty guidance for a laptop.",
    parameters: {
      type: "object",
      properties: {
        brand: { type: "string" },
        age_months: { type: "integer" },
        damage_type: { type: "string", enum: ["defect", "accidental", "liquid", "wear", "unknown"] },
      },
      required: ["brand", "age_months", "damage_type"],
    },
  },
}];
const messages = [
  { role: "system", content: "You help with broken laptops. Use tools." },
  { role: "user", content: "My 3 year old HP laptop stopped charging by itself. Is it under warranty?" },
];

const runs = [
  ["gemini", "models/gemini-3.8-flash", "low"],
  ["gemini", "models/gemini-3.8-flash", null],
  ["gemini", "models/gemini-3.5-flash-lite", "low"],
  ["gemini", "models/gemini-flash-lite-latest", "low"],
  ["groq", "openai/gpt-oss-120b", "low"],
];

for (const [id, model, effort] of runs) {
  const provider = PROVIDERS[id];
  const key = process.env[provider.keyVar]?.trim();
  if (!key) continue;
  const body = { model, stream: true, max_tokens: 1500, tools, messages };
  if (effort) body.reasoning_effort = effort;
  const t0 = Date.now();
  try {
    const r = await fetch(`${provider.url}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const head = Date.now() - t0;
    const text = await r.text();
    const tool = /"name":\s*"(\w+)"/.exec(text)?.[1];
    console.log(`${model.padEnd(34)} effort=${String(effort || "default").padEnd(7)} status=${r.status} headers=${head}ms total=${Date.now() - t0}ms ${tool ? `tool=${tool}` : hide(text).replace(/\s+/g, " ").slice(0, 120)}`);
  } catch (error) {
    console.log(`${model.padEnd(34)} effort=${String(effort || "default").padEnd(7)} ERROR ${error.message} after ${Date.now() - t0}ms`);
  }
}
