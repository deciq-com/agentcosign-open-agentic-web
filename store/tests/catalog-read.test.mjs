// Tests for the catalog read the store shares with other agent sites. No network is used.
// Run from the repository root: node --test "store/tests/*.test.mjs"
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";
import { registerActions as registerPage } from "../site-actions.js";

function registered(register) {
  const definitions = [];
  register({ register: (definition) => definitions.push(definition) });
  return definitions;
}

test("the bridge shares one read, with every site, under the page action's name and input", () => {
  const [page] = registered(registerPage);
  const bridge = registered(registerBridge);
  assert.equal(bridge.length, 1);
  assert.equal(bridge[0].name, page.name);
  assert.deepEqual(bridge[0].inputSchema, page.inputSchema);
  assert.equal(bridge[0].effect, "read");
  assert.equal(bridge[0].availability, "bridge");
  assert.deepEqual(bridge[0].callerOrigins, ["*"]);
});

test("the manifest and the front agent name the shared read", async () => {
  const [{ name }] = registered(registerBridge);
  const manifest = JSON.parse(await readFile(new URL("../agent-manifest.template.json", import.meta.url), "utf8"));
  assert.deepEqual(manifest.actions.agentTools, [name]);
  const hocon = await readFile(new URL("../dock_store.hocon.template", import.meta.url), "utf8");
  assert.match(hocon, new RegExp(`"website_${name}"`));
});

test("the read returns the products the page lists, and says when it cannot", async (t) => {
  const products = JSON.parse(await readFile(new URL("../catalog.sample.json", import.meta.url), "utf8")).products;
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    asked.push(String(url));
    return new Response(JSON.stringify({ products }), { status: 200 });
  });
  const [bridge] = registered(registerBridge);
  const result = await bridge.execute({});
  assert.equal(result.ok, true);
  assert.deepEqual(result.products, products);
  assert.match(asked[0], /\/store\/products\.json$/);

  globalThis.fetch.mock.mockImplementation(async () => new Response("", { status: 503 }));
  assert.deepEqual(await bridge.execute({}), { ok: false, reason: "The store could not load its products. Try again later." });
});

test("the network publishes what the store cannot do, where every agent's rules come from", async () => {
  const hocon = await readFile(new URL("../dock_store.hocon.template", import.meta.url), "utf8");
  const rules = hocon.match(/"grounding_rules": """([\s\S]*?)"""/)[1];
  assert.match(rules, /cannot take payment, ship anything or change a listing/);
  assert.match(hocon, /^\{grounding_rules\}$/m);
});
