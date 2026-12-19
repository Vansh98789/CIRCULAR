# Step 8: Feedback loop

**What it proves:** real failures become tests.

## At a glance

| | |
| --- | --- |
| End-to-end | **8/8** checks pass in headless Chrome on the real page (2026-12-18) |
| Personal data | Scrubbed twice (page and proxy); phones in 5 formats, emails, UPI ids, Aadhaar-style numbers; "₹1,20,000" kept |
| Abuse limits | CIRCULAR's origins only, 16 KB per report, 20 reports per visitor per hour |
| Storage | Local file, or Worker log + Workers KV with a 1-year expiry; no visitor address |
| Human step | 1 required: a person sets the issue key and damage type before a report becomes a case |
| Where cases go | Dev only; the frozen test set is untouched |
| Tests | 5 unit tests ([`tests/feedback.test.mjs`](../../tests/feedback.test.mjs)) |
| Bugs found building it | 1 scrubber bug (a trailing comma hid a phone number) |

## The path

```mermaid
flowchart LR
  V[Visitor presses 👎<br/>and picks a reason] -->|POST /v1/feedback| P[CIRCULAR proxy]
  P -->|scrub: phones, emails, UPI ids,<br/>long numbers removed| L[(feedback log<br/>or Workers KV)]
  L -->|node evals/feedback.mjs| C[candidate<br/>needs_review]
  C -->|a person adds the issue key<br/>and damage type| D[dev.jsonl]
  D -->|next run| R[graded like every other case]
```

1. **On the page.** Every decision panel ends with "Was this helpful? 👍 👎". A 👎 asks
   what went wrong (wrong recommendation, prices or shops looked wrong, didn't understand
   my problem, something else) and takes an optional comment. The form says what is sent:
   "your messages in this chat and this result, with phone numbers and emails removed".
2. **At the proxy.** `POST <proxy>/v1/feedback` takes feedback only from CIRCULAR's own
   sites, at most 16 KB, with its own per-visitor limit (20 an hour). It cleans everything
   again on the server ([`packages/core/feedback.js`](../../packages/core/feedback.js),
   [`scrub.js`](../../packages/core/scrub.js)): the page is never trusted to have done it.
   The visitor's address is not stored. Locally it goes to `dist/feedback/`, and on
   Cloudflare to the Worker's log and, if bound, Workers KV with a one-year expiry.
3. **Into candidates.** `node evals/feedback.mjs` turns new 👎 reports into
   `evals/feedback/candidates.jsonl`: the visitor's messages and what the page knew
   (brand, age, price, the top option it showed).
4. **Reviewed into dev.** A candidate can't become a case until a person fills in what code
   can't know for sure, the right issue key and a fair damage type:

   ```shell
   node evals/feedback.mjs --list
   node evals/feedback.mjs --promote cand-xyz --as dev-26 --issue screen --damage accidental
   ```

   Promotion validates the case like any other and refuses one that still holds personal
   details. Promoted cases join **dev only**: the test set stays frozen
   ([Step 2](02-dataset.md)).

## Checked end to end

[`evals/feedback-e2e.mjs`](../../evals/feedback-e2e.mjs) runs the whole path on the real
page in headless Chrome: a real conversation, a 👎, the reason "wrong recommendation", and
the comment "Call me on 9876543210". Result on 2026-12-18:

| Check | |
| --- | --- |
| The page showed thanks | PASS |
| The proxy stored one entry | PASS |
| It is a 👎 with the chosen reason | PASS |
| The phone number was removed | PASS |
| It holds the visitor's message | PASS |
| It holds the decision | PASS |
| An unreviewed candidate can't be promoted | PASS |
| A reviewed candidate becomes a valid dev case | PASS |

The self-test writes to scratch files, so its 👎 never becomes a real case. Unit tests
cover the scrubber (phones in five formats, emails, UPI ids, Aadhaar-style numbers, while
keeping "₹1,20,000"), origin and size checks, and the separate rate limit
([`tests/feedback.test.mjs`](../../tests/feedback.test.mjs)).

## Found while building it

- **A trailing comma hid a phone number.** "…98765-43210, mail…" wasn't scrubbed, because
  the rule that protects "₹1,20,000" treated the comma as part of the number. Now only a
  comma followed by a digit counts. Test added.
- **Groq's model breaks the one-question rule.** On the first try the fallback model
  (Groq gpt-oss) answered with a table of four questions, which Gemini doesn't do. That's a
  real gap for days when Gemini is busy, recorded for [Step 9](09-safety.md) and later
  tuning.

Next: [Step 9, safety](09-safety.md)
