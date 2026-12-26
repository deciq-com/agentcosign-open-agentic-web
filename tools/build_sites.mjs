// Builds both sites for one pair of origins: copies the runtime in, fills the store's origin
// into the network sources and manifests, and runs the vendored network build for each site.
// The store also gets a copy of the replay view, to show the runs visitors share with it.
//
// Usage:
//   node tools/build_sites.mjs [--store-origin http://127.0.0.1:8801] [--buyer-origin http://localhost:8802]
//
// The buyer's network names the store's network URL, and each manifest lists the store's
// origin as an allowed peer, so the sites must be rebuilt when the store's address changes.
// Everything this writes is generated and ignored by git, except the preload block in each
// page that boots the runtime: that block is the same for every pair of origins.

import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DRAFT } from "../store/catalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = path.join(ROOT, "vendor", "agentify-website");
const SITES = [
  { folder: "store", network: "dock_store" },
  { folder: "buyer", network: "buyer_desk" },
];

function originOption(name, fallback) {
  const at = process.argv.indexOf(name);
  const origin = (at >= 0 ? process.argv[at + 1] : fallback).replace(/\/$/, "");
  if (new URL(origin).origin !== origin) {
    console.error(`${name} must be an origin such as https://store.example, not ${origin}`);
    process.exit(1);
  }
  return origin;
}
const storeOrigin = originOption("--store-origin", "http://127.0.0.1:8801");
const buyerOrigin = originOption("--buyer-origin", "http://localhost:8802");

// STORE_BASE is where the store's network and tools are read from: its origin, or a try-out below it.
async function fill(template, out, storeBase, edit = (text) => text) {
  const text = await readFile(template, "utf8");
  await writeFile(out, edit(text.replaceAll("{{STORE_ORIGIN}}", storeOrigin).replaceAll("{{STORE_BASE}}", storeBase)));
}

// A store try-out shares no read: its folder has no runtime for a bridge page, and the read
// would list the store's real specs, not the value being tried.
const withoutSharedRead = {
  hocon: (text) => text.replace(/^.*website_get_store_catalog.*\n/gm, ""),
  manifest: (text) => {
    const manifest = JSON.parse(text);
    delete manifest.actions;
    delete manifest.effects.read;
    return JSON.stringify(manifest, null, 2) + "\n";
  },
};

async function buildNetwork(site, out, network, storeBase) {
  const edits = site.endsWith(`${path.sep}store`) && out !== site ? withoutSharedRead : {};
  await fill(path.join(site, `${network}.hocon.template`), path.join(out, `${network}.hocon`), storeBase, edits.hocon);
  await fill(path.join(site, "agent-manifest.template.json"), path.join(out, "agent-manifest.json"), storeBase, edits.manifest);
  execFileSync(process.execPath, [
    path.join(VENDOR, "scripts", "build_network.mjs"), path.join(out, `${network}.hocon`),
    "--manifest", path.join(out, "agent-manifest.json"), "--runtime", path.join(site, "runtime"),
  ], { stdio: "inherit" });
}

for (const { folder, network } of SITES) {
  const site = path.join(ROOT, folder);
  await rm(path.join(site, "runtime"), { recursive: true, force: true });
  await cp(path.join(VENDOR, "runtime"), path.join(site, "runtime"), { recursive: true });
  await buildNetwork(site, site, network, storeOrigin);
  // The same network once per value a merchant can try for the missing spec.
  await rm(path.join(site, "try"), { recursive: true, force: true });
  for (const value of DRAFT.values) {
    const out = path.join(site, "try", String(value));
    await mkdir(out, { recursive: true });
    await cp(path.join(site, "links.json"), path.join(out, "links.json"));
    if (folder === "buyer") await writeFile(path.join(out, "site-actions.js"), 'export { registerActions } from "../../site-actions.js";\n');
    await buildNetwork(site, out, network, `${storeOrigin}/try/${value}`);
  }
  // Each page's guide links to the other site.
  await writeFile(path.join(site, "demo-links.json"), JSON.stringify({ store: storeOrigin, buyer: buyerOrigin }) + "\n");
}
// The shop visitor is a third network, served from the buyer site's /shop/ folder.
execFileSync(process.execPath, [
  path.join(VENDOR, "scripts", "build_network.mjs"), path.join(ROOT, "buyer", "shop", "shop_visit.hocon"),
  "--manifest", path.join(ROOT, "buyer", "shop", "agent-manifest.json"), "--runtime", path.join(ROOT, "buyer", "runtime"),
], { stdio: "inherit" });
const replayCopy = path.join(ROOT, "store", "agentcosign");
// A page's scripts import one another six levels deep, and a browser finds each level only
// after it has read the one above. Listing them in the page lets it fetch them all at once.
// What the runtime itself imports on demand stays on demand: its model runner is 370 kB and
// is not needed until the first message.
async function moduleGraph(entry, seen = new Set()) {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const text = await readFile(entry, "utf8");
  const imports = entry.includes(`${path.sep}runtime${path.sep}`)
    ? /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.m?js)["']/g : /(?:\bfrom|\bimport)\s*\(?\s*["'](\.{1,2}\/[^"']+\.m?js)["']/g;
  for (const [, to] of text.matchAll(imports)) {
    await moduleGraph(path.resolve(path.dirname(entry), to), seen);
  }
  return seen;
}
async function writePreloads(page) {
  const file = path.join(ROOT, page);
  const html = await readFile(file, "utf8");
  const block = /( *)<!-- preload: written by tools\/build_sites\.mjs -->[\s\S]*?<!-- \/preload -->/;
  const indent = html.match(block)?.[1];
  if (indent === undefined) throw new Error(`${page} has no preload block`);
  const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(([, src]) => path.resolve(path.dirname(file), src));
  const modules = new Set();
  for (const entry of entries) await moduleGraph(entry, modules);
  const links = [...modules].filter((module) => !entries.includes(module))
    .map((module) => path.relative(path.dirname(file), module).split(path.sep).join("/")).sort()
    .map((href) => `${indent}<link rel="modulepreload" href="${href}">`);
  await writeFile(file, html.replace(block, [`${indent}<!-- preload: written by tools/build_sites.mjs -->`, ...links, `${indent}<!-- /preload -->`].join("\n")));
}

await rm(replayCopy, { recursive: true, force: true });
for (const file of ["receipt.js", "judge.js", "replay-view.js", "replay.css", "skin.css", "fonts.css", "fonts", "ask-first.js"]) {
  await cp(path.join(ROOT, "buyer", "agentcosign", file), path.join(replayCopy, file), { recursive: true });
}
for (const page of ["store/index.html", "buyer/index.html", "buyer/shop/index.html"]) await writePreloads(page);
console.log(`Built both sites for the store at ${storeOrigin} and the buyer at ${buyerOrigin}.`);
