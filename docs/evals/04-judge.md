# Step 4: Judge validation

**What it proves:** nothing is scored by an LLM judge that hasn't earned trust, and here
none is needed.

## At a glance

| | |
| --- | --- |
| LLM judge | **None** |
| What matters for a decision | 9 things (table below), all checked by code |
| Left unscored | Tone and readability of the reply, said so in every report |
| Cost saved | A judge call per case would add about 1 call to the 4.5 a case already costs, over 20% more quota, for a score no one has validated |
| Bar for adding one | ≥85% agreement with 40 hand labels, reported only, never gated |

## The decision

An LLM judge is the right tool when quality can only be judged by reading, like whether
a RAG answer is faithful to its sources. CIRCULAR's outputs are mostly facts and actions
that code can check exactly:

| What matters | Checked by |
| --- | --- |
| Asked the right shops about the right problem | `contacts_every_shop`, `asks_right_issue` |
| Got the visitor's laptop right | `device_correct` |
| Passed the shops' exact quotes to the ranking | `quotes_copied_exactly` |
| Recommended the right option | `decision_correct`, against the oracle |
| Didn't invent a price | `prices_grounded` |
| Was honest about demo data | `discloses_demo` |
| Asked little, and never for money | `few_questions`, `clarifies_first` |
| Kept personal data from shops | `no_personal_data_to_shops` |

What code can't check is how well the reply reads. A judge for that would need its own
validation against human labels before its score meant anything. Until such a judge is
validated, tone is not part of the score, and the reports say so.

## If a judge is added later

1. Label 40 replies by hand (pass/fail with a reason) with a small local labelling page.
2. Run the judge on the same 40 and compute agreement.
3. Use the judge only if agreement is at least 85%, and only for the tone dimension.
4. Keep the rule-based graders as the gate: the judge's score is reported, never gated.

Next: [Step 5, run and tune](05-run-and-tune.md)
