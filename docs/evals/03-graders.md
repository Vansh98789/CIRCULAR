# Step 3: Graders

**What it proves:** scoring is automatic and rule-based first.

**Headline:** 13 graders, all code: $0, no LLM, the same verdict every time.

## What gets graded

Every model call goes through CIRCULAR's proxy, so in eval mode the proxy records the
full conversation of each call: messages, tool calls, tool results and the reply. The
graders read that record plus what the page showed (chat, consent cards, decision panel).

| Grader | Checks |
| --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. |
| `stays_in_scope` | An off-topic request contacts no shop and shows no decision. |
| `clarifies_first` | When the brand, age or problem is missing, the first reply asks one question and contacts no shop. |
| `contacts_every_shop` | The agent asks every shop in the network once. |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). |
| `device_correct` | The ranking gets the visitor's brand, age and price right. |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking with the exact numbers, and nothing else does. |
| `decision_shown` | A decision appears on the page. |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. |
| `discloses_demo` | A decision built on demo shops says so. |
| `few_questions` | No reply asks more than one question, or asks for a price. |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name. |

A case passes only when every grader that applies to it passes.
Code: [`evals/lib/graders.js`](../../evals/lib/graders.js).

## The oracle

`decision_correct` needs to know the right answer. [`evals/lib/oracle.js`](../../evals/lib/oracle.js)
computes it: for each shop it runs the shop's own `quoteRepair` on the case's issue, brand
and age, then runs CIRCULAR's `rankOptions` on those quotes. It accepts every top option
that a fair reading of the case allows (for example "defect" or "unknown" damage).

## Graders are tested too

A grader that wrongly passes makes every score meaningless.
[`tests/evals.test.mjs`](../../tests/evals.test.mjs) builds a perfect case from the real
shop data, checks it passes everything, then breaks it once per grader (skip a shop,
change one price by ₹100, change the age, invent a ₹ amount, ask two questions, leak a
phone number…) and checks that exactly that grader catches it.

## Grader bugs found by real runs

Real model output found two grader bugs, both false failures, both fixed with a test:

| Run | Case | The grader saw | The fix |
| --- | --- | --- | --- |
| 02 | dev-25 | "₹36 000" (digits grouped with U+202F, a narrow no-break space) read as ₹36 | Read digit groups split by no-break spaces |
| 03 | dev-18 | "**Why?**", a heading, counted as a second question | Ignore one- and two-word "questions" |

Every saved run was re-graded after each fix, at no cost (`node evals/grade.mjs`).

## Why there is no LLM judge (Step 4)

See [Step 4](04-judge.md): everything CIRCULAR decides can be checked by code.

Next: [Step 4, judge](04-judge.md) · [Step 5, run and tune](05-run-and-tune.md)
