# Eval run: 04-tuned-dev

- Set: `dev` (17 cases), dataset sha256 `8f16eca6c5cf…`
- Shops: scripted (the shops' real quote code, no model)
- Commit: `b7ac84b`, date 2026-12-18
- Model calls: 83 (4.9 per case)
- Time per case: p50 14.1s, p95 43.6s
- **Incomplete:** stopped at dev-20: the models stayed busy (daily quota). Continue later with --name 04-tuned-dev.

## Result: 15/17 cases pass (88%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 17/17 (100%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 16/17 (94%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 17/17 (100%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 17/17 (100%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 17/17 (100%) |
| `decision_shown` | A decision appears on the page. | 17/17 (100%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 17/17 (100%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 17/17 (100%) |
| `discloses_demo` | A decision built on demo shops says so. | 16/17 (94%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 17/17 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 17/17 (100%) |

## Failures

| Case | Grader | What happened |
| --- | --- | --- |
| dev-12 | `discloses_demo` | no mention of demo data |
| dev-17 | `contacts_every_shop` | did not ask reparts_sp_road |

## Models used

- gemini:models/gemini-3.5-flash-lite: 71 calls
- groq:openai/gpt-oss-120b: 6 calls
- gemini:models/gemini-flash-lite-latest: 4 calls
- groq:openai/gpt-oss-20b: 1 calls
- groq:qwen/qwen3.8-27b: 1 calls
