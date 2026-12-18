# CIRCULAR

**The open repair-and-reuse network for India. Give every broken product a second chance.**

A broken laptop goes in, and a ranked, explainable decision comes out: repair, reuse,
resell or recycle. The answer is assembled from independently hosted shop sites that
never agreed to work together. They are connected only through the
[Open Agentic Web](https://github.com/cognizant-ai-labs/agentic-web) spec.

A one-person repair shop with no website can join from a phone using the
**Join CIRCULAR** starter kit.

Built for the Open Agentic Web Challenge (Devpost).

> Status: work in progress. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the plan
> and [docs/STATUS.md](docs/STATUS.md) for what is done.

## Two parts

1. **CIRCULAR front site.** The visitor describes a broken laptop. The front agent asks a
   couple of questions, shows a consent card for each shop site it will contact, and
   returns a ranked decision with its reasoning. Booking opens a pre-filled WhatsApp
   message after an explicit confirmation.
2. **Join CIRCULAR starter kit.** A mobile-first form where a shop owner enters shop
   name, area, services, price ranges, hours and WhatsApp number. It generates a small
   static open agentic website that can be hosted free on GitHub Pages, Netlify or
   Cloudflare Pages.

## How it follows the spec

- Every participant is an open agentic website: a public `agent-manifest.json`, a
  `<network>.network.json`, the browser runtime, a chat UI and a model/key settings panel.
- Cross-site calls use `tools` and `allowed_peers`, with a consent card before anything
  is sent. Partners see only the request text.
- No server. The visitor's own LLM key pays for model calls.
- The booking write is marked `irreversible` and needs a browser confirmation.

## Requirements

- Node.js 22 or newer
- A clone of [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web)
  next to this repo (used for `build_network.mjs`, `check_partner.mjs` and
  `conformance/check_site.mjs`). Point `AGENTIC_WEB_DIR` at it if it lives elsewhere.

## What is real and what is simulated

This project labels its data. Shop sites carry a `dataStatus` of `real` (the owner
supplied and approved the data) or `demo` (illustrative data, shown with a visible
"Demo data" label). Prices are always ranges and the final step is always confirmed with
the shop on WhatsApp.

## License

The browser runtime in `vendor/runtime/` is copied unchanged from the agentic-web repo
(Apache 2.0, see `vendor/runtime/LICENSE.txt`).
