// Tests for what the recorder keeps out of an exported run, and for the saved runs.
// Run from the repository root: node --test "buyer/agentcosign/tests/*.test.mjs"
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { withoutCredentials } from "../recorder.js";

test("values under credential-like names are withheld, at any depth", () => {
  const trace = [{
    kind: "remote_call",
    requestPayload: { user_message: { text: "hello" }, sly_data: { http_headers: { "https://x/mcp": { Authorization: "Bearer abc" } } } },
    nested: [{ api_key: "k", "X-Api-Key": "k2", note: "kept" }],
  }];
  assert.deepEqual(withoutCredentials(trace), [{
    kind: "remote_call",
    requestPayload: { user_message: { text: "hello" }, sly_data: "[withheld]" },
    nested: [{ api_key: "[withheld]", "X-Api-Key": "[withheld]", note: "kept" }],
  }]);
});

test("an empty value under such a name stays, and other fields are untouched", () => {
  const event = { kind: "remote_call", requestPayload: { sly_data: {} }, keySource: "local BYOK (not shown)", streamToken: "turn-stream-1", args: { query: "dock" } };
  assert.deepEqual(withoutCredentials(event), event);
});

test("the saved runs hold no key, bearer header or withheld credential", async () => {
  const folder = new URL("../../runs/", import.meta.url);
  const files = (await readdir(folder)).filter((name) => name.endsWith(".json") && name !== "index.json");
  assert.ok(files.length > 0);
  for (const name of files) {
    const text = await readFile(new URL(name, folder), "utf8");
    assert.doesNotMatch(text, /Bearer [A-Za-z0-9]|sk-[A-Za-z0-9-]{12}|otk_[A-Za-z0-9]{8}|shpat_|\[withheld\]/, name);
  }
});

test("an action the agent takes on the page itself is recorded as a call and its result", async () => {
  const { RunRecorder } = await import("../recorder.js");
  globalThis.location = { origin: "https://site.example", href: "https://site.example/" };
  globalThis.window = { fetch: async () => new Response("") };
  const engine = {
    runTurn: async () => ({ text: "done" }),
    requestConsent: async () => true,
    resolveMcp: async () => ({ url: "https://store.example/mcp", listTools: async () => [], callTool: async () => "" }),
    actions: { execute: async (plan) => plan.map(({ entry }) => ({ action: entry.name, status: "succeeded", result: { api_key: "k", placed: true } })) },
  };
  const recorder = RunRecorder.attach(engine);
  await engine.actions.execute([{ entry: { name: "place_preview_call" }, args: { listing: "B" } }], async () => true, "inv-1");
  await assert.rejects(async () => {
    engine.actions.execute = ((wrapped) => wrapped)(engine.actions.execute);
    const failing = { ...engine, actions: { execute: async () => { throw new Error("timed out"); } } };
    const second = RunRecorder.attach(failing);
    await failing.actions.execute([{ entry: { name: "x" }, args: {} }]);
    return second;
  }, /timed out/);
  const [call, result] = recorder.events;
  assert.deepEqual({ type: call.type, tool: call.tool, origin: call.origin, source: call.source, arguments: call.arguments },
    { type: "tool_call", tool: "place_preview_call", origin: "https://site.example", source: "site_action", arguments: { listing: "B" } });
  assert.equal(result.type, "tool_result");
  assert.equal(result.is_error, false);
  assert.deepEqual(JSON.parse(result.text), { action: "place_preview_call", status: "succeeded", result: { api_key: "[withheld]", placed: true } });
});
