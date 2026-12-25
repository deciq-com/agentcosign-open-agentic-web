// The demo store as a shop any buying agent can read: the profile and the two catalogue tools
// of the Universal Commerce Protocol (UCP), the interface real shops publish at
// /.well-known/ucp. It answers from the same catalog as the store's own tools, so a spec the
// store has not filled in reads "not listed" here too. It only answers: no cart, no checkout.

const VERSION = "2026-08-25";
const SPEC_WORDS = {
  host_port: ["Host port", ""],
  video_outputs: ["Video outputs", ""],
  max_displays_4k60: ["Displays at 4K 60 Hz", ""],
  power_delivery_w: ["Power delivery", " W"],
};

/**
 * :param origin: The store's origin.
 * :return: The document served at /.well-known/ucp.
 */
export function ucpProfile(origin) {
  const entry = (name) => [{ version: VERSION, spec: `https://ucp.dev/${VERSION}/specification/shopping/catalog/`, schema: `https://ucp.dev/${VERSION}/schemas/shopping/${name}.json` }];
  return { ucp: {
    version: VERSION,
    services: { "dev.ucp.shopping": [{ version: VERSION, spec: `https://ucp.dev/${VERSION}/specification/overview/`, transport: "mcp", endpoint: `${origin}/ucp` }] },
    capabilities: { "dev.ucp.shopping.catalog.search": entry("catalog_search"), "dev.ucp.shopping.catalog.lookup": entry("catalog_lookup") },
    payment_handlers: {},
  } };
}

function ucpProduct(product, origin) {
  const price = { amount: product.price_cents, currency: product.currency };
  const specs = Object.entries(SPEC_WORDS).map(([key, [words, unit]]) => `${words}: ${product.specs[key] === null ? "not listed" : `${product.specs[key]}${unit}`}.`);
  return {
    id: product.id, title: product.title, url: `${origin}/#range-heading`,
    price_range: { min: price, max: price },
    description: { plain: `A fictional dock. ${specs.join(" ")}` },
    options: [],
    variants: [{ id: product.id, title: "Default", sku: product.id, price, availability: { available: true } }],
  };
}

/**
 * Answer one UCP tool call.
 *
 * :param catalog: The store's catalog.
 * :param origin: The store's origin.
 * :param name: `search_catalog`, `lookup_catalog` or `get_product`.
 * :param args: The call's arguments, with the tool's own argument under `catalog`.
 * :return: An MCP tool result, or null for any other tool.
 */
export async function ucpCall(catalog, origin, name, args) {
  const asked = args?.catalog || {};
  const answer = (data) => ({ structuredContent: data, content: [{ type: "text", text: JSON.stringify(data) }] });
  const products = async () => (await catalog.listProducts()).map((product) => ucpProduct(product, origin));
  if (name === "search_catalog") {
    // Five docks: a search returns the range, within the price asked for.
    const most = asked.filters?.price?.max;
    return answer({ products: (await products()).filter((product) => !Number.isFinite(most) || product.price_range.min.amount <= most) });
  }
  if (name === "get_product" || name === "lookup_catalog") {
    const ids = [asked.id, ...(asked.ids || [])].filter(Boolean);
    const found = (await products()).filter((product) => ids.includes(product.id));
    if (!found.length) return { isError: true, content: [{ type: "text", text: "The store has no product with that id." }] };
    return answer(name === "get_product" ? { product: found[0] } : { products: found });
  }
  return null;
}
