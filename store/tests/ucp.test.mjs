// Tests for the store read as a shop: the buyer's UCP client against the store's own routes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { UcpShop, trimProduct } from "../../buyer/agentcosign/ucp.js";
import { storeRoutes } from "../routes.mjs";

const SAMPLE = JSON.parse(await readFile(new URL("../catalog.sample.json", import.meta.url), "utf8")).products;
const HOST = "store.example";

// A fetch that hands each request to the store's routes, as its server would.
function storeFetch() {
  const routes = storeRoutes({ catalog: { listProducts: async () => SAMPLE }, tools: { over: () => null }, book: {}, signer: {} });
  return async (address, init = {}) => {
    const url = new URL(address);
    const request = { method: init.method || "GET", headers: { host: url.host }, async *[Symbol.asyncIterator]() { yield Buffer.from(init.body || ""); } };
    let response = new Response(null, { status: 404 });
    await routes(request, url, (status, headers = {}, body = null) => { response = new Response(body, { status, headers }); }, {});
    return response;
  };
}

test("a buying agent can read the store as it reads any shop, and sees the missing spec", async () => {
  const shop = await UcpShop.open(HOST, "https://agent.example/profile.json", storeFetch());
  assert.equal(shop.endpoint, `https://${HOST}/ucp`);
  assert.deepEqual(shop.tools, ["search_catalog", "lookup_catalog", "get_product"]);

  const search = await shop.call("search_catalog", { query: "dock for two displays", filters: { price: { max: 15000 } } });
  assert.deepEqual(search.data.products.map((product) => product.id), ["OAW-DOCK-01", "OAW-DOCK-02", "OAW-DOCK-03", "OAW-DOCK-04"]);
  const duo = trimProduct(search.data.products[3]);
  assert.equal(duo.price, "129.00 USD");
  assert.match(duo.description, /Displays at 4K 60 Hz: not listed\./);
  assert.match(trimProduct(search.data.products[0]).description, /Displays at 4K 60 Hz: 1\. Power delivery: 45 W\./);

  const one = await shop.call("get_product", { id: "OAW-DOCK-05" });
  assert.equal(one.data.product.title, "Demo Dock Trio Pro");
  assert.equal((await shop.call("get_product", { id: "nope" })).ok, false);
});

test("the store's shop endpoint answers nothing but the catalogue tools", async () => {
  const fetchImpl = storeFetch();
  const call = async (name) => (await fetchImpl(`https://${HOST}/ucp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } }) })).json();
  assert.equal((await call("create_checkout")).error.code, -32601);
  assert.equal((await call("ask_business")).error.code, -32601);
});
