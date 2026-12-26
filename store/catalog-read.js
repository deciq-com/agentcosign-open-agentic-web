// The store's range as its page shows it, read by agents: the same products.json the page
// lists. The page's own action (site-actions.js) and the read other agent sites call
// (bridge/bridge-actions.js) share this definition, so the network's instructions fit both.

export const CATALOG_READ = {
  name: "get_store_catalog",
  description: "Read the store's whole range as its page lists it: each dock's product id, title, price in US cents and its four specs (host port, video outputs, displays at 4K 60 Hz, power delivery in watts). A spec the store has not filled in is null: say it is not listed, never guess it. All products are fictional test data. Changes nothing.",
  effect: "read",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
};

/**
 * Read the product list the store's page shows.
 *
 * :param url: The store's products.json.
 * :return: A promise of the products, or the reason they could not be read.
 */
export async function readCatalog(url) {
  const response = await fetch(url);
  if (!response.ok) return { ok: false, reason: "The store could not load its products. Try again later." };
  const { products } = await response.json();
  return { ok: true, products, note: "Prices are in US cents. A null spec is not listed by the store." };
}
