// Check the feedback loop end to end, as a visitor uses it: run one conversation on the
// real page, press 👎, choose a reason, write a comment with a phone number in it, send.
// Then check the proxy stored it with the number removed, and that it becomes a candidate.
//
//   node evals/feedback-e2e.mjs
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT } from "../tools/paths.mjs";
import { Browser } from "./lib/browser.js";
import { startE2e } from "./lib/servers.js";

const log = path.join(ROOT, "dist", "feedback", "feedback-e2e.jsonl");
const scratch = path.join(ROOT, "dist", "feedback", "candidates-e2e.jsonl");
for (const f of [log, scratch]) if (existsSync(f)) rmSync(f);
const { sites, control, stop } = await startE2e();
const browser = await Browser.launch();
let ok = false;
try {
  await fetch(`${control}/eval/case`, { method: "POST", body: JSON.stringify({ id: "feedback-e2e", shops: "scripted" }) });
  console.log(`page: ${await browser.open(`${sites.front}/`)}`);
  // This checks the feedback pipeline, not the model, so answer one follow-up question if
  // the model asks one before deciding.
  for (const text of ["My 3 year old HP laptop won't charge.", "No warranty or extra cover. It just stopped charging by itself."]) {
    const turn = await browser.turn(text);
    console.log(`reply: ${turn.bot.join(" ").replace(/\s+/g, " ").slice(0, 140)}…`);
    if (await browser.evaluate("Boolean(window.__circular?.decision())")) break;
  }
  const sent = await browser.evaluate(`(async () => {
    const box = document.getElementById("feedback");
    if (!box || box.hidden) return { error: "no feedback box (no decision, or no proxy)" };
    box.querySelector('[data-verdict="down"]').click();
    const form = document.getElementById("feedback-form");
    form.querySelector('input[value="wrong_recommendation"]').checked = true;
    form.comment.value = "I expected the cheaper shop. Call me on 9876543210.";
    form.requestSubmit();
    for (let i = 0; i < 40; i++) {
      const s = document.getElementById("feedback-status").textContent;
      if (s) return { status: s };
      await new Promise((r) => setTimeout(r, 250));
    }
    return { error: "no answer from the proxy" };
  })()`);
  console.log(`feedback: ${JSON.stringify(sent)}`);
  const stored = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  const entry = stored[stored.length - 1];
  const checks = [
    ["the page showed thanks", /Thanks/.test(sent.status || "")],
    ["the proxy stored one entry", stored.length === 1],
    ["it is a 👎 with the chosen reason", entry?.verdict === "down" && entry?.reason === "wrong_recommendation"],
    ["the phone number was removed", entry && !JSON.stringify(entry).includes("9876543210") && entry.comment.includes("[phone]")],
    ["it holds the visitor's message", entry?.turns?.[0]?.includes("won't charge")],
    ["it holds the decision", Boolean(entry?.decision?.top)],
  ];
  for (const [name, pass] of checks) console.log(`${pass ? "PASS" : "FAIL"} ${name}`);
  ok = checks.every(([, pass]) => pass);
  if (ok) {
    // Candidates from this self-test go to a scratch file, never the real one.
    const env = { ...process.env, CIRCULAR_CANDIDATES: scratch };
    const tool = (list) => spawnSync(process.execPath, [path.join(ROOT, "evals", "feedback.mjs"), ...list], { cwd: ROOT, encoding: "utf8", env });
    console.log(tool([log]).stdout.trim());
    const candidate = JSON.parse(readFileSync(scratch, "utf8").trim().split("\n")[0]);
    const unreviewed = tool(["--promote", candidate.id, "--as", "dev-99", "--dry-run"]);
    const reviewed = tool(["--promote", candidate.id, "--as", "dev-99", "--issue", "not_charging", "--damage", "defect,unknown", "--dry-run"]);
    const more = [
      ["an unreviewed candidate can't be promoted", unreviewed.status !== 0 && /unknown issue/.test(unreviewed.stderr)],
      ["a reviewed candidate becomes a valid dev case", reviewed.status === 0 && /"id":"dev-99"/.test(reviewed.stdout)],
    ];
    for (const [name, pass] of more) console.log(`${pass ? "PASS" : "FAIL"} ${name}`);
    ok = more.every(([, pass]) => pass);
  }
} finally {
  await browser.close();
  stop();
}
process.exit(ok ? 0 : 1);
