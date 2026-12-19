// Cloudflare Worker entry for CIRCULAR's model proxy. Deploy with:
//   npx wrangler secret put GEMINI_API_KEY --config server/wrangler.toml
//   npx wrangler deploy --config server/wrangler.toml
// Watch live requests and feedback (JSON lines, no conversation content or key):
//   npx wrangler tail --config server/wrangler.toml --format json
// Feedback is also kept in Workers KV when a FEEDBACK namespace is bound (see wrangler.toml).
import { createProxy } from "./llm-proxy.js";

let proxy = null;

export default {
  async fetch(request, env) {
    proxy ??= createProxy(env, {
      onRequest: (entry) => console.log(JSON.stringify({ type: "circular_request", ...entry })),
      onFeedback: async (entry) => {
        console.log(JSON.stringify({ type: "circular_feedback", ...entry }));
        // Kept for a year, then deleted.
        if (env.FEEDBACK) await env.FEEDBACK.put(entry.id, JSON.stringify(entry), { expirationTtl: 365 * 24 * 3600 });
      },
    });
    return proxy.handle(request, request.headers.get("CF-Connecting-IP") || "unknown");
  },
};
