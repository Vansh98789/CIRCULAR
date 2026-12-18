// Check how each provider handles a conversation whose earlier tool call came from the
// other provider: Gemini 3 wants a thought signature on every tool call, and Groq may
// refuse Gemini's extra fields. Prints status and the start of each reply; never a key.
//
//   node tools/mixed-history.mjs
import { loadEnv } from "./env.mjs";
import { PROVIDERS } from "../server/llm-proxy.js";

loadEnv();
const keys = [process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY].filter(Boolean).map((k) => k.trim());
const hide = (s) => keys.reduce((t, k) => t.split(k).join("[key]"), s);
const tools = [{ type: "function", function: { name: "lookup", description: "Look up a laptop fact.", parameters: { type: "object", properties: { q: { type: "string" } }, required: ["q"] } } }];

function history(extra) {
  return [
    { role: "user", content: "Is my HP under warranty? Use the tool." },
    { role: "assistant", content: null, tool_calls: [{ id: "call_1", type: "function", function: { name: "lookup", arguments: '{"q":"hp warranty"}' }, ...extra }] },
    { role: "tool", tool_call_id: "call_1", content: '{"warranty":"12 months"}' },
    { role: "user", content: "Thanks. Answer in one sentence." },
  ];
}

const cases = [
  ["gemini", "models/gemini-3.5-flash-lite", "tool call with no signature", {}],
  ["gemini", "models/gemini-3.5-flash-lite", "with skip signature", { extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } }],
  ["groq", "openai/gpt-oss-120b", "with Gemini's extra_content", { extra_content: { google: { thought_signature: "abc" } } }],
  ["groq", "openai/gpt-oss-120b", "plain", {}],
];
for (const [id, model, label, extra] of cases) {
  const p = PROVIDERS[id];
  const key = process.env[p.keyVar]?.trim();
  if (!key) continue;
  const r = await fetch(`${p.url}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, tools, max_tokens: 200, messages: history(extra) }),
    signal: AbortSignal.timeout(45_000),
  }).catch((e) => ({ status: "ERR", text: async () => e.message }));
  console.log(`${id.padEnd(6)} ${label.padEnd(32)} ${r.status} ${hide(await r.text()).replace(/\s+/g, " ").slice(0, 200)}`);
}
