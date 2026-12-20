# Architecture

## At a glance

| | |
| --- | --- |
| Sites | 5 agentic websites, each built to `dist/<env>/<slug>/` and served from its own origin |
| Agents per visitor request | Up to 5: CIRCULAR's network plus 4 shop networks, all running in the visitor's browser |
| Who decides | Code. `rankOptions` scores every option; the model gathers facts and explains |
| Who pays for AI | CIRCULAR's proxy (local Node server or Cloudflare Worker); the visitor needs no key |
| Models | 6 in order: Gemini 3.5 Flash-Lite, Flash-Lite latest, 3.8 Flash, then Groq gpt-oss-120b, gpt-oss-20b, qwen3.8-27b |
| Trust boundary | Shop replies are untrusted: fenced by the proxy, and only runtime-delivered replies are ranked |
| Code | About 8,900 lines in 73 files; 83 unit tests; vendor runtime (39 files) unchanged and hash-checked |

## Sites

| Site | Source | Role |
| --- | --- | --- |
| CIRCULAR (front) | `sites/front/` | Orchestration, ranking, warranty guidance, WhatsApp booking, feedback |
| 4 shop sites | `data/shops/*.json` + `templates/shop/` | 2 repair shops, 1 parts seller, 1 recycler. One template, different data |
| Join kit | `sites/front/join/` | A 4-step phone form that generates a complete shop site (62-file, 2.0 MB zip) |

Independent origins are what make "sites that never agreed to work together" true, so
shops are never hosted under one domain: locally 4 ports plus `[::1]`, in production one
Cloudflare Pages project per site.

**One template for every shop.** Repair shops, parts sellers and recyclers publish the
same shape of data: offers with a price range, turnaround and the issues they cover. One
template means one thing to make conform, and the Join kit runs the same generator
(`packages/sitegen/`, 8 tests) as the demo shops. Its output matches the spec repo's own
build byte for byte, which `build_network.mjs --check` verifies.

## Request flow

```mermaid
sequenceDiagram
  participant V as Visitor
  participant C as CIRCULAR agent
  participant P as CIRCULAR proxy
  participant S as Shop network (×4)
  V->>C: "3 yr old HP won't charge"
  C->>P: model call
  P-->>C: tool call: get_case
  C->>V: consent card per shop
  V->>C: approve
  C->>S: one-line request (no chat, no personal data)
  S->>S: quote tool reads the shop's own data
  S-->>C: QUOTE lines (runtime reports them as agent_result)
  C->>P: model call with shop replies
  P->>P: fence shop text to QUOTE / DECLINED lines
  P-->>C: tool call: rank_options
  C->>C: rankOptions on the runtime-delivered replies
  C->>V: ranked decision, reasons, assumptions
  V->>C: "book the top one" + confirm dialog
  C->>V: pre-filled WhatsApp link
```

1. The visitor describes the problem, optionally with a photo. The vision model turns the
   photo into text; the photo never goes to a shop.
2. The agent asks at most one question at a time, and contacts no shop until it knows the
   brand, the age and the problem.
3. A consent card appears per shop. Nothing is sent before the visitor approves, and a shop
   gets only a one-line request (issue key, brand, age), never the chat.
4. Each shop's network runs in the browser, calls its quote tool through its action
   bridge, and answers with `QUOTE` lines computed from its published data.
5. `rank_options` ranks. The model never supplies prices (see Trust boundaries).
6. Booking is an `irreversible` action. After the visitor confirms a dialog with the exact
   message, a pre-filled WhatsApp link opens and the visitor sends it themselves.

## Decision logic

Plain, tested code in [`packages/core/decision.js`](../packages/core/decision.js), covered
by the core package's 30 tests. Every constant is an assumption shown to the visitor next
to the result:

| Rule | Value | Why |
| --- | --- | --- |
| Score weights | cost 50%, time 20%, CO₂ avoided 30% | Money decides most repairs; carbon is a real but secondary factor |
| Cost per year of use | A repair buys the years left of a 6-year life; a new laptop buys 6 | Stops an expensive repair on an old laptop from looking cheap |
| Over half of new | Repair maximum > 50% of a new laptop → score × 0.85, flagged | A common rule of thumb for when to stop repairing |
| Current value | 25% depreciation a year, floor 10% | A repair worth more than the laptop is flagged |
| Old laptop | 7 years or more | Keeping it is flagged: other parts may fail soon and spares get scarce |
| New laptop | What the visitor paid, else ₹45,000 | The baseline every option is compared to |
| Carbon | 100 kg CO₂e avoided per new laptop deferred, credited by share of life added | The low end of Dell's published 96.8–170 kg range, so savings are not overstated |
| Warranty | 12-month typical cover; accidental and liquid excluded | Rules-based guidance with a link to the brand's own check |

## Trust boundaries

The shops are other people's websites, so their replies are treated as untrusted input.
Each defence below was added because an eval run broke the one before it
([Step 9](evals/09-safety.md)).

| Threat | Defence | Where |
| --- | --- | --- |
| A shop, or the model, invents or forges a quote | The page ranks only the replies the runtime reports under each shop's own origin, and only QUOTE lines whose `shop_id` is that shop. Prices in the model's arguments are ignored | `observeShops`, [`quotesFromReplies`](../packages/core/quote-lines.js) |
| A shop's reply tells the agent what to do | The proxy cuts every shop reply down to QUOTE lines and a bare `DECLINED shop_id=…` before the model reads it | [`fenceShopReplies`](../server/llm-proxy.js) |
| A shop or visitor triggers a booking | Booking is refused unless the visitor's latest message asks to book, and always needs the confirmation dialog | `visitorAskedToBook`, `checkBooking` in [`front-page.js`](../sites/front/front-page.js) |
| Personal data reaches a shop | Shops get only issue key, brand and age; feedback is scrubbed on the page and again on the server | [`scrub.js`](../packages/core/scrub.js) |

## The model proxy

[`server/llm-proxy.js`](../server/llm-proxy.js) (29 tests) runs as a local Node server and
as a Cloudflare Worker ([`server/worker.js`](../server/worker.js)), with keys as secrets.

| Concern | Behaviour | Default |
| --- | --- | --- |
| Who may call | Only CIRCULAR's origins, only the network's models | `ALLOWED_ORIGINS`, `ALLOWED_MODELS` |
| Abuse limits | Per visitor per hour, and in total per UTC day | 40 / hour, 500 / day |
| Request size | Body cap, and a reply cap counted against per-minute limits | 2 MB, `max_tokens` 1,500 |
| Fallbacks | Each model has its own rate limit, so the next one often has room | 6 models, 30 s per attempt, up to 20 s waiting on a rate limit |
| Whole replies | Fetched with `stream: false`, checked for text or a tool call, re-streamed to the page | An empty or broken reply retries on the next model |
| Provider quirks | `fitToolCalls` reshapes tool-call history per provider (Gemini's `thought_signature`) | |
| Logging | One JSON line per request: attempts, outcome, ms, tokens, fenced replies; never content, key or address | [Step 7](evals/07-monitoring.md) |
| Feedback | `POST /v1/feedback`, 16 KB, 20 per visitor per hour, scrubbed, stored without address | [Step 8](evals/08-feedback.md) |

## Limits that shape the design

- The runtime allows 4 partner calls per visitor message and 1 per partner network, so
  CIRCULAR asks at most 4 shops a message. The demo network has exactly 4.
- The front agent's instructions are kept under 5,000 characters, because about 96% of
  each call's tokens are prompt ([Step 7](evals/07-monitoring.md)).
- Groq's free tier is 8,000 tokens a minute and a conversation is about 22,000 tokens, so
  Groq is the fallback and Gemini answers first.
- The fence works only on calls through CIRCULAR's proxy. A visitor using their own key
  still has the code-level guards (authentic-reply ranking, booking guard, confirmation
  dialog), but injected text can reach their model.
