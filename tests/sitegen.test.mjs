import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { validateShop } from "../packages/core/shop-schema.js";
import { buildManifest, withToolboxAgents, agentFiles, headersFile } from "../packages/sitegen/network.js";
import { shopNetwork, SHOP_ACTIONS } from "../packages/sitegen/shop-site.js";
import { frontNetwork, directoryEntry, MAX_PARTNERS } from "../packages/sitegen/front-site.js";
import { crc32, makeZip } from "../sites/front/join/zip.js";

const profile = validateShop(JSON.parse(await readFile(new URL("../data/shops/fixpoint_koramangala.json", import.meta.url), "utf8"))).profile;

test("toolbox agents are added once, in order, only for listed actions", () => {
  const config = { tools: [{ name: "a", tools: ["website_x", "b", "website_y", "https://p.example/n", "website_x"] }, { name: "b", tools: ["website_z"] }] };
  const out = withToolboxAgents(config, ["x", "y"]);
  assert.deepEqual(out.tools.slice(2), [{ name: "website_x", toolbox: "website_x" }, { name: "website_y", toolbox: "website_y" }]);
  assert.equal(config.tools.length, 2, "input is not changed");
});

test("shop network has no template placeholders or TODOs", () => {
  const text = JSON.stringify(shopNetwork(profile));
  assert.doesNotMatch(text, /<(?:Site name|[a-z]+(?:_[a-z]+)+)>/);
  assert.doesNotMatch(text, /\bTODO\b/);
  assert.deepEqual(shopNetwork(profile).tools[0].tools, SHOP_ACTIONS.map((a) => `website_${a}`));
});

test("agent files: manifest, discovery copies and bridge manifest agree", () => {
  const config = shopNetwork(profile);
  const manifest = buildManifest({ brand: "X", networkName: profile.slug, frontMan: `${profile.slug}_desk`, description: "d", sampleQueries: [], agentTools: SHOP_ACTIONS });
  const files = agentFiles(config, manifest, { extraCors: ["/shop.json"] });
  assert.equal(files.get("agent-mcp.json"), files.get(".well-known/nsdeploy-agent.json"));
  assert.deepEqual(JSON.parse(files.get(".well-known/nsdeploy.json")), manifest.linking);
  assert.deepEqual(JSON.parse(files.get("bridge/agent-manifest.json")), { networks: [{ name: profile.slug }], actions: { version: 1, module: "./bridge-actions.js" } });
  assert.match(files.get("_headers"), /\/shop\.json\n {2}Access-Control-Allow-Origin: \*/);
  assert.ok(files.get(`${profile.slug}.network.json`).endsWith("\n"));
});

test("headers put CORS on every public agent file", () => {
  const h = headersFile("net");
  for (const p of ["/agent-manifest.json", "/net.network.json", "/links.json", "/agent-mcp.json", "/.well-known/nsdeploy.json", "/.well-known/nsdeploy-agent.json"]) {
    assert.ok(h.includes(`${p}\n  Access-Control-Allow-Origin: *`), p);
  }
});

test("the directory lists shops without copying their prices", () => {
  const entry = directoryEntry(profile, "https://fix.example");
  assert.equal(entry.network_url, `https://fix.example/${profile.slug}`);
  assert.equal(JSON.stringify(entry).includes("priceMin"), false);
});

test("the front network calls each partner by URL, with a consent label", () => {
  const dir = [directoryEntry(profile, "https://fix.example")];
  const net = frontNetwork(dir);
  assert.ok(net.tools[0].tools.includes("https://fix.example/fixpoint_koramangala"));
  assert.match(net.link_labels["https://fix.example/fixpoint_koramangala"], /FixPoint/);
  assert.match(net.tools[0].instructions, /fixpoint_koramangala/);
});

test("the front network refuses more partners than the runtime allows per message", () => {
  const dir = Array.from({ length: MAX_PARTNERS + 1 }, (_, i) => directoryEntry({ ...profile, slug: `s${i}_shop` }, `https://s${i}.example`));
  assert.throws(() => frontNetwork(dir), /at most 4/);
});

test("zip: CRC-32 check value and archive structure", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const zip = makeZip([{ path: "a/b.txt", data: "hi" }, { path: "c.bin", data: new Uint8Array([1, 2, 3]) }], new Date(2026, 11, 18, 12, 0, 0));
  const view = new DataView(zip.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  const end = zip.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054b50);
  assert.equal(view.getUint16(end + 10, true), 2);
});
