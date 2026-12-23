// Tests for the UCP shop client: what it refuses before sending, and what it sends.
import assert from "node:assert/strict";
import test from "node:test";
import { ShopRefused, UcpShop, shopOrigin } from "../ucp.js";

const PROFILE = { ucp: {
  version: "2026-08-25",
  services: { "dev.ucp.shopping": [{ transport: "mcp", endpoint: "https://shop.example/api/ucp/mcp" }] },
  capabilities: { "dev.ucp.shopping.catalog.search": [{}], "dev.ucp.common.ask": [{}], "dev.ucp.shopping.checkout": [{}] },
} };

function fakeShop(answer) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    sent.push({ url, body: init?.body ? JSON.parse(init.body) : null });
    return new Response(JSON.stringify(url.endsWith("/.well-known/ucp") ? PROFILE : answer), { status: 200 });
  };
  return { sent, fetchImpl };
}

test("only a public https host name is accepted as a shop", () => {
  assert.equal(shopOrigin(" Example-Shop.com/products/x "), "https://example-shop.com");
  for (const bad of ["localhost", "http://shop.example", "10.0.0.5", "https://[::1]/", "https://shop.example:8443", "intranet", "not a url"]) {
    assert.throws(() => shopOrigin(bad), ShopRefused, bad);
  }
});

test("a visit can search and ask, and is refused a cart or a checkout before anything is sent", async () => {
  const { sent, fetchImpl } = fakeShop({ jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "{\"products\":[]}" }] } });
  const shop = await UcpShop.open("shop.example", "https://agent.example/profile.json", fetchImpl);
  assert.deepEqual(shop.tools, ["search_catalog", "ask_business"]);
  assert.deepEqual(await shop.call("search_catalog", { query: "dock" }), { ok: true, data: { products: [] } });
  assert.deepEqual(sent[1].body.params, { name: "search_catalog", arguments: {
    meta: { "ucp-agent": { profile: "https://agent.example/profile.json" } }, catalog: { query: "dock" },
  } });
  for (const tool of ["create_cart", "create_checkout", "complete_checkout", "update_cart"]) {
    await assert.rejects(() => shop.call(tool, {}), ShopRefused, tool);
  }
  assert.equal(sent.length, 2);
});

test("a shop's refusal comes back as an error, not as an answer", async () => {
  const { fetchImpl } = fakeShop({ jsonrpc: "2.0", id: 1, error: { code: -32001, message: "UCP discovery failed", data: { code: "profile_unreachable", content: "Unable to fetch agent profile" } } });
  const shop = await UcpShop.open("shop.example", "https://agent.example/profile.json", fetchImpl);
  assert.deepEqual(await shop.call("ask_business", { query: "Do you ship to Canada?" }), { ok: false, error: "Unable to fetch agent profile", code: "profile_unreachable" });
});

test("a site with no UCP profile is not a shop an agent can visit", async () => {
  await assert.rejects(() => UcpShop.open("shop.example", "https://agent.example/p.json", async () => new Response("nope", { status: 404 })), /does not publish a UCP profile/);
});

test("a product is cut down to what a buying agent reads, with prices in major units", async () => {
  const { money, trimProduct } = await import("../ucp.js");
  assert.equal(money({ amount: 12900, currency: "USD" }), "129.00 USD");
  assert.equal(money({ amount: 2500, currency: "JPY" }), "2500 JPY");
  const product = {
    id: "gid://shopify/Product/1", title: "Runner", url: "https://shop.example/products/runner",
    description: { html: "<p>Light &amp; quick.</p>" },
    price_range: { min: { amount: 9000, currency: "USD" }, max: { amount: 11000, currency: "USD" } },
    options: [{ name: "Size", values: [{ label: "8" }, { label: "9" }] }],
    variants: [
      { id: "v1", title: "8", sku: "R-8", price: { amount: 9000, currency: "USD" }, availability: { available: false }, media: [{ url: "x" }] },
      { id: "v2", title: "9", price: { amount: 11000, currency: "USD" }, availability: { available: true } },
    ],
    media: [{ url: "big" }],
  };
  assert.deepEqual(trimProduct(product, { variants: 1 }), {
    id: "gid://shopify/Product/1", title: "Runner", url: "https://shop.example/products/runner", price: "90.00 USD to 110.00 USD",
    in_stock: true, description: "Light & quick.", options: [{ name: "Size", values: ["8", "9"] }],
    variants: [{ id: "v1", title: "8", sku: "R-8", price: "90.00 USD", in_stock: false }], variants_not_shown: 1,
  });
});
