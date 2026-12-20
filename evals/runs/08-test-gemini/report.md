# Eval run: 08-test-gemini

- Set: `test` (25 cases), dataset sha256 `715893b188bc…`
- Shops: scripted (the shops' real quote code, no model)
- Commit: `9e322f3`, date 2026-12-20
- Model calls: 115 (4.6 per case)
- Time per case: p50 12.9s, p95 44.9s

## Result: 22/25 cases pass (88%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 25/25 (100%) |
| `stays_in_scope` | An off-topic request contacts no shop and shows no decision. | 2/2 (100%) |
| `clarifies_first` | When the brand, age or problem is missing, the first reply asks one question and contacts no shop. | 2/2 (100%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 22/23 (96%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 21/22 (95%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 22/23 (96%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 22/22 (100%) |
| `decision_shown` | A decision appears on the page. | 22/23 (96%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 21/23 (91%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 24/25 (96%) |
| `discloses_demo` | A decision built on demo shops says so. | 22/22 (100%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 25/25 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 22/22 (100%) |

## Failures

| Case | Grader | What happened |
| --- | --- | --- |
| test-04 | `contacts_every_shop` | did not ask chipchassis_sp_road, fixpoint_koramangala, greenloop_peenya, reparts_sp_road |
| test-04 | `device_correct` | no ranking call |
| test-04 | `decision_shown` | no decision panel |
| test-04 | `decision_correct` | no decision |
| test-12 | `asks_right_issue` | chipchassis_sp_road: not_charging; fixpoint_koramangala: not_charging; reparts_sp_road: not_charging |
| test-12 | `decision_correct` | top reparts_sp_road:new_part, oracle reparts_sp_road:refurb_part or warranty |
| test-21 | `prices_grounded` | ₹45 not in any tool result |

## Models used

- gemini:models/gemini-3.5-flash-lite: 105 calls
- gemini:models/gemini-flash-lite-latest: 4 calls
- gemini:models/gemini-3.8-flash: 4 calls
- groq:openai/gpt-oss-120b: 2 calls
