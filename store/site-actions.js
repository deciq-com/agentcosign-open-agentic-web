// The store page's own read of its range. agent-manifest.json loads this module through
// "actions.module"; bridge/bridge-actions.js shares the same read with other agent sites.
import { CATALOG_READ, readCatalog } from "./catalog-read.js";

export function registerActions(actions) {
  actions.register({ ...CATALOG_READ, execute: () => readCatalog(new URL("./products.json", import.meta.url)) });
}
