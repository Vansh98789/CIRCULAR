# Onboard shops with a coding agent

The Join CIRCULAR kit is for shop owners on a phone. This page is for a developer, or a
coding agent, onboarding many shops at once. Give the agent this file and the shops'
details (from a form, a spreadsheet or a WhatsApp chat).

## Instructions for the agent

1. For each shop, write `data/shops/<slug>.json`. Copy the shape of
   `data/shops/fixpoint_koramangala.json`. The rules are in `validateShop` in
   `packages/core/shop-schema.js`:
   - `role` is `repair`, `parts` or `recycler`.
   - `dataStatus` is `real` only if the owner agreed, in writing, to publish their details
     and WhatsApp number. Otherwise `demo`, with `whatsapp: null`.
   - Each offer has an `issue` from `ISSUES`, a `kind` from `OFFER_KINDS`, and whole-rupee
     `priceMin` ≤ `priceMax` and whole-day `daysMin` ≤ `daysMax`.
   - A real recycler needs its CPCB registration in `certification`.
   - Never invent prices, hours or numbers. Leave out what the owner didn't give.
2. Add the shop's production origin to `config/sites.json` under `envs.prod`, and a free
   local origin under `envs.local`.
3. The front site asks at most 4 sites per visitor message (the runtime's limit), so its
   directory can list at most 4. For more shops, run a CIRCULAR front site per area.
4. Run `npm run verify`. Fix every `ERROR` it prints and don't edit generated files.
5. Deploy as in [DEPLOY.md](DEPLOY.md), then run `conformance/check_site.mjs` on the
   shop's live address.

## What the agent must not do

- Edit `vendor/runtime/` or any generated file in `dist/`.
- Put an API key, a customer's details or private notes in a shop file: every file is public.
- Mark a shop `real` without the owner's agreement.
