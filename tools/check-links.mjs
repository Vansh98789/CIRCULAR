// Checks that every relative link in the repo's Markdown docs points to a file that exists.
// Usage: node tools/check-links.mjs
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const files = ["README.md", "evals/README.md", "evals/CHANGELOG.md"];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".md")) files.push(p);
  }
};
walk("docs");

let bad = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1];
    if (/^(https?:|mailto:|#|kiro-artifact:)/.test(target)) continue;
    const resolved = path.join(path.dirname(file), target.split("#")[0]);
    if (!existsSync(resolved)) {
      bad += 1;
      console.log(`${file}: broken link ${target}`);
    }
  }
}
console.log(bad ? `${bad} broken link(s)` : `all links OK in ${files.length} files`);
process.exit(bad ? 1 : 0);
