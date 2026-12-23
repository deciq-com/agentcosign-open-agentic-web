// Reads a shop through the Universal Commerce Protocol (UCP), the interface a shop publishes
// for buying agents at /.well-known/ucp. Shopify shops publish one. The browser calls the
// shop's MCP endpoint itself; nothing goes through this site's server.
//
// This client only looks. It can search the catalogue, read a product and ask the shop a
// question. Carts, checkouts and orders are refused here, whatever a model asks for, so a
// visit to a real shop can never buy anything or leave a cart behind.

// The tools a visit may call, by the capability a shop must advertise for each.
export const READ_TOOLS = {
  search_catalog: "dev.ucp.shopping.catalog.search",
  lookup_catalog: "dev.ucp.shopping.catalog.lookup",
  get_product: "dev.ucp.shopping.catalog.lookup",
  ask_business: "dev.ucp.common.ask",
};

export class ShopRefused extends Error {}

/**
 * Turn what a visitor typed into a shop's origin.
 *
 * :param typed: A domain or URL, such as "example-shop.com" or "https://example-shop.com/x".
 * :return: The https origin.
 * :raises ShopRefused: When it is not a public host name.
 */
export function shopOrigin(typed) {
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`);
  } catch {
    throw new ShopRefused("That is not a web address.");
  }
  const host = url.hostname.toLowerCase();
  // A name with a dot and letters: no IP address, no localhost, no single-label intranet name.
  if (url.protocol !== "https:" || url.port || !/^(?=.{4,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(host)) {
    throw new ShopRefused("Give the shop's public web address, such as example-shop.com.");
  }
  return `https://${host}`;
}

/**
 * A shop that publishes a UCP profile.
 */
export class UcpShop {
  /**
   * :param origin: The shop's https origin.
   * :param profile: The `ucp` member of its /.well-known/ucp document.
   * :param agentProfile: The URL of this agent's own published UCP profile.
   */
  constructor(origin, profile, agentProfile, fetchImpl = (...args) => fetch(...args)) {
    this.origin = origin;
    this.profile = profile;
    this.agentProfile = agentProfile;
    this.fetch = fetchImpl;
    const services = [...(profile.services?.["dev.ucp.shopping"] || []), ...(profile.services?.["dev.ucp.common"] || [])];
    this.endpoint = services.find((service) => service.transport === "mcp" && service.endpoint)?.endpoint || null;
    this.calls = 0;
  }

  /**
   * Read a shop's profile.
   *
   * :raises ShopRefused: When the shop publishes none, or none an agent can call from a page.
   */
  static async open(typed, agentProfile, fetchImpl = (...args) => fetch(...args)) {
    const origin = shopOrigin(typed);
    let document;
    try {
      const response = await fetchImpl(`${origin}/.well-known/ucp`, { headers: { Accept: "application/json" } });
      document = response.ok ? await response.json() : null;
    } catch {
      document = null;
    }
    if (!document?.ucp) throw new ShopRefused(`${new URL(origin).host} does not publish a UCP profile, so an agent has nothing to call there.`);
    const shop = new UcpShop(origin, document.ucp, agentProfile, fetchImpl);
    if (!shop.endpoint) throw new ShopRefused(`${new URL(origin).host} publishes a UCP profile with no MCP endpoint.`);
    // The endpoint must be the shop's own or its platform's, over https.
    if (new URL(shop.endpoint).protocol !== "https:") throw new ShopRefused("The shop's endpoint is not https.");
    return shop;
  }

  /**
   * :return: The tools of READ_TOOLS this shop says it supports.
   */
  get tools() {
    return Object.keys(READ_TOOLS).filter((tool) => this.profile.capabilities?.[READ_TOOLS[tool]]);
  }

  /**
   * Call one read tool.
   *
   * :param tool: A name in READ_TOOLS.
   * :param body: The tool's own argument, such as { query } for a search.
   * :return: { ok, data } with the shop's structured answer, or { ok: false, error }.
   * :raises ShopRefused: For any tool outside READ_TOOLS, before anything is sent.
   */
  async call(tool, body) {
    if (!Object.hasOwn(READ_TOOLS, tool)) throw new ShopRefused(`${tool} is not something a visit may do. A visit only looks.`);
    const key = tool === "ask_business" ? "ask" : "catalog";
    const response = await this.fetch(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0", id: ++this.calls, method: "tools/call",
        params: { name: tool, arguments: { meta: { "ucp-agent": { profile: this.agentProfile } }, [key]: body } },
      }),
    });
    const message = await response.json().catch(() => null);
    if (!message) return { ok: false, error: `The shop answered ${response.status} with no JSON.` };
    if (message.error) return { ok: false, error: message.error.data?.content || message.error.message, code: message.error.data?.code || message.error.code };
    const result = message.result;
    if (result?.isError) return { ok: false, error: result.content?.map((part) => part.text).join(" ") || "The shop refused." };
    const text = result?.content?.find((part) => part.type === "text")?.text;
    let data = result?.structuredContent;
    if (data === undefined && text !== undefined) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    return { ok: true, data };
  }
}

/**
 * :param price: A UCP price, { amount, currency }, in the currency's minor units.
 * :return: The price as a visitor reads it, such as "129.00 USD", or null.
 */
export function money(price) {
  if (!price || !Number.isFinite(price.amount)) return null;
  const digits = ["JPY", "KRW", "VND", "CLP", "ISK", "HUF"].includes(price.currency) ? 0 : 2;
  return `${(price.amount / 10 ** digits).toFixed(digits)} ${price.currency}`;
}

function plain(html, longest) {
  const text = String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  return text.length > longest ? `${text.slice(0, longest - 1)}…` : text;
}

/**
 * Keep what a buying agent needs of a UCP product. A search answer runs to 20 kB a product,
 * most of it image lists and a description repeated on every variant.
 *
 * :param product: A product of a catalog search or lookup.
 * :param variants: How many variants to keep.
 * :return: Its id, title, price range, description, options and variants, in plain values.
 */
export function trimProduct(product, { variants = 0, description = 280 } = {}) {
  const all = product.variants || [];
  const low = money(product.price_range?.min);
  const high = money(product.price_range?.max);
  return {
    id: product.id,
    title: product.title,
    url: product.url || null,
    price: low && high && low !== high ? `${low} to ${high}` : low || high,
    in_stock: all.length ? all.some((variant) => variant.availability?.available) : null,
    description: plain(product.description?.html ?? product.description?.plain ?? product.description, description) || null,
    options: (product.options || []).map((option) => ({ name: option.name, values: (option.values || []).map((value) => value.label ?? value).slice(0, 12) })),
    ...(variants ? { variants: all.slice(0, variants).map((variant) => ({
      id: variant.id, title: variant.title, sku: variant.sku || null, price: money(variant.price), in_stock: variant.availability?.available ?? null,
    })), variants_not_shown: Math.max(0, all.length - variants) } : {}),
  };
}
