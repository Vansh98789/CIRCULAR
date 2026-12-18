// Builds an open agentic website's public agent files from a network object.
//
// This writes the same files, byte for byte, as the agentify-website skill's
// build_network.mjs: the .hocon source, the .network.json, agent-mcp.json, the two
// .well-known discovery files and the bridge's own manifest and page. It runs in Node and
// in the browser, so the Join CIRCULAR kit can produce a site with no build step. The
// Node build then runs build_network.mjs --check on every site, which fails if a single
// byte differs.

import { ACTION_BRIDGE_HTML } from "./template-rules.js";

export const PROTOCOL = "nsdeploy";

// The default model router. Google AI Studio has a free tier and allows browser calls
// (CORS). Visitors can pick another provider, such as Groq, in AI model settings.
export const DEFAULT_ROUTER = "https://generativelanguage.googleapis.com/v1beta/openai";
export const DEFAULT_MODEL = "models/gemini-3.8-flash";

/**
 * Write the agent manifest.
 *
 * :param o: {brand, networkName, frontMan, description, sampleQueries, allowedPeers,
 *   peerNote, primary, agentTools}
 * :return: The manifest object.
 */
export function buildManifest(o) {
  return {
    brand: o.brand,
    networks: [
      {
        name: o.networkName,
        front_man: o.frontMan,
        hocon: `./${o.networkName}.network.json`,
        description: o.description,
        tags: o.tags || ["agentified-website", "circular"],
        sample_queries: o.sampleQueries,
      },
    ],
    // With a proxy, the site pays for model calls and visitors need no key. A visitor who
    // adds their own key goes to byok_router instead, and their key never reaches the proxy.
    llm_router: o.proxy
      ? {
        base_url: o.proxy,
        publisher_funded: true,
        mock: false,
        byok_router: DEFAULT_ROUTER,
      }
      : {
        base_url: DEFAULT_ROUTER,
        mock: false,
        byok_router: DEFAULT_ROUTER,
      },
    allowed_peers: o.allowedPeers || [],
    peer_policy: {
      mode: "closed",
      deny_origins: [],
      note: o.peerNote || "Local agents and page-local actions only.",
    },
    agent_mcp: {
      protocol: `${PROTOCOL}-agent-mcp/v1`,
      network: o.networkName,
      front_man: o.frontMan,
      available: false,
      reason: "This is a static bundle; a public MCP facade requires an application host.",
    },
    theme: {
      primary: o.primary || "#14532d",
    },
    linking: {
      protocol: `${PROTOCOL}-link/v1`,
      exports: [
        {
          network: o.networkName,
          front_man: o.frontMan,
          aliases: o.networkName === o.frontMan ? [o.networkName] : [o.networkName, o.frontMan],
          url: o.networkName,
        },
      ],
      imports: [],
      link_updates: {
        mode: "browser-local",
      },
    },
    deployment: {
      mode: "static",
      self_contained_runtime: true,
      browser_mock: false,
      direct_byok: true,
      direct_mcp_requires_cors: true,
      public_mcp_facade: false,
    },
    actions: {
      version: 1,
      module: "./site-actions.js",
      bridge: "./bridge/action-bridge.html",
      agentTools: o.agentTools,
    },
  };
}

function json(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/**
 * Add a toolbox agent for each website tool an agent lists, as build_network.mjs does
 * (addToolboxAgents): {"name": n, "toolbox": n} at the end, in the order first listed.
 *
 * :param config: The network object, as written in the .hocon.
 * :param agentTools: The manifest's actions.agentTools.
 * :return: A copy with the toolbox agents.
 */
export function withToolboxAgents(config, agentTools) {
  const defined = new Set(config.tools.map((t) => t.name));
  const added = [];
  for (const agent of config.tools) {
    for (const tool of agent.tools || []) {
      if (typeof tool !== "string" || /^https?:\/\//i.test(tool) || tool.startsWith("/")) continue;
      if (defined.has(tool) || added.includes(tool)) continue;
      if (tool.startsWith("website_") && agentTools.includes(tool.slice("website_".length))) {
        added.push(tool);
      }
    }
  }
  const result = structuredClone(config);
  for (const name of added) {
    result.tools.push({ name, toolbox: name });
  }
  return result;
}

/**
 * Write every public agent file for one site.
 *
 * :param config: The network object.
 * :param manifest: The manifest from buildManifest.
 * :param o: {hasBridgeModule}
 * :return: A Map from the site-relative path to the file text.
 */
export function agentFiles(config, manifest, o = {}) {
  const name = manifest.networks[0].name;
  const files = new Map();
  // JSON is valid HOCON, and the runtime's parser reads it back to the same object.
  files.set(`${name}.hocon`, json(config));
  files.set(`${name}.network.json`, json(withToolboxAgents(config, manifest.actions.agentTools)));
  files.set("agent-manifest.json", json(manifest));
  files.set("links.json", json({ version: 1, networks: { [name]: {} } }));
  files.set("agent-mcp.json", json(manifest.agent_mcp));
  files.set(`.well-known/${PROTOCOL}.json`, json(manifest.linking));
  files.set(`.well-known/${PROTOCOL}-agent.json`, json(manifest.agent_mcp));
  const bridgeActions = { version: 1 };
  if (o.hasBridgeModule !== false) {
    bridgeActions.module = "./bridge-actions.js";
  }
  files.set("bridge/agent-manifest.json", json({ networks: [{ name }], actions: bridgeActions }));
  files.set("bridge/action-bridge.html", ACTION_BRIDGE_HTML);
  files.set("_headers", headersFile(name, o.extraCors || []));
  return files;
}

/**
 * The _headers file for Netlify and Cloudflare Pages: CORS on the public agent files, the
 * sandbox worker's CSP, and no framing limits on bridge/ (callers load it in a frame).
 */
export function headersFile(name, extraCors = []) {
  const cors = [
    "/agent-manifest.json",
    `/${name}.network.json`,
    "/links.json",
    "/agent-mcp.json",
    `/.well-known/${PROTOCOL}.json`,
    `/.well-known/${PROTOCOL}-agent.json`,
    ...extraCors,
  ];
  const lines = [];
  for (const p of cors) {
    lines.push(p, "  Access-Control-Allow-Origin: *");
  }
  lines.push(
    "/runtime/sandbox-worker.js",
    "  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
  );
  return `${lines.join("\n")}\n`;
}
