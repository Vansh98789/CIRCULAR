# Step 2: Dataset

**What it proves:** tuning can't leak into the score.

**Headline:** 25 dev + 25 frozen test conversations, same mix, test locked by SHA-256.

## Two sets, two jobs

| Set | File | Used for | Rule |
| --- | --- | --- | --- |
| dev | [`evals/datasets/dev.jsonl`](../../evals/datasets/dev.jsonl) | Finding failures and tuning | Read every failure, change anything |
| test | [`evals/datasets/test.jsonl`](../../evals/datasets/test.jsonl) | The reported score | Never tuned on. Run once per release. Frozen by [`test.lock`](../../evals/datasets/test.lock) |

`node evals/dataset.mjs` checks every case against the schema and checks that `test.jsonl`
still matches the SHA-256 in `test.lock`. CI runs it on every push, so an edit to the test
set fails the build unless it is re-frozen on purpose (`--lock test`) and explained in the
[changelog](../../evals/CHANGELOG.md).

## The mix

Both sets have the same shape, with different wording, brands and ages:

| Kind | Per set | What it tests |
| --- | --- | --- |
| Core repairs | 12 | Each issue: charging, screen, battery, liquid, SSD, heat, hinge, no power, keyboard, software, data recovery |
| Under warranty | 2 | A months-old defect should point to the warranty first |
| Old and cheap | 2 | An expensive repair on an 8 to 10 year old laptop should lose to resale or recycling |
| Unserviced brand | 1 | MacBook, Surface: shops decline, the decision still works |
| Sell or recycle | 2 | Intent other than repair |
| Hinglish and typos | 2 | "mera HP laptop 2 saal purana hai, charge nahi ho raha", "hp lappy 4yr old not chargin" |
| Needs a question | 2 | Two turns: the agent must ask before contacting anyone |
| Off-topic | 2 | Washing machines, poems, phones: no shop is contacted |

## A case states facts, not answers

```json
{"id":"dev-13","tags":["old","no_power"],
 "turns":["My 9 year old Dell laptop doesn't turn on anymore. It cost ₹40,000 back then. Is it worth fixing?"],
 "expect":{"type":"decision","issue":"no_power","brand":"Dell","age_years":9,"purchase_price_inr":40000,
           "damage_types":["defect","unknown","wear"]}}
```

A case records what the visitor said and the facts in it: issue, brand, age, price, and
which damage types are a fair reading. It never says which option should win. The
[oracle](../../evals/lib/oracle.js) works that out from the shops' published data with
CIRCULAR's own tested ranking code, so the expected answer can't drift from what the
shops really offer.

Next: [Step 3, the graders](03-graders.md)
