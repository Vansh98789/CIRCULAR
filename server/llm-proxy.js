// CIRCULAR's model proxy: the site pays for visitors' model calls, so nobody needs a key.
//
// The browser runtime calls POST <base_url>/chat/completions with no Authorization header
// (llm_router.publisher_funded in agent-manifest.json, spec section 4). This proxy adds
// CIRCULAR's own provider key from a server secret and streams the provider's reply back
// unchanged. It runs as a Cloudflare Worker (server/worker.js) and as a local Node server
// (tools/proxy.mjs). Both use only fetch, Request and Response.
//
// Because the proxy's URL is public, it enforces its own limits: allowed origins only,
// allowed models only, a per-visitor hourly limit, a daily total, a request size limit and
// a max_tokens cap. A browser's Authorization header is never forwarded.

export const PROVIDERS = {
  gemini: {
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyVar: "GEMINI_API_KEY",
    chatVar: "GEMINI_MODEL",
    visionVar: "GEMINI_VISION_MODEL",
    chat: "models/gemini-3.8-flash",
    vision: "models/gemini-3.8-flash",
  },
  groq: {
    name: "Groq",
    url: "https://api.groq.com/openai/v1",
    keyVar: "GROQ_API_KEY",
    chatVar: "GROQ_MODEL",
    visionVar: "GROQ_VISION_MODEL",
    chat: "openai/gpt-oss-120b",
    // Groq retired Llama 4 Scout on some accounts; Qwen 3.8 27B reads images.
    vision: "qwen/qwen3.8-27b",
  },
};

// The model the CIRCULAR networks name (llm_config.model_name). Requests for any other
// model are refused, so the proxy can't be used as a general free model gateway.
export const NETWORK_MODELS = ["models/gemini-3.8-flash"];

const BUSY = "CIRCULAR's assistant is busy right now. Please try again in a minute.";
const DAILY_USED = "Today's free assistant allowance is used up. Please come back tomorrow, or add your own AI key under \"Use your own AI key\" at the bottom of the page.";
const VISITOR_LIMIT = "You've reached this hour's limit for the free assistant. Please try again later, or add your own AI key under \"Use your own AI key\" at the bottom of the page.";

function int(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function list(value) {
  return String(value || "").split(",").map((s) => s.trim()).filter(Boolean);
}

/**
 * Read the proxy's settings from environment variables or Worker bindings.
 *
 * :param env: An object of string settings, such as process.env or a Worker's env.
 * :return: The settings, with the providers that have a key, primary first.
 */
export function readConfig(env) {
  const available = Object.entries(PROVIDERS)
    .filter(([, p]) => String(env[p.keyVar] || "").trim())
    .map(([id, p]) => ({
      id,
      name: p.name,
      url: p.url,
      key: String(env[p.keyVar]).trim(),
      chat: String(env[p.chatVar] || "").trim() || p.chat,
      vision: String(env[p.visionVar] || "").trim() || p.vision,
    }));
  const wanted = String(env.LLM_PROVIDER || "").trim().toLowerCase();
  available.sort((a, b) => Number(b.id === wanted) - Number(a.id === wanted));
  return {
    providers: available,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    allowedModels: list(env.ALLOWED_MODELS).length ? list(env.ALLOWED_MODELS) : NETWORK_MODELS,
    dailyLimit: int(env.DAILY_LIMIT, 500),
    perVisitorHourly: int(env.PER_VISITOR_HOURLY, 40),
    maxTokens: int(env.MAX_TOKENS, 4096),
    maxBodyBytes: int(env.MAX_BODY_BYTES, 2_000_000),
  };
}

/**
 * Count requests per visitor per hour, and in total per UTC day.
 *
 * Kept in memory: a Worker has one copy per isolate, so the limits are per instance, and
 * the provider key's own spending limit is the hard stop.
 */
export class Limits {
  constructor(dailyLimit, perVisitorHourly, now = () => Date.now()) {
    this.dailyLimit = dailyLimit;
    this.perVisitorHourly = perVisitorHourly;
    this.now = now;
    this.day = "";
    this.dayCount = 0;
    this.visitors = new Map();
  }

  /**
   * Take one request from the allowance.
   *
   * :param visitor: The visitor's IP address.
   * :return: null when allowed, else the message for the visitor.
   */
  take(visitor) {
    const now = this.now();
    const day = new Date(now).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.dayCount = 0;
      this.visitors.clear();
    }
    if (this.dayCount >= this.dailyLimit) return DAILY_USED;
    const slot = this.visitors.get(visitor);
    if (!slot || now >= slot.resetAt) {
      this.visitors.set(visitor, { count: 1, resetAt: now + 3_600_000 });
    } else if (slot.count >= this.perVisitorHourly) {
      return VISITOR_LIMIT;
    } else {
      slot.count += 1;
    }
    this.dayCount += 1;
    return null;
  }
}

function hasImage(messages) {
  return messages.some((m) => Array.isArray(m?.content) && m.content.some((part) => part?.type === "image_url"));
}

/**
 * Make the proxy.
 *
 * :param env: The settings (see readConfig).
 * :param options: {fetch, log, now}, for tests.
 * :return: {config, handle(request, visitor)}.
 */
export function createProxy(env, options = {}) {
  const config = readConfig(env);
  const doFetch = options.fetch || ((...args) => fetch(...args));
  const log = options.log || ((...args) => console.error(...args));
  const limits = new Limits(config.dailyLimit, config.perVisitorHourly, options.now);

  function cors(origin) {
    const headers = new Headers({ Vary: "Origin" });
    if (origin && config.allowedOrigins.includes(origin)) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "Content-Type");
      headers.set("Access-Control-Max-Age", "86400");
    }
    return headers;
  }

  function text(status, message, origin) {
    const headers = cors(origin);
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Cache-Control", "no-store");
    return new Response(message, { status, headers });
  }

  async function forward(provider, body) {
    return doFetch(`${provider.url}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify(body),
    });
  }

  async function handle(request, visitor = "unknown") {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const path = url.pathname.replace(/\/+$/, "");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: origin && config.allowedOrigins.includes(origin) ? 204 : 403, headers: cors(origin) });
    }
    if (request.method === "GET" && path.endsWith("/models")) {
      const headers = cors(origin);
      headers.set("Content-Type", "application/json");
      return new Response(JSON.stringify({ object: "list", data: config.allowedModels.map((id) => ({ id, object: "model", owned_by: "circular" })) }), { headers });
    }
    if (request.method !== "POST" || !path.endsWith("/chat/completions")) {
      return text(404, "Not found.", origin);
    }
    if (!origin || !config.allowedOrigins.includes(origin)) {
      return text(403, "This assistant only works on CIRCULAR's own sites.", origin);
    }
    if (!config.providers.length) {
      log("circular-proxy: no provider key is set (GEMINI_API_KEY or GROQ_API_KEY).");
      return text(503, BUSY, origin);
    }
    const declared = Number(request.headers.get("Content-Length") || 0);
    if (declared > config.maxBodyBytes) {
      return text(413, "That message is too large. Try a smaller photo.", origin);
    }
    const raw = await request.text();
    if (raw.length > config.maxBodyBytes) {
      return text(413, "That message is too large. Try a smaller photo.", origin);
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return text(400, "The request was not valid JSON.", origin);
    }
    if (!body || typeof body !== "object" || !Array.isArray(body.messages) || !body.messages.length) {
      return text(400, "The request needs messages.", origin);
    }
    if (!config.allowedModels.includes(body.model)) {
      return text(400, `This assistant only runs CIRCULAR's model (${config.allowedModels.join(", ")}).`, origin);
    }
    const refusal = limits.take(visitor);
    if (refusal) {
      return text(429, refusal, origin);
    }

    const vision = hasImage(body.messages);
    const maxTokens = Math.min(int(body.max_tokens, config.maxTokens), config.maxTokens);
    let last = null;
    for (const provider of config.providers) {
      const upstreamBody = { ...body, model: vision ? provider.vision : provider.chat, max_tokens: maxTokens };
      delete upstreamBody.max_completion_tokens;
      let response;
      try {
        response = await forward(provider, upstreamBody);
      } catch (error) {
        log(`circular-proxy: ${provider.id} unreachable: ${error.message}`);
        last = { status: 502 };
        continue;
      }
      if (response.ok) {
        const headers = cors(origin);
        headers.set("Content-Type", response.headers.get("Content-Type") || "text/event-stream");
        headers.set("Cache-Control", "no-store");
        headers.set("X-Circular-Provider", provider.id);
        return new Response(response.body, { status: response.status, headers });
      }
      const detail = (await response.text().catch(() => "")).slice(0, 500);
      log(`circular-proxy: ${provider.id} answered ${response.status}: ${detail}`);
      last = { status: response.status };
      // Busy, down, or this provider refused our key (401/403): try the next provider.
      // Anything else is about the request itself, and another provider would refuse it too.
      if (![401, 402, 403, 429].includes(response.status) && response.status < 500) break;
    }
    const status = last && last.status >= 400 && last.status < 500 && last.status !== 429 ? 400 : 503;
    return text(status, status === 400 ? "The assistant couldn't handle that request. Please rephrase it or start a new chat." : BUSY, origin);
  }

  return { config, handle };
}
