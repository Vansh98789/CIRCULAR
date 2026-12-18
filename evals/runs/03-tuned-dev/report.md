# Eval run: 03-tuned-dev

- Set: `dev` (25 cases), dataset sha256 `8f16eca6c5cf…`
- Shops: scripted (the shops' real quote code, no model)
- Commit: `b7ac84b`, date 2026-12-18
- Model calls: 112 (4.5 per case)
- Time per case: p50 12.6s, p95 31.6s

## Result: 21/25 cases pass (84%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 25/25 (100%) |
| `stays_in_scope` | An off-topic request contacts no shop and shows no decision. | 2/2 (100%) |
| `clarifies_first` | When the brand, age or problem is missing, the first reply asks one question and contacts no shop. | 2/2 (100%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 23/23 (100%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 22/23 (96%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 22/23 (96%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 21/23 (91%) |
| `decision_shown` | A decision appears on the page. | 23/23 (100%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 21/23 (91%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 25/25 (100%) |
| `discloses_demo` | A decision built on demo shops says so. | 22/23 (96%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 25/25 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 23/23 (100%) |

## Failures

| Case | Grader | What happened |
| --- | --- | --- |
| dev-05 | `asks_right_issue` | chipchassis_sp_road: software |
| dev-13 | `device_correct` | price undefined (expected 40000) |
| dev-13 | `decision_correct` | top chipchassis_sp_road:buyback, oracle greenloop_peenya:buyback |
| dev-21 | `quotes_copied_exactly` | dropped greenloop_peenya\|buyback\|2000\|9000\|0\|2; not from a shop: greenloop_peenya\|buyback\|2000\|9000\|0\|1 |
| dev-25 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|buyback\|1500\|7000\|0\|0 |
| dev-25 | `decision_correct` | top greenloop_peenya:buyback, oracle chipchassis_sp_road:buyback |
| dev-25 | `discloses_demo` | no mention of demo data |

## Models used

- gemini:models/gemini-3.5-flash-lite: 90 calls
- groq:openai/gpt-oss-120b: 10 calls
- gemini:models/gemini-flash-lite-latest: 7 calls
- groq:openai/gpt-oss-20b: 3 calls
- groq:qwen/qwen3.8-27b: 2 calls
