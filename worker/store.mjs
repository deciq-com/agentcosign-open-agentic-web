// The demo store on Cloudflare Workers.

import { keptSigner } from "../server/receipt-signer.mjs";
import { COLLECTION, ShopifyCatalog } from "../store/catalog.mjs";
import { storeRoutes } from "../store/routes.mjs";
import seedVisits from "../store/seed-visits.json";
import { StoreTools, TOOL_DEFINITIONS } from "../store/tools.mjs";
import { VisitBook } from "../store/visits.mjs";
import { Site as BaseSite, StoredMap, worker } from "./site.mjs";

export class Site extends BaseSite {
  constructor(ctx, env) {
    super(ctx, env);
    const { kv, sql } = ctx.storage;
    const signer = keptSigner(kv.get("receipt-key"), (pem) => kv.put("receipt-key", pem));
    const catalog = new ShopifyCatalog({
      domain: env.SHOPIFY_DOMAIN, clientId: env.SHOPIFY_CLIENT_ID, clientSecret: env.SHOPIFY_CLIENT_SECRET,
      apiVersion: env.SHOPIFY_API_VERSION, collection: COLLECTION,
    });
    const tools = new StoreTools(catalog, undefined, signer, { quotes: new StoredMap(sql, "quotes"), orders: new StoredMap(sql, "orders") });

    sql.exec("CREATE TABLE IF NOT EXISTS visits (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, visit TEXT NOT NULL)");
    const add = (visit) => sql.exec("INSERT INTO visits (id, visit) VALUES (?, ?)", visit.visit_id, JSON.stringify(visit));
    // The runs visitors shared on the store's first host, brought along once.
    if (!kv.get("seeded")) {
      for (const visit of seedVisits) add(visit);
      kv.put("seeded", true);
    }
    const state = {
      served: new StoredMap(sql, "served"),
      loadVisits: () => [...sql.exec("SELECT visit FROM visits ORDER BY seq")].map((row) => JSON.parse(row.visit)),
      saveVisit(visit, keptIds) {
        add(visit);
        const kept = new Set(keptIds);
        for (const { id } of [...sql.exec("SELECT id FROM visits")]) if (!kept.has(id)) sql.exec("DELETE FROM visits WHERE id = ?", id);
      },
    };
    // Every kept run is held in memory, and a Durable Object has 128 MB.
    const book = new VisitBook({ toolNames: TOOL_DEFINITIONS.map((tool) => tool.name), keep: 100, state });
    this.routes = storeRoutes({ catalog, tools, book, signer });
  }
}

export default worker;
