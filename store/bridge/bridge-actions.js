// The read this store shares with other agent sites, through its action bridge. The build
// names this file in bridge/agent-manifest.json. When another site's assistant calls this
// store's network, the bridge loads it in a hidden frame on the store's origin, which has
// no page.
//
// It returns only the product list the store's public page shows, so every site may call
// it ("*"). The store shares no write: an order is placed through the store's own tools,
// after the visitor confirms a quote.
import { CATALOG_READ, readCatalog } from "../catalog-read.js";

export function registerActions(actions) {
  actions.register({
    ...CATALOG_READ,
    availability: "bridge",
    callerOrigins: ["*"],
    execute: () => readCatalog(new URL("../products.json", import.meta.url)),
  });
}
