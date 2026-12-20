// Prints what each live shop agent answered in one case, to debug shops_quote_correctly.
// Usage: node tools/shop-replies.mjs evals/runs/09-live-gemini live-01
import { readFileSync } from "node:fs";
import path from "node:path";

const [dir, id] = process.argv.slice(2);
const rec = JSON.parse(readFileSync(path.join(dir, "cases", `${id}.json`), "utf8"));
for (const call of rec.trace || []) {
  const text = JSON.stringify(call.response ?? call.reply ?? call).slice(0, 100000);
  if (!/QUOTE|DECLINED/.test(text)) continue;
  const lines = [...text.matchAll(/(?:QUOTE|DECLINED)[^"\\]*/g)].map((m) => m[0]).slice(0, 8);
  console.log(`--- call ${call.n ?? ""} keys=${Object.keys(call).join(",")}`);
  for (const l of lines) console.log("  ", l.slice(0, 220));
}
