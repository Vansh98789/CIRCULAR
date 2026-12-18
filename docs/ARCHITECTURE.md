# Architecture

## Goal

Pass Stage 1 (every site is a conforming open agentic website), then score on design,
technical use of the spec, impact and idea quality.

## Sites

| Site | Source | Role |
| --- | --- | --- |
| Front | `sites/front/` | Orchestration, decision logic, WhatsApp booking |
| Shop sites | `data/shops/*.json` + `templates/shop/` | Repair shops, parts seller, recycler. One template, different data |
| Join kit | `sites/front/join/` | Mobile form that generates a shop site (zip), served by the front site |

Each site is built into its own folder under `dist/<slug>/` and deployed to its own
origin. Independent origins are what make "sites that never agreed to work together"
true, so shops are never hosted under one domain.

## Why one shop template

Repair shops, parts sellers and recyclers all publish the same shape of data: a list of
offers with a price range, turnaround and the issues they cover. One template means fewer
conformance failures and the starter kit exercises the same code the demo uses.

## Decision logic (front site)

Plain, tested code in `packages/core/decision.js`. The LLM extracts facts and explains the
result. It does not compute it.

- Cost per year of use: a repair buys the years the laptop has left (6-year life assumed),
  and a new laptop buys a full life. This stops an expensive repair on an old laptop from
  looking cheap.
- Repair cost range versus replacement value of the device.
- Warranty guidance, with a link to the brand's official warranty check.
- Turnaround time from the shop replies.
- Estimated carbon and e-waste saving per option, with the source of each figure.
- Honest uncertainty: prices are ranges, and the last step is confirming on WhatsApp.

## Request flow

1. Visitor describes the problem (optionally a photo, described by their own vision model).
2. Front agent asks for age, model and warranty.
3. Consent card per shop site. Nothing is sent before the visitor agrees.
4. Each shop network runs in the visitor's browser on the visitor's key, and reads its
   own data through the shop's action bridge.
5. Front agent passes the replies to the `rank_options` action, which computes the ranking.
6. Booking is an `irreversible` action. After confirmation a pre-filled WhatsApp link opens.

## Limits that shape the design

- The runtime allows 4 partner calls per visitor message and 1 per partner network, so the
  front calls at most 4 sites per message (two repair shops, a parts seller, a recycler).
- Free model tiers have rate limits, so prompts are kept short and shop agents do one tool
  call each.
