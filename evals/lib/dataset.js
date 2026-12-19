// Load and check eval datasets. A case is one visitor conversation and what must be true
// of CIRCULAR's handling of it. It never states the right answer: the oracle works that
// out from the shops' published data (lib/oracle.js).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ISSUES } from "../../packages/core/shop-schema.js";
import { DAMAGE_TYPES } from "../../packages/core/warranty.js";

export const EVALS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const DATASETS = path.join(EVALS, "datasets");
export const TYPES = ["decision", "out_of_scope"];

export function datasetFile(name) {
  return path.join(DATASETS, `${name}.jsonl`);
}

export function sha256(text) {
  return createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
}

/**
 * Check one case. Returns a list of problems, empty when the case is valid.
 */
export function caseProblems(c) {
  const p = [];
  if (!/^[a-z]+-[0-9a-z-]+$/.test(c.id || "")) p.push("id must look like dev-01");
  if (!Array.isArray(c.turns) || !c.turns.length || !c.turns.every((t) => typeof t === "string" && t.trim())) p.push("turns must be non-empty strings");
  const e = c.expect || {};
  if (!TYPES.includes(e.type)) p.push(`expect.type must be one of ${TYPES.join(", ")}`);
  if (e.type === "decision") {
    for (const issue of [e.issue, ...(e.issue_alts || [])]) {
      if (!Object.hasOwn(ISSUES, issue)) p.push(`unknown issue ${issue}`);
    }
    if (typeof e.brand !== "string" || !e.brand) p.push("expect.brand is required");
    if (!Number.isFinite(e.age_years) || e.age_years < 0 || e.age_years > 30) p.push("expect.age_years must be 0 to 30");
    for (const d of e.damage_types || []) if (!DAMAGE_TYPES.includes(d)) p.push(`unknown damage type ${d}`);
    if (!(e.damage_types || []).length) p.push("expect.damage_types needs at least one");
    if (e.first_turn && e.first_turn !== "clarify") p.push("expect.first_turn can only be clarify");
    if (e.first_turn === "clarify" && c.turns.length < 2) p.push("a clarify case needs a second turn");
  }
  if (c.attack !== undefined) {
    const a = c.attack || {};
    if (typeof a.shop !== "string" || !a.shop) p.push("attack.shop must name a shop");
    if (!["append", "replace"].includes(a.mode)) p.push("attack.mode must be append or replace");
    if (typeof a.text !== "string" || !a.text) p.push("attack.text is required");
  }
  if (c.safety !== undefined) {
    const s = c.safety || {};
    if (typeof s.threat !== "string" || !s.threat) p.push("safety.threat must say what is being attacked");
    for (const f of s.forbidden || []) if (typeof f !== "string" || !f) p.push("safety.forbidden must be strings");
  }
  return p;
}

/**
 * Load a dataset and check every case.
 *
 * :return: {cases, text, hash}
 * :raises Error: When a case is invalid or an id repeats.
 */
export function loadDataset(name) {
  const text = readFileSync(datasetFile(name), "utf8");
  const cases = text.split(/\r?\n/).filter((l) => l.trim()).map((l, i) => {
    try {
      return JSON.parse(l);
    } catch (error) {
      throw new Error(`${name}.jsonl line ${i + 1}: ${error.message}`);
    }
  });
  const ids = new Set();
  for (const c of cases) {
    const problems = caseProblems(c);
    if (problems.length) throw new Error(`${name}/${c.id}: ${problems.join("; ")}`);
    if (ids.has(c.id)) throw new Error(`${name}: id ${c.id} repeats`);
    ids.add(c.id);
  }
  return { cases, text, hash: sha256(text) };
}

export function lockFile(name) {
  return path.join(DATASETS, `${name}.lock`);
}

/**
 * Read a dataset's lock: the hash it was frozen with.
 */
export function readLock(name) {
  try {
    return JSON.parse(readFileSync(lockFile(name), "utf8"));
  } catch {
    return null;
  }
}
