// Show the free-tier limits Groq reports for each model, from one tiny request per model.
// Gemini does not report its limits in responses; see AI Studio's rate-limit page.
//
//   node tools/quota.mjs
import { loadEnv } from "./env.mjs";

loadEnv();
const key = process.env.GROQ_API_KEY?.trim();
if (!key) {
  console.error("GROQ_API_KEY is not set in .env.");
  process.exit(1);
}
for (const model of ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]) {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: "user", content: "hi" }] }),
  });
  const h = (name) => r.headers.get(name) ?? "?";
  console.log(`${model.padEnd(22)} status=${r.status}  requests/day ${h("x-ratelimit-remaining-requests")} left of ${h("x-ratelimit-limit-requests")}  tokens/min ${h("x-ratelimit-limit-tokens")}`);
}
