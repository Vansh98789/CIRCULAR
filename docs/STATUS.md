# Status

- [x] Repo scaffold and vendored runtime
- [x] Shop data schema and validation
- [x] Quote engine, warranty rules, carbon figures, decision engine (unit tested)
- [x] Site generator, byte-identical to `build_network.mjs`
- [x] Shop site template (page, actions, bridge, booking dialog)
- [x] Four seed sites in Bengaluru (demo data)
- [x] Front site with consent cards, ranking view and WhatsApp booking
- [x] Photo step with a vision model
- [x] Join CIRCULAR kit, with an end-to-end check (62 files, 2.0 MB, PASS)
- [x] Stage 1 conformance check passes on all five sites locally
- [x] Model proxy paid by the site: fallbacks, limits, reply checks, shop fence, feedback
- [x] Live runs on Gemini and Groq (814 model calls across 11 eval runs)
- [x] All 10 eval steps built and measured: dev 22/25, frozen test 22/25, safety 8/8, live 5/5
- [x] CI eval gate passes (test 88% against an 85% gate)
- [ ] Deploy to five Cloudflare Pages projects, then re-run the conformance check on HTTPS
- [ ] Recruit real shops and switch them to `dataStatus: "real"`
- [ ] Record the demo video and take screenshots
- [ ] Pull request to `docs/agentic_websites.md`
