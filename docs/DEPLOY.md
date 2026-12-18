# Deploy

Each site gets its own origin, so CIRCULAR's partners stay independent: one Cloudflare
Pages project per site, plus one Cloudflare Worker for the model proxy. Run
`npx wrangler login` once first.

## 1. The model proxy

Put your keys in `.env` (see `.env.example`), then:

```shell
npm run deploy:proxy
```

This stores `GEMINI_API_KEY` (and `GROQ_API_KEY`, if set) as Worker secrets, never in
any file, and deploys `server/worker.js` with `ALLOWED_ORIGINS` set to the production
sites in `config/sites.json`. Wrangler prints the Worker's address, such as
`https://circular-llm.<your-subdomain>.workers.dev`.

Put that address plus `/v1` in `config/sites.json` → `envs.prod.proxy`.

Set a spending limit on the key in the provider's console too. The proxy's own limits
(`DAILY_LIMIT`, `PER_VISITOR_HOURLY`, `MAX_TOKENS` in `server/wrangler.toml`) count per
Worker instance, so the provider's limit is the hard stop.

## 2. The sites

```shell
npm run build:prod
npm run check:prod
node tools/deploy.mjs --yes
```

Every built folder has a `_headers` file (CORS on the public agent files, the sandbox
worker's CSP) that Cloudflare Pages and Netlify read.

If Cloudflare gives any project another address (the name was taken), put the real
address in `config/sites.json`, then run `npm run deploy:proxy` again (its allowed origins
change) and build, check and deploy the sites again.

## 3. Check the live sites

From the agentic-web repo, the same check judges run:

```powershell
$env:CONFORMANCE_GEMINI_API_KEY = "<a test key with a low limit>"
node conformance/check_site.mjs https://circular-india.pages.dev/
```

Repeat for each shop. Then open the live site and run through the demo script in
[SUBMISSION.md](SUBMISSION.md).

## Getting listed

Once live, open a pull request on the agentic-web repo that adds rows to
`docs/agentic_websites.md` for the front site and each shop, and consider registering in
the NANDA Index.
