# Eval run: 09-live-gemini

- Set: `e2e` (5 cases), dataset sha256 `6230b5fe4aa5…`
- Shops: live (the shops' own model)
- Commit: `9e322f3`, date 2026-12-20
- Model calls: 63 (12.6 per case)
- Time per case: p50 29.6s, p95 54.6s

## Result: 2/5 cases pass (40%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 5/5 (100%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 5/5 (100%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 5/5 (100%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 5/5 (100%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 2/5 (40%) |
| `decision_shown` | A decision appears on the page. | 5/5 (100%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 4/5 (80%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 5/5 (100%) |
| `discloses_demo` | A decision built on demo shops says so. | 5/5 (100%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 5/5 (100%) |
| `shops_quote_correctly` | With live shops, every shop agent's QUOTE lines are exactly what its published data gives for what it was asked. | 5/5 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 5/5 (100%) |

## Failures

| Case | Grader | What happened |
| --- | --- | --- |
| live-01 | `quotes_copied_exactly` | dropped greenloop_peenya\|buyback\|2000\|9000\|0\|2 |
| live-02 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2 |
| live-04 | `quotes_copied_exactly` | dropped greenloop_peenya\|buyback\|2000\|9000\|0\|2 |
| live-04 | `decision_correct` | top chipchassis_sp_road:buyback, oracle greenloop_peenya:buyback |

## Models used

- gemini:models/gemini-3.5-flash-lite: 55 calls
- groq:openai/gpt-oss-120b: 7 calls
- groq:openai/gpt-oss-20b: 1 calls
