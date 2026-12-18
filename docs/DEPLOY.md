# Deploy

Each site must have its own origin, so CIRCULAR's partners stay independent. The default
plan is one Cloudflare Pages project per site. Every built folder has a `_headers` file
that Cloudflare Pages and Netlify read. It sets:

- `Access-Control-Allow-Origin: *` on the public agent files (the manifest, network,
  `links.json`, `agent-mcp.json`, `.well-known/` files, and `shop.json` or
  `network-directory.json`);
- the sandbox worker's Content-Security-Policy;
- no framing limits on `bridge/`, which partners load in a hidden frame.

## Steps

1. Pick the addresses. Edit `config/sites.json` → `envs.prod`. The defaults are
   `https://<project>.pages.dev`.
2. Build and check:

   ```shell
   npm run build:prod
   npm run check:prod
   ```

3. Log in to Cloudflare once with `npx wrangler login`, then:

   ```shell
   node tools/deploy.mjs         # shows the commands
   node tools/deploy.mjs --yes   # deploys every site
   ```

4. If Cloudflare gives any project another address (the name was taken), put the real
   address in `config/sites.json`, then build, check and deploy again. The front site's
   partner URLs and `allowed_peers` must match the shops' real origins exactly.
5. Check every live site the way judges do, from the agentic-web repo:

   ```shell
   CONFORMANCE_GEMINI_API_KEY=<a test key with a low limit> node conformance/check_site.mjs https://circular-india.pages.dev/
   ```

   Repeat for each shop. With the key set, the check also makes one real model request.
   In PowerShell, set the key with `$env:CONFORMANCE_GEMINI_API_KEY = "<key>"`.
6. Open the live front site, add your key in **AI model settings**, and run the demo
   script in [SUBMISSION.md](SUBMISSION.md).

## Netlify or GitHub Pages instead

- **Netlify:** deploy each `dist/prod/<site>/` folder as its own site. `_headers` works as is.
- **GitHub Pages:** one repository per site. GitHub Pages already sends
  `Access-Control-Allow-Origin: *`. It ignores `_headers`, so the sandbox worker CSP is
  not set there.

## Getting listed

Once live, open a pull request on the agentic-web repo that adds rows to
`docs/agentic_websites.md` for the front site and each shop, and consider registering in
the NANDA Index. Both are public, so do them when the sites are final.
