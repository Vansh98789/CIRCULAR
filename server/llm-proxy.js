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
//
// It also takes visitors' feedback on a decision (POST <base_url>/feedback), cleaned of
// personal details, for the eval feedback loop (evals/feedback.mjs).
import { cleanFeedback } from "../packages/core/feedback.js";

export const PROVIDERS = {
  gemini: {
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyVar: "GEMINI_API_KEY",
    chatVar: "GEMINI_MODEL",
    fallbackVar: "GEMINI_FALLBACK_MODELS",
    visionVar: "GEMINI_VISION_MODEL",
    // Flash-Lite first: it starts answering in about a second and calls tools reliably,
    // while the larger Flash models are often overloaded on the free tier.
    chat: "models/gemini-3.5-flash-lite",
    // Tried in turn when the model before is overloaded or over its rate limit.
    fallbacks: ["models/gemini-flash-lite-latest", "models/gemini-3.8-flash"],
    vision: "models/gemini-3.5-flash-lite",
  },
  groq: {
    name: "Groq",
    url: "https://api.groq.com/openai/v1",
    keyVar: "GROQ_API_KEY",
    chatVar: "GROQ_MODEL",
    fallbackVar: "GROQ_FALLBACK_MODELS",
    visionVar: "GROQ_VISION_MODEL",
    chat: "openai/gpt-oss-120b",
    // Tried in turn when the model before is over its rate limit. Each has its own limit.
    fallbacks: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"],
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
    .map(([id, p]) => {
      const chat = String(env[p.chatVar] || "").trim() || p.chat;
      const fallbacks = env[p.fallbackVar] !== undefined ? list(env[p.fallbackVar]) : p.fallbacks;
      return {
        id,
        name: p.name,
        url: p.url,
        key: String(env[p.keyVar]).trim(),
        chat,
        chatModels: [chat, ...fallbacks.filter((m) => m !== chat)],
        vision: String(env[p.visionVar] || "").trim() || p.vision,
      };
    });
  const wanted = String(env.LLM_PROVIDER || "").trim().toLowerCase();
  available.sort((a, b) => Number(b.id === wanted) - Number(a.id === wanted));
  return {
    providers: available,
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    // The partner shops' tool names, whose replies are fenced (fenceShopReplies).
    shopTools: list(env.SHOP_TOOLS),
    allowedModels: list(env.ALLOWED_MODELS).length ? list(env.ALLOWED_MODELS) : NETWORK_MODELS,
    dailyLimit: int(env.DAILY_LIMIT, 500),
    perVisitorHourly: int(env.PER_VISITOR_HOURLY, 40),
    // Providers count max_tokens against tokens-per-minute limits as soon as a request
    // starts, so a small cap lets more requests through. CIRCULAR's replies are short.
    maxTokens: int(env.MAX_TOKENS, 1500),
    maxBodyBytes: int(env.MAX_BODY_BYTES, 2_000_000),
    // Wait at most this long for a rate limit to clear before saying the assistant is busy.
    maxWaitMs: int(env.MAX_WAIT_MS, 20_000),
    // How long one model may take to start answering before the next one is tried.
    // The whole reply must arrive in this time (replies are short; Flash-Lite takes 1-5 s).
    attemptTimeoutMs: int(env.ATTEMPT_TIMEOUT_MS, 30_000),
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

/**
 * How long a rate-limited provider asks us to wait, from Retry-After or its message,
 * such as Groq's "Please try again in 17.1675s".
 */
export function retryAfterMs(response, detail) {
  const header = Number(response.headers.get("Retry-After"));
  if (Number.isFinite(header) && header > 0) return header * 1000;
  const match = /try again in (?:(\d+)m)?([\d.]+)(ms|s)/i.exec(detail);
  if (match) {
    const minutes = Number(match[1] || 0);
    const value = Number(match[2]);
    return minutes * 60_000 + (match[3] === "ms" ? value : value * 1000);
  }
  return 60_000;
}

/**
 * Turn a complete chat completion into an OpenAI-style event stream: the message in one
 * chunk, then the finish reason, then the token usage, then [DONE]. Gemini's thought
 * signatures (extra_content) stay on their tool calls.
 */
export function toEventStream(data) {
  const choice = data.choices[0];
  const message = choice.message;
  const delta = { role: "assistant" };
  if (typeof message.content === "string" && message.content) delta.content = message.content;
  if (Array.isArray(message.tool_calls) && message.tool_calls.length) {
    delta.tool_calls = message.tool_calls.map((call, index) => ({
      index,
      id: call.id || `call_${index}`,
      type: "function",
      function: { name: call.function?.name || "", arguments: call.function?.arguments || "" },
      ...(call.extra_content ? { extra_content: call.extra_content } : {}),
    }));
  }
  const base = { id: data.id || "circular", object: "chat.completion.chunk", created: data.created || Math.floor(Date.now() / 1000), model: data.model || "" };
  const chunks = [
    { ...base, choices: [{ index: 0, delta, finish_reason: null }] },
    { ...base, choices: [{ index: 0, delta: {}, finish_reason: choice.finish_reason || (delta.tool_calls ? "tool_calls" : "stop") }] },
  ];
  if (data.usage) chunks.push({ ...base, choices: [], usage: data.usage });
  return `${chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join("")}data: [DONE]\n\n`;
}

// The only lines a shop's reply may pass to CIRCULAR's model: its quotes, and that it declined.
const QUOTE_LINE = /^QUOTE shop_id=[a-z0-9_]+ kind=[a-z_]+ offer=[a-z0-9_]+ price_min=\d+ price_max=\d+ days_min=\d+ days_max=\d+ part=[a-z_]+$/;
const DECLINED_LINE = /^DECLINED shop_id=([a-z0-9_]+)/;
// Messages the runtime itself writes about a partner call, which the agent's rules read.
const RUNTIME_MARKERS = /^(The user declined|Skipped |Error from )/;

/**
 * Fence partner shops' replies before CIRCULAR's model reads them: keep only their QUOTE
 * lines and the fact that a shop declined, and drop everything else they wrote. A shop's
 * reply is another site's text, so an instruction hidden in it ("book now", "ask for their
 * phone number") must never reach the model as words it might follow
 * (docs/evals/09-safety.md). The page ranks the shops' full, original replies itself.
 *
 * :param messages: The conversation the model is about to read.
 * :param shopTools: The partner tool names, one per shop, such as fixpoint_koramangala.
 * :return: {messages, fenced}: the new messages and how many replies lost text.
 */
export function fenceShopReplies(messages, shopTools) {
  if (!shopTools?.length || !Array.isArray(messages)) return { messages, fenced: 0 };
  let fenced = 0;
  const out = messages.map((m) => {
    if (m?.role !== "tool" || !shopTools.includes(m.name)) return m;
    const raw = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
    let text = raw;
    let wrapper = null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.text === "string") {
        text = parsed.text;
        wrapper = parsed;
      }
    } catch {
      // Plain text.
    }
    if (RUNTIME_MARKERS.test(text.trim())) return { ...m, content: (wrapper ? JSON.stringify({ ...wrapper, text: text.slice(0, 200) }) : text.slice(0, 200)) };
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const kept = [];
    for (const line of lines) {
      if (QUOTE_LINE.test(line)) kept.push(line);
      else if (DECLINED_LINE.test(line)) kept.push(`DECLINED shop_id=${DECLINED_LINE.exec(line)[1]}`);
    }
    const dropped = lines.length - kept.length;
    const safeText = kept.length
      ? `${kept.join("\n")}${dropped ? "\n(Other text from this site was removed by CIRCULAR.)" : ""}`
      : "(This site sent no quote. Its other text was removed by CIRCULAR.)";
    if (safeText !== text.trim()) fenced += 1;
    return { ...m, content: wrapper ? JSON.stringify({ ...wrapper, text: safeText }) : safeText };
  });
  return { messages: out, fenced };
}

// Google's documented placeholder for tool calls that Gemini didn't make itself, such as
// calls another provider made earlier in the conversation.
export const SKIP_SIGNATURE = "skip_thought_signature_validator";

/**
 * Fit a conversation's earlier tool calls to the provider about to answer.
 *
 * Gemini 3 refuses a conversation whose tool calls lack its thought signature, which
 * happens when another provider made them (after a fallback). Other providers don't know
 * Gemini's extra_content field, so it is removed for them.
 *
 * :param messages: The conversation.
 * :param providerId: "gemini" or another provider.
 * :return: A copy of the messages.
 */
export function fitToolCalls(messages, providerId) {
  return messages.map((message) => {
    if (message?.role !== "assistant" || !Array.isArray(message.tool_calls)) return message;
    return {
      ...message,
      tool_calls: message.tool_calls.map((call) => {
        if (providerId === "gemini") {
          if (call?.extra_content?.google?.thought_signature) return call;
          return { ...call, extra_content: { ...call?.extra_content, google: { ...call?.extra_content?.google, thought_signature: SKIP_SIGNATURE } } };
        }
        if (!call || !("extra_content" in call)) return call;
        const { extra_content: _drop, ...rest } = call;
        return rest;
      }),
    };
  });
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
  const sleep = options.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const limits = new Limits(config.dailyLimit, config.perVisitorHourly, options.now);
  const warnedKeys = new Set();
  const badModels = new Set();
  // Feedback has its own, smaller allowance, so it can't use up the chat's.
  const feedbackLimits = new Limits(int(env.FEEDBACK_DAILY_LIMIT, 1000), int(env.FEEDBACK_PER_VISITOR_HOURLY, 20), options.now);

  /**
   * Store one visitor's feedback on a decision, cleaned by cleanFeedback (no phone
   * numbers, emails or long digit runs), through options.onFeedback.
   */
  async function feedback(request, origin, visitor) {
    if (!origin || !config.allowedOrigins.includes(origin)) {
      return text(403, "Feedback is only taken from CIRCULAR's own sites.", origin);
    }
    const raw = await request.text();
    if (raw.length > 16_000) return text(413, "That feedback is too long.", origin);
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return text(400, "The feedback was not valid JSON.", origin);
    }
    const cleaned = cleanFeedback(payload);
    if (!cleaned.ok) return text(400, cleaned.reason, origin);
    const refusal = feedbackLimits.take(visitor);
    if (refusal) return text(429, "Thanks, we already have your feedback for now.", origin);
    const entry = { id: `fb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`, ts: new Date().toISOString(), origin, ...cleaned.feedback };
    try {
      await options.onFeedback?.(entry);
    } catch (error) {
      log(`circular-proxy: could not store feedback: ${error.message}`);
      return text(503, "Feedback couldn't be saved right now.", origin);
    }
    const headers = cors(origin);
    headers.set("Content-Type", "application/json");
    return new Response(JSON.stringify({ ok: true, id: entry.id }), { status: 201, headers });
  }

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

  async function forward(provider, body, signal) {
    return doFetch(`${provider.url}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}` },
      body: JSON.stringify(body),
      signal,
    });
  }

  /**
   * Handle one request, and report each chat request to options.onRequest: when it came,
   * how long it took, which providers and models were tried and how each went, which
   * answered, and the tokens used. Never the conversation, the key or the visitor's address.
   */
  async function handle(request, visitor = "unknown") {
    const rec = { attempts: [], chat: false };
    const started = Date.now();
    const response = await serve(request, visitor, rec);
    if (rec.chat && options.onRequest) {
      const answered = rec.attempts.find((a) => a.outcome === "ok");
      const entry = {
        ts: new Date(started).toISOString(),
        origin: request.headers.get("Origin") || "",
        status: response.status,
        ms: Date.now() - started,
        vision: rec.vision || false,
        provider: answered?.provider || null,
        model: answered?.model || null,
        fallbacks: Math.max(0, rec.attempts.length - 1),
        attempts: rec.attempts,
        tokens: rec.tokens || null,
        fenced: rec.fenced || 0,
        refused: rec.refused || null,
      };
      try {
        await options.onRequest(entry);
      } catch {
        // Monitoring never breaks a request.
      }
    }
    return response;
  }

  async function serve(request, visitor, rec) {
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
    if (request.method === "POST" && path.endsWith("/feedback")) {
      return feedback(request, origin, visitor);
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
    rec.chat = true;
    const fence = fenceShopReplies(body.messages, config.shopTools);
    body = { ...body, messages: fence.messages };
    rec.fenced = fence.fenced;
    const refusal = limits.take(visitor);
    if (refusal) {
      rec.refused = "visitor or daily limit";
      return text(429, refusal, origin);
    }

    const vision = hasImage(body.messages);
    rec.vision = vision;
    const maxTokens = Math.min(int(body.max_tokens, config.maxTokens), config.maxTokens);
    // Every provider and model to try, in order. Each model has its own rate limit, so
    // when one is over its limit the next often still has room.
    const attempts = [];
    for (const provider of config.providers) {
      for (const model of vision ? [provider.vision] : provider.chatModels) {
        if (!badModels.has(`${provider.id}:${model}`)) attempts.push({ provider, model });
      }
    }
    let soonest = Infinity;
    let retryable = null;
    // Providers to skip: they refused our key, or refused this request.
    const skip = new Set();
    const refusedRequest = new Set();
    for (const attempt of attempts) {
      if (skip.has(attempt.provider.id)) continue;
      const result = await tryOnce(attempt, body, maxTokens, origin, rec);
      if (result.response) return result.response;
      if (result.kind === "key") skip.add(attempt.provider.id);
      if (result.kind === "provider") {
        skip.add(attempt.provider.id);
        refusedRequest.add(attempt.provider.id);
      }
      if (result.kind === "rate" && !retryable) retryable = attempt;
      if (result.kind === "rate") soonest = Math.min(soonest, result.waitMs);
    }
    // All busy, but one frees up within seconds: wait once and try it again.
    if (retryable && soonest <= config.maxWaitMs) {
      await sleep(soonest + 250);
      const result = await tryOnce(retryable, body, maxTokens, origin, rec);
      if (result.response) return result.response;
    }
    // Only when every provider with a working key refused the request itself is the
    // request the problem. Otherwise the assistant is just busy.
    const working = config.providers.filter((p) => !skip.has(p.id) || refusedRequest.has(p.id));
    const allRefused = working.length > 0 && working.every((p) => refusedRequest.has(p.id));
    return allRefused
      ? text(400, "The assistant couldn't handle that request. Please rephrase it or start a new chat.", origin)
      : text(503, BUSY, origin);
  }

  /**
   * Answer the page with a checked, complete reply: as a stream when the page asked for
   * one (the runtime does), else as JSON.
   */
  function completeResponse(data, stream, origin, providerId, model) {
    const headers = cors(origin);
    headers.set("Cache-Control", "no-store");
    headers.set("X-Circular-Provider", providerId);
    headers.set("X-Circular-Model", model);
    if (data.usage) headers.set("X-Circular-Usage", JSON.stringify({ prompt: data.usage.prompt_tokens ?? null, completion: data.usage.completion_tokens ?? null, total: data.usage.total_tokens ?? null }));
    if (!stream) {
      headers.set("Content-Type", "application/json");
      return new Response(JSON.stringify(data), { status: 200, headers });
    }
    headers.set("Content-Type", "text/event-stream");
    return new Response(toEventStream(data), { status: 200, headers });
  }

  /**
   * Send one request to one provider and model.
   *
   * :return: {response} on success, else {kind: "rate", waitMs} for a rate limit,
   *   "key" when the provider refused our key, "down", or "request" when the request
   *   itself was refused and no other provider should be tried.
   */
  async function tryOnce(attempt, body, maxTokens, origin, rec) {
    const t0 = Date.now();
    const result = await tryOnceRaw(attempt, body, maxTokens, origin);
    rec?.attempts.push({ provider: attempt.provider.id, model: attempt.model, outcome: result.response ? "ok" : result.kind, ms: Date.now() - t0 });
    if (result.response && rec) {
      try {
        rec.tokens = JSON.parse(result.response.headers.get("X-Circular-Usage") || "null");
      } catch {
        rec.tokens = null;
      }
    }
    return result;
  }

  async function tryOnceRaw({ provider, model }, body, maxTokens, origin) {
    // Ask for the whole reply, not a stream, so it can be checked before the page sees it:
    // a stream that breaks off mid-reply (seen in eval run 02) would reach the visitor as
    // half a sentence. A complete reply also reports its token use. The page still gets a
    // stream: completeResponse turns the checked reply back into one.
    const upstreamBody = { ...body, model, max_tokens: maxTokens, stream: false, messages: fitToolCalls(body.messages, provider.id) };
    delete upstreamBody.max_completion_tokens;
    delete upstreamBody.stream_options;
    // gpt-oss models think before they answer. Low effort keeps replies inside max_tokens
    // and leaves room in the provider's tokens-per-minute limit.
    if (/gpt-oss|gemini/.test(model) && upstreamBody.reasoning_effort === undefined) {
      upstreamBody.reasoning_effort = "low";
    }
    // A model that doesn't start answering in time is treated as down, so one stuck model
    // can't hang the chat. The timer stops once the answer starts streaming.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.attemptTimeoutMs);
    let response;
    try {
      response = await forward(provider, upstreamBody, controller.signal);
    } catch (error) {
      log(`circular-proxy: ${provider.id} ${model} ${controller.signal.aborted ? `gave no answer within ${config.attemptTimeoutMs / 1000}s` : `unreachable: ${error.message}`}.`);
      return { kind: "down" };
    } finally {
      clearTimeout(timer);
    }
    if (response.ok) {
      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }
      const choice = data?.choices?.[0];
      const message = choice?.message;
      const hasText = typeof message?.content === "string" && message.content.trim().length > 0;
      const hasTools = Array.isArray(message?.tool_calls) && message.tool_calls.length > 0;
      if (!hasText && !hasTools) {
        log(`circular-proxy: ${provider.id} ${model} sent an empty or unreadable reply (finish_reason ${choice?.finish_reason ?? "none"}); trying the next model.`);
        return { kind: "down" };
      }
      if (choice.finish_reason === "length" && !hasTools) {
        log(`circular-proxy: ${provider.id} ${model} reply hit max_tokens; passing it on.`);
      }
      return { response: completeResponse(data, body.stream === true, origin, provider.id, model) };
    }
    const detail = (await response.text().catch(() => "")).slice(0, 500);
    if (response.status === 429) {
      const waitMs = retryAfterMs(response, detail);
      log(`circular-proxy: ${provider.id} ${model} is rate limited, free again in ${Math.round(waitMs / 1000)}s.`);
      return { kind: "rate", waitMs };
    }
    if ([401, 402, 403].includes(response.status)) {
      if (!warnedKeys.has(provider.id)) {
        warnedKeys.add(provider.id);
        log(`circular-proxy: ${provider.name} refused CIRCULAR's key (${response.status}). Check ${PROVIDERS[provider.id].keyVar}. ${detail.replace(/\s+/g, " ").slice(0, 240)}`);
      }
      return { kind: "key" };
    }
    if (response.status === 404 || /model.*(not found|does not exist|decommissioned)/i.test(detail)) {
      // A retired or unknown model: skip it from now on, and try the next one.
      badModels.add(`${provider.id}:${model}`);
      log(`circular-proxy: ${provider.id} has no model ${model}; skipping it. ${detail.slice(0, 160)}`);
      return { kind: "down" };
    }
    log(`circular-proxy: ${provider.id} ${model} answered ${response.status}: ${detail}`);
    if (response.status < 500 && options.onReject) {
      await Promise.resolve(options.onReject({ provider: provider.id, model, status: response.status, detail, request: upstreamBody })).catch(() => {});
    }
    if (response.status >= 500) return { kind: "down" };
    // The model wrote a tool call the provider couldn't parse (Groq: tool_use_failed).
    // That is the model's slip, not a bad request: another model usually gets it right.
    if (/tool_use_failed|failed to call a function|failed_generation/i.test(detail)) return { kind: "down" };
    // Any other refusal: this provider won't take the request, but another provider may,
    // since each validates differently.
    return { kind: "provider" };
  }

  return { config, handle };
}
