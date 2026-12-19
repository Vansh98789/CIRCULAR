# CIRCULAR

**The open repair-and-reuse network for India. Give every broken laptop a second chance.**

A broken laptop goes in, and a ranked, explainable decision comes out: repair, reuse,
resell or recycle. The answer is assembled from independently hosted shop sites that
never agreed to work together. They are connected only through the
[Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) spec. A repair shop
with no website can join from a phone with the **Join CIRCULAR** kit.

Built for the Open Agentic Web Challenge.

## What's in it

| Part | Folder | What it does |
| --- | --- | --- |
| CIRCULAR front site | `sites/front/` | The visitor describes a laptop (optionally a photo). The assistant checks warranty guidance, asks each shop site for a quote after a consent card, ranks the options with plain code and opens a pre-filled WhatsApp booking after a confirmation. |
| Shop site template | `templates/shop/` | One open agentic website per shop: services and price ranges, an estimate form, WhatsApp booking, its own assistant, and an action bridge that shares its quote with other agent sites. |
| Join CIRCULAR kit | `sites/front/join/` | A mobile form that generates a shop's complete site as a zip, in the browser, ready for Netlify, Cloudflare Pages or GitHub Pages. |
| Decision engine | `packages/core/` | Quotes, warranty rules, carbon figures, ranking and WhatsApp links. Plain, tested code. |
| Site generator | `packages/sitegen/` | Writes each site's agent files, byte for byte as the spec repo's `build_network.mjs` would. Runs in Node and in the browser. |
| Seed network | `data/shops/` | Four Bengaluru sites: two repair shops, a parts seller, a recycler. All labelled **demo data**. |

## How a request flows

1. The visitor says, for example, "My 3-year-old HP won't charge."
2. The CIRCULAR agent asks for anything missing (age, damage), and calls `check_warranty`.
3. A consent card appears for each shop site. Nothing is sent until the visitor agrees.
4. Each shop's network runs in the visitor's browser on the visitor's key. It reads its own
   price ranges through its action bridge and replies with `QUOTE` lines. A shop that
   doesn't do the job declines and offers alternatives, such as a refurbished part or buyback.
5. `rank_options` ranks every option by cost per year of use (50%), time (20%) and carbon
   (30%), and marks down repairs that cost more than half a new laptop, more than the
   laptop is worth, or that may void a warranty. The page shows the ranking, its reasons,
   its assumptions and its sources.
6. To book, the visitor confirms a dialog that shows the exact message. WhatsApp opens with
   it, and the visitor sends it themselves.

## How it follows the spec

- Every site publishes `agent-manifest.json`, `<network>.network.json`, `links.json`,
  discovery files and `bridge/`, and runs the reference browser runtime (`vendor/runtime/`,
  copied unchanged).
- The site pays for model calls through its proxy (`publisher_funded`). The optional
  "Use your own AI key" panel lets a visitor pick another provider and key instead.
- The front site lists each shop's network URL in its agent's `tools` and each origin in
  `allowed_peers`. Partners see only the request text, never the chat or the key.
- Bookings are `irreversible` actions with a browser confirmation.
- CIRCULAR's own network is callable: its bridge shares `get_case`, `check_warranty` and
  `rank_options` with any site.

Checked results (local, no real model key): all five sites **PASS** the Stage 1
conformance check (`conformance/check_site.mjs`), with only the expected `S2 site.https`
warning for local http. All pass `build_network.mjs --check` and `check_partner.mjs`.

## Who pays for the AI

CIRCULAR does, so customers never need a key. The sites' manifests set
`llm_router.publisher_funded`, and the runtime sends model calls to CIRCULAR's own proxy
(`server/llm-proxy.js`). The proxy adds the site's Gemini or Groq key from a server
secret, falls back to the other provider when one is busy, and enforces allowed origins,
the network's model only, a per-visitor hourly limit, a daily total and a `max_tokens`
cap. Anyone who prefers can still use their own key under "Use your own AI key"; it goes
straight to their provider and never touches the proxy.

## Run it locally

Needs Node.js 22+ and a clone of
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) next to
this repo (or set `AGENTIC_WEB_DIR`). It provides the build, partner and conformance checks.

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` (and optionally `GROQ_API_KEY`).
2. Build and serve:

   ```shell
   npm run build          # build every site into dist/local/
   npm run serve          # every site on its own origin, plus the model proxy on :8787
   ```

3. Open http://127.0.0.1:8090/ (CIRCULAR) and http://127.0.0.1:8090/join/ (list a shop).
   Shops run on `localhost:8081`–`8083` and `[::1]:8084`.

Checks:

```shell
npm test               # unit tests
npm run check          # build_network.mjs --check on every site
npm run check:partners # check_partner.mjs on every site (servers running)
npm run check:kit      # a kit-made zip passes build_network.mjs --check (servers running)
npm run shots          # desktop and phone screenshots into dist/shots/
```

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md). Each site gets its own Cloudflare Pages project and
origin.

## What is real and what is simulated

- Every site is a real, separately served open agentic website.
- The four seed shops are **demo data**: illustrative names, prices and hours, no real
  WhatsApp number. Their pages and every answer say so. A booking with a demo shop opens
  WhatsApp with no recipient.
- Prices are always ranges, and the final step is always confirming with the shop.
- Warranty answers are rules-based guidance with a link to the brand's own warranty page.
- Carbon figures are estimates with sources (Dell product carbon footprint reports) and
  stated assumptions. They are shown with every decision.

## Evaluation

CIRCULAR is evaluated on real conversations, in a real browser, on real models, and graded
by code against the shops' own data: [evals/README.md](evals/README.md).

| | |
| --- | --- |
| Dev pass rate | 40% baseline to 88% after tuning ([runs](docs/evals/05-run-and-tune.md)) |
| Biggest finding | A bug in our own quote code behind 10 of 15 baseline failures ([analysis](docs/evals/01-failure-analysis.md)) |
| Grading | 13 rule-based graders, no LLM judge, each tested against its own mistake |
| Guard | CI gate at 85% on a SHA-256-frozen test set |
| Monitoring | p50 1.7 s / p95 6.5 s per model call, every attempt logged without content |
| Safety | 8 attacks from hostile shops and visitors; 3 holes found and closed in code, including a proxy fence that keeps shop text from reaching the model |
| Feedback | 👍/👎 on every decision; a 👎 becomes a reviewed dev case, with phone numbers and emails removed |

## Docs

- [Evaluation](evals/README.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deploy](docs/DEPLOY.md)
- [Onboard shops with a coding agent](docs/ONBOARD_WITH_A_CODING_AGENT.md)
- [Submission draft and demo script](docs/SUBMISSION.md)

## License

The browser runtime in `vendor/runtime/` is copied unchanged from the agentic-web repo
(Apache 2.0, see `vendor/runtime/LICENSE.txt`). The rest of the project's license is
the author's choice and is not set yet.
