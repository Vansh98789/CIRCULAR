// Cloudflare Worker entry for CIRCULAR's model proxy. Deploy with:
//   npx wrangler secret put GEMINI_API_KEY --config server/wrangler.toml
//   npx wrangler deploy --config server/wrangler.toml
// Watch live requests (one JSON line each, no conversation or key):
//   npx wrangler tail --config server/wrangler.toml --format json
import { createProxy } from "./llm-proxy.js";

let proxy = null;

export default {
  async fetch(request, env) {
    proxy ??= createProxy(env, {
      onRequest: (entry) => console.log(JSON.stringify({ type: "circular_request", ...entry })),
    });
    return proxy.handle(request, request.headers.get("CF-Connecting-IP") || "unknown");
  },
};
