# Submission draft

Fill in the bracketed parts once the sites are live and the video is recorded.

## Links

- Site: [https://circular-india.pages.dev/]
- Join kit: [https://circular-india.pages.dev/join/]
- Network file: [https://circular-india.pages.dev/circular.network.json]
- Video: [YouTube link, public, under 2 minutes]
- Code: https://github.com/Vansh98789/CIRCULAR

## Text description

**CIRCULAR: the open repair-and-reuse network for India.**

When a laptop breaks in India, people call several shops, guess at fair prices, are unsure
about warranty rules and rarely know where to recycle. Many just buy new. Good independent
repairers are invisible online: most have a WhatsApp number and a shop sign, not a website.

CIRCULAR is an open agentic website that turns "my laptop won't charge" into a ranked,
explainable decision: repair, reuse a refurbished part, resell or recycle. Its assistant
runs in the visitor's browser, and CIRCULAR pays for the model through its own proxy
(Gemini Flash-Lite first, 5 fallbacks), so a visitor needs no key. It:

- asks one or two questions and checks rules-based warranty guidance, with the brand's
  official warranty page;
- shows a consent card for each independent shop site before anything is sent;
- runs each shop's own agent network in the browser, which answers from the shop's
  published price ranges through its action bridge, or declines and offers an alternative;
- ranks the options with plain, tested code: cost per year of use, time and carbon, with
  every assumption and source shown;
- opens a pre-filled WhatsApp message after the visitor confirms, because that's how
  Indian shops take bookings.

The second half is the **Join CIRCULAR kit**: a mobile form where a shop owner enters
services, price ranges, hours and a WhatsApp number, and downloads a complete open
agentic website (network, manifest, discovery files, bridge and runtime) to host free. It
uses the same generator as our own build, and the generated site passes the spec repo's
`build_network.mjs --check`. A coding-agent guide helps developers onboard many shops at once.

**Spec use.** Five separately hosted sites, each with its own manifest, network, bridge
and BYOK settings. Partner calls go through `tools` URLs, `allowed_peers` and
`link_labels`, with a consent card each time. Shops share reads with `"*"` because they
return only public prices. Bookings are `irreversible` and need confirmation. CIRCULAR's
own bridge shares its ranking, so other agentic websites can call it. Every site passes
the Stage 1 conformance check.

**Evidence.** A 10-step evaluation runs real conversations on the real site in headless
Chrome, on real models, graded by 20 rule-based graders against an oracle computed from
the shops' data. The dev score went from 10/25 to 22/25, and a frozen test set, run once and never tuned
on, scored 22/25. The biggest cause of failure (10 of 15 baseline cases) was a bug in our
own quote code, which only end-to-end grading exposed. A second bug, in the quote parser,
appeared only when the shops' real models answered (live agents 2/5, then 5/5 after the
fix). 8
attacks, from hostile shops and visitors, found 3 holes: forged quotes, shop-started
bookings, and shop text reaching the model. All 3 are closed in code: the page ranks only
replies the runtime delivered from each shop's origin, booking needs the visitor to ask,
and the proxy strips shop replies to their QUOTE lines; all 8 attacks were resisted on
Gemini. 814 model calls are committed with full traces; 83 unit tests and the eval gate run in CI with no model calls.

**Honesty.** The seed shops are demo data and say so everywhere. Prices are ranges.
Warranty answers are guidance. Carbon numbers are cited estimates.

**Built during the hackathon** (all new, starting December 2026).

## Demo script (under 2 minutes)

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:15 | A broken laptop, then the front page | "When a laptop breaks, you call around, guess at prices, and often buy new. Most good repairers have no website." |
| 0:15–0:40 | Phone: the Join kit, "Fill with an example shop", Download | "A shop owner fills this in on a phone and gets their own open agentic website, ready to host free." |
| 0:40–1:10 | Front site: type the problem, approve the consent cards, quotes arrive | "CIRCULAR asks each independent shop site. I approve each one first. One shop declines and offers a refurbished part." |
| 1:10–1:35 | The decision panel, then "How this was ranked" | "Plain code ranks repair, reuse, resell and recycle by cost per year of use, time and carbon, with its sources." |
| 1:35–1:50 | Book: the confirmation dialog, WhatsApp opens | "Booking is irreversible, so I confirm, and WhatsApp opens with the message." |
| 1:50–2:00 | The network list | "Any shop can join in five minutes." |

Keep third-party logos out of shot, or blurred, as the rules ask.

## Screenshots to take

1. The front page with a decision panel showing.
2. A consent card in the chat.
3. The booking confirmation dialog.
4. The Join kit on a phone.
5. A shop site on a phone.
6. The conformance check's `Result: PASS`.
