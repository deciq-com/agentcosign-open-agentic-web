// Serves the demo store: its site files, an MCP server at POST /mcp, and the product list
// the store page shows.
//
// Usage:
//   node store/server.mjs [--port 8801] [--host 127.0.0.1] [--no-cors] [--log requests.jsonl]
//        [--catalog <file.json> | --store-prefix STORE1]
//        [--relay-upstream <url>] [--relay-key-env <NAME>] [--relay-model <model>]
//        [--visits-dir <folder>]
//
// Products come from a Shopify store's Admin API, read on every tool call. The server reads
// <PREFIX>_DOMAIN, <PREFIX>_CLIENT_ID, <PREFIX>_CLIENT_SECRET and SHOPIFY_API_VERSION from the
// environment (default prefix SHOPIFY); pass them with node --env-file. --catalog reads the
// products from a JSON file instead, such as store/catalog.sample.json.
//
// The public agent files and /mcp send CORS headers, so a browser on another origin can
// read the store's network and call its tools. --no-cors leaves those headers off /mcp,
// to check what a caller sees when a store forgets them.
//
// A visitor on another site can share their agent's run with the store at POST /agent-visits,
// announced in /.well-known/agentcosign.json. The store cosigns it against the answers it
// served (visits.mjs) and lists shared runs at /agent-visits.json for its page. --visits-dir
// keeps both on disk; without it they are lost on restart.

import { realpathSync, mkdirSync } from "node:fs";
import { receiptSigner } from "../server/receipt-signer.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { option, relayFromEnvironment, startSite } from "../server/site_server.mjs";
import { COLLECTION, FileCatalog, ShopifyCatalog } from "./catalog.mjs";
import { storeRoutes } from "./routes.mjs";
import { StoreTools, TOOL_DEFINITIONS } from "./tools.mjs";
import { VisitBook } from "./visits.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

// Files another agent site reads to run this store's network.
const PUBLIC_FILES = new Set([
  "/agent-manifest.json",
  "/dock_store.network.json",
  "/links.json",
  "/agent-mcp.json",
  "/.well-known/nsdeploy.json",
  "/.well-known/nsdeploy-agent.json",
]);

const mcpCors = !process.argv.includes("--no-cors");
const catalogFile = option("--catalog", "");
const prefix = option("--store-prefix", "SHOPIFY");

function shopifyCatalog() {
  const config = {
    domain: process.env[`${prefix}_DOMAIN`],
    clientId: process.env[`${prefix}_CLIENT_ID`],
    clientSecret: process.env[`${prefix}_CLIENT_SECRET`],
    apiVersion: process.env.SHOPIFY_API_VERSION,
    collection: COLLECTION,
  };
  const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
  if (missing.length) {
    console.error(`Missing Shopify settings: ${missing.join(", ")}. Set them in the environment or pass --catalog <file>.`);
    process.exit(1);
  }
  return new ShopifyCatalog(config);
}

const catalog = catalogFile ? new FileCatalog(catalogFile) : shopifyCatalog();
const stateDir = option("--visits-dir", "");
if (stateDir) {
  mkdirSync(stateDir, { recursive: true });
  for (const root of [ROOT, path.resolve(ROOT, "../buyer")]) {
    const dir = realpathSync(stateDir);
    if (dir === root || dir.startsWith(root + path.sep)) throw new Error("Use a private directory outside both sites for store state.");
  }
}
const signer = receiptSigner(stateDir);
const tools = new StoreTools(catalog, undefined, signer);
const book = new VisitBook({ dataDir: stateDir, toolNames: TOOL_DEFINITIONS.map((tool) => tool.name) });

startSite({
  root: ROOT, port: Number(option("--port", "8801")), name: `Demo dock store (catalog: ${catalogFile ? `file ${catalogFile}` : `Shopify collection ${COLLECTION}`})`,
  publicFiles: PUBLIC_FILES, relay: relayFromEnvironment(), routes: storeRoutes({ catalog, tools, book, signer, mcpCors }),
});
