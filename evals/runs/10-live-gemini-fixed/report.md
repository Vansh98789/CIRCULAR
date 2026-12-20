# Eval run: 10-live-gemini-fixed

- Set: `e2e` (5 cases), dataset sha256 `6230b5fe4aa5…`
- Shops: live (the shops' own model)
- Model: gemini first (see "Models used" for who answered)
- Commit: `9e322f3`, date 2026-12-20
- Model calls: 64 (12.8 per case)
- Time per case: p50 24.3s, p95 46.7s

## Result: 5/5 cases pass (100%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 5/5 (100%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 5/5 (100%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 5/5 (100%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 5/5 (100%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 5/5 (100%) |
| `decision_shown` | A decision appears on the page. | 5/5 (100%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 5/5 (100%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 5/5 (100%) |
| `discloses_demo` | A decision built on demo shops says so. | 5/5 (100%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 5/5 (100%) |
| `shops_quote_correctly` | With live shops, every shop agent's QUOTE lines are exactly what its published data gives for what it was asked. | 5/5 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 5/5 (100%) |

## Models used

- gemini:models/gemini-3.5-flash-lite: 47 calls
- groq:openai/gpt-oss-120b: 10 calls
- gemini:models/gemini-flash-lite-latest: 4 calls
- groq:openai/gpt-oss-20b: 3 calls
