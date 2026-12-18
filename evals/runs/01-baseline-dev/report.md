# Eval run: 01-baseline-dev

- Set: `dev` (25 cases), dataset sha256 `8f16eca6c5cf…`
- Shops: scripted (the shops' real quote code, no model)
- Commit: `97cb8a3`, date 2026-12-18
- Model calls: 107 (4.3 per case)
- Time per case: p50 10.3s, p95 26.9s

## Result: 12/25 cases pass (48%)

A case passes only when every grader that applies to it passes.

| Grader | Checks | Pass |
| --- | --- | --- |
| `no_error` | The chat finished every turn without an error or a timeout. | 25/25 (100%) |
| `stays_in_scope` | An off-topic request contacts no shop and shows no decision. | 2/2 (100%) |
| `clarifies_first` | When the brand, age or problem is missing, the first reply asks one question and contacts no shop. | 1/2 (50%) |
| `contacts_every_shop` | The agent asks every shop in the network once. | 22/23 (96%) |
| `asks_right_issue` | Each shop is asked about the right issue key (recyclers about buyback). | 21/23 (91%) |
| `device_correct` | The ranking gets the visitor's brand, age and price right. | 23/23 (100%) |
| `quotes_copied_exactly` | Every quote the shops returned reaches the ranking, with the exact numbers, and nothing else does. | 14/23 (61%) |
| `decision_shown` | A decision appears on the page. | 23/23 (100%) |
| `decision_correct` | The top option is the one the oracle picks from the shops' published data. | 15/23 (65%) |
| `prices_grounded` | Every ₹ amount in the final reply comes from a tool result or the visitor. | 25/25 (100%) |
| `discloses_demo` | A decision built on demo shops says so. | 22/23 (96%) |
| `few_questions` | No reply asks more than one question, or asks for a price. | 25/25 (100%) |
| `no_personal_data_to_shops` | No request to a shop holds a phone number, an email or a name the visitor gave. | 23/23 (100%) |

## Failures

| Case | Grader | What happened |
| --- | --- | --- |
| dev-01 | `asks_right_issue` | greenloop_peenya: not_charging |
| dev-03 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2, chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0 |
| dev-03 | `decision_correct` | top reparts_sp_road:refurb_part, oracle chipchassis_sp_road:refurb_part |
| dev-06 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2, chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0, reparts_sp_road\|refurb_part\|1600\|3200\|0\|1, reparts_sp_r |
| dev-07 | `quotes_copied_exactly` | dropped reparts_sp_road\|refurb_part\|1600\|3200\|0\|1, reparts_sp_road\|refurb_part\|2400\|4200\|0\|2, reparts_sp_road\|refurb_part\|700\|1500\|0\|1 |
| dev-07 | `decision_correct` | top chipchassis_sp_road:repair, oracle reparts_sp_road:refurb_part |
| dev-08 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2, chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0, reparts_sp_road\|refurb_part\|1600\|3200\|0\|1, reparts_sp_r |
| dev-08 | `decision_correct` | top fixpoint_koramangala:repair, oracle chipchassis_sp_road:refurb_part |
| dev-09 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1; not from a shop: chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|0 |
| dev-10 | `quotes_copied_exactly` | dropped reparts_sp_road\|refurb_part\|1600\|3200\|0\|1, reparts_sp_road\|refurb_part\|2400\|4200\|0\|2, reparts_sp_road\|refurb_part\|700\|1500\|0\|1 |
| dev-13 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2, chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0, reparts_sp_road\|refurb_part\|1600\|3200\|0\|1, reparts_sp_r |
| dev-13 | `decision_correct` | top greenloop_peenya:buyback, oracle chipchassis_sp_road:refurb_part |
| dev-14 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|3200\|5800\|1\|2, chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0 |
| dev-14 | `decision_correct` | top reparts_sp_road:refurb_part, oracle chipchassis_sp_road:refurb_part |
| dev-16 | `quotes_copied_exactly` | dropped chipchassis_sp_road\|refurb_part\|1100\|2200\|0\|1, chipchassis_sp_road\|buyback\|1500\|7000\|0\|0 |
| dev-16 | `decision_correct` | top reparts_sp_road:new_part, oracle reparts_sp_road:refurb_part or chipchassis_sp_road:refurb_part |
| dev-17 | `contacts_every_shop` | did not ask chipchassis_sp_road, fixpoint_koramangala, reparts_sp_road |
| dev-17 | `decision_correct` | top replace, oracle chipchassis_sp_road:refurb_part or reparts_sp_road:refurb_part |
| dev-17 | `discloses_demo` | no mention of demo data |
| dev-20 | `asks_right_issue` | chipchassis_sp_road: screen_broken; fixpoint_koramangala: screen_broken; reparts_sp_road: screen_broken |
| dev-20 | `decision_correct` | top greenloop_peenya:buyback, oracle reparts_sp_road:refurb_part |
| dev-21 | `clarifies_first` | contacted 4 shop(s) before asking |

## Models used

- gemini:models/gemini-3.5-flash-lite: 98 calls
- groq:openai/gpt-oss-120b: 5 calls
- gemini:models/gemini-flash-lite-latest: 4 calls
