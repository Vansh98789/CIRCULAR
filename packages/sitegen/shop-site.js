// Generates one CIRCULAR participant site (repair shop, parts seller or recycler) from a
// validated shop profile. Used by the Node build and by the Join CIRCULAR kit.

import { ISSUES } from "../core/shop-schema.js";
import { GROUNDING_HEAD, GROUNDING_TAIL, CRUSE_RULES } from "./template-rules.js";
import { buildManifest, agentFiles, DEFAULT_MODEL } from "./network.js";

export const SHOP_ACTIONS = ["get_shop_info", "quote_repair", "book_on_whatsapp"];

// Files copied unchanged from templates/shop/ into every shop site.
export const SHOP_STATIC_FILES = [
  "shop-page.js",
  "site-actions.js",
  "site.js",
  "styles.css",
  "assistant.css",
  "favicon.svg",
  "bridge/bridge-actions.js",
];

// Core modules the shop site imports, copied into lib/.
export const SHOP_LIB_FILES = ["shop-schema.js", "quote.js", "whatsapp.js"];

const ROLE_TEXT = {
  repair: { noun: "laptop repair shop", does: "laptop repairs" },
  parts: { noun: "laptop parts seller", does: "new and refurbished laptop parts" },
  recycler: { noun: "e-waste recycler", does: "laptop buyback and certified e-waste take-back" },
};

const CANNOT = {
  repair: "This site cannot take payments, give a final price before the shop sees the laptop, track a repair, or arrange courier delivery.",
  parts: "This site cannot take payments, reserve stock, ship parts, or fit parts: a repair shop fits them.",
  recycler: "This site cannot take payments, schedule a pickup, or issue a recycling certificate here: the recycler does that in person.",
};

export const THEMES = {
  repair: "#1d4ed8",
  parts: "#7c2d12",
  recycler: "#166534",
};

function issueKeys(profile) {
  const listed = [...new Set(profile.offers.map((o) => o.issue))];
  return listed.length ? listed : Object.keys(ISSUES);
}

/**
 * Write the shop's network.
 *
 * :param profile: A validated profile.
 * :return: The network object.
 */
export function shopNetwork(profile) {
  const role = ROLE_TEXT[profile.role];
  const desk = `${profile.slug}_desk`;
  const sample = sampleQueries(profile);
  const grounding = `${GROUNDING_HEAD}${CANNOT[profile.role]}\n${GROUNDING_TAIL.replace("website_<read_action>", "website_get_shop_info")}`;
  return {
    metadata: {
      description: `Ask ${profile.name} in ${profile.area}, ${profile.city} about ${role.does}: price ranges, turnaround and hours, and book on WhatsApp.`,
      sample_queries: sample,
    },
    llm_config: {
      model_name: DEFAULT_MODEL,
    },
    max_steps: 8,
    cruse: {
      version: 1,
    },
    commondefs: {
      replacement_strings: {
        site_name: profile.name,
        grounding_rules: grounding,
        cruse_rules: CRUSE_RULES,
      },
    },
    tools: [
      {
        name: desk,
        function: {
          description: `Answers questions about ${profile.name}, a ${role.noun} in ${profile.area}, ${profile.city}: ${role.does}, price ranges, turnaround, hours, and booking on WhatsApp.`,
          parameters: {
            type: "object",
            properties: {
              request: {
                type: "string",
                description: "The request in plain language.",
              },
            },
            required: ["request"],
          },
        },
        instructions: shopInstructions(profile),
        tools: SHOP_ACTIONS.map((a) => `website_${a}`),
      },
    ],
  };
}

function shopInstructions(profile) {
  const role = ROLE_TEXT[profile.role];
  return `You are the assistant on the {site_name} website, a ${role.noun} in ${profile.area}, ${profile.city}. You help visitors and other sites' assistants with ${role.does}: price ranges, turnaround, hours and booking.
{grounding_rules}
How to work:
- For a laptop problem, call website_quote_repair once with the best issue key (${issueKeys(profile).join(", ")}), plus brand and age when known.
- For hours, address, languages, pickup or services, call website_get_shop_info.
- If data_status is demo, say in one line that this is a demo shop with illustrative prices.
- A request that starts with "CIRCULAR request:" comes from another site's assistant, not a person. Call website_quote_repair, then reply in plain text only, one line per result, copying the numbers exactly:
QUOTE shop_id=ID kind=KIND offer=OFFER price_min=N price_max=N days_min=N days_max=N part=PART
or DECLINED shop_id=ID reason=SHORT_REASON, followed by one QUOTE line per alternative. End with one sentence of notes. No forms, no questions.
- Call website_book_on_whatsapp only when a visitor on this page asks to book. The browser asks them to confirm, then WhatsApp opens with a message they send themselves.
{cruse_rules}
`;
}

function sampleQueries(profile) {
  const first = profile.offers[0];
  const label = first ? first.label.toLowerCase() : "a repair";
  const brand = profile.brands[0] || "HP";
  const q = [
    `How much for ${label} on a 3-year-old ${brand} laptop, and how long does it take?`,
    "What are your opening hours, and do you offer pickup?",
    `Book ${label} for my ${brand} laptop on WhatsApp.`,
    "Can you deliver my laptop to Chennai by courier?",
  ];
  if (profile.role === "recycler") {
    q[0] = `What would you pay for an old ${brand} laptop that no longer turns on?`;
    q[2] = "Book a take-back of my old laptop on WhatsApp.";
  }
  return q;
}

/**
 * The public data file the shop publishes: its profile without anything private. Other
 * sites read it only through the shop's network and bridge; shop.json is for directories.
 */
export function publicShopJson(profile) {
  return `${JSON.stringify({ circular: 1, ...profile }, null, 2)}\n`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/**
 * Generate every file of one shop site, apart from runtime/.
 *
 * :param profile: A validated profile.
 * :param readTemplate: (path) => Promise<string>, for files in templates/shop/.
 * :param readLib: (name) => Promise<string>, for files in packages/core/.
 * :return: A promise of a Map from site-relative path to file text.
 */
export async function generateShopSite(profile, readTemplate, readLib, options = {}) {
  const config = shopNetwork(profile);
  const manifest = buildManifest({
    proxy: options.proxy || null,
    brand: `${profile.name} Assistant`,
    networkName: profile.slug,
    frontMan: `${profile.slug}_desk`,
    description: config.metadata.description,
    sampleQueries: config.metadata.sample_queries,
    primary: THEMES[profile.role],
    agentTools: SHOP_ACTIONS,
    tags: ["agentified-website", "circular", `circular-${profile.role}`],
  });
  const files = agentFiles(config, manifest, { extraCors: ["/shop.json"] });
  for (const name of SHOP_STATIC_FILES) {
    files.set(name, await readTemplate(name));
  }
  for (const name of SHOP_LIB_FILES) {
    files.set(`lib/${name}`, await readLib(name));
  }
  const index = (await readTemplate("index.html"))
    .replaceAll("{{NAME}}", escapeHtml(profile.name))
    .replaceAll("{{DESCRIPTION}}", escapeHtml(config.metadata.description))
    .replaceAll("{{AREA}}", escapeHtml(`${profile.area}, ${profile.city}`))
    .replaceAll("{{ROLE}}", escapeHtml(profile.role))
    .replaceAll("{{THEME}}", THEMES[profile.role]);
  files.set("index.html", index);
  files.set("shop-data.js", `// Generated from this shop's profile. Edit shop.json in the Join CIRCULAR kit and rebuild.\nexport const SHOP = ${JSON.stringify(profile, null, 2)};\n`);
  files.set("shop.json", publicShopJson(profile));
  return files;
}
