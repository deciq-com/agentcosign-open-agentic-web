// Runs a site on Cloudflare Workers. Cloudflare serves the site's files; every other path
// goes to one Durable Object per site, so counts, quotes and shared runs are kept in one
// place and survive restarts.

import { ModelRelay } from "../server/model_relay.mjs";
import { siteRoutes } from "../server/site_routes.mjs";

/**
 * A table with the part of Map's interface the site's code uses. Values are kept as JSON.
 */
export class StoredMap {
  constructor(sql, table) {
    this.sql = sql;
    this.table = table;
    sql.exec(`CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  }

  get size() { return this.sql.exec(`SELECT COUNT(*) AS n FROM ${this.table}`).one().n; }

  get(key) {
    const [row] = this.sql.exec(`SELECT value FROM ${this.table} WHERE key = ?`, String(key));
    return row && JSON.parse(row.value);
  }

  has(key) { return this.get(key) !== undefined; }

  set(key, value) {
    this.sql.exec(`INSERT OR REPLACE INTO ${this.table} (key, value) VALUES (?, ?)`, String(key), JSON.stringify(value));
    return this;
  }
}

/**
 * The Durable Object behind one site. A site with its own paths passes them as `routes`.
 */
export class Site {
  constructor(ctx, env) {
    const { kv } = ctx.storage;
    this.relay = new ModelRelay({
      upstream: env.MODEL_RELAY_UPSTREAM, key: env.MODEL_RELAY_KEY, model: env.MODEL_RELAY_MODEL,
      dailyLimit: Number(env.MODEL_RELAY_DAILY_LIMIT),
      fallbackModel: env.MODEL_RELAY_FALLBACK_MODEL || "", slowMs: Number(env.MODEL_RELAY_SLOW_MS || 8000),
    }, undefined, undefined, { load: () => kv.get("relay-day"), save: (day) => kv.put("relay-day", day) });
    this.routes = null;
  }

  async fetch(webRequest) {
    const url = new URL(webRequest.url);
    // The shape the routes read, as on Node. Cloudflare sets the address, not the visitor.
    const request = {
      method: webRequest.method,
      headers: { ...Object.fromEntries(webRequest.headers), host: url.host, "x-forwarded-for": webRequest.headers.get("cf-connecting-ip") || "" },
      async *[Symbol.asyncIterator]() { if (webRequest.body) yield* webRequest.body; },
    };
    let response = null;
    const send = (status, headers = {}, body = null) => {
      response = new Response(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
    };
    const sendStream = (reply) => send(reply.status, reply.headers, reply.stream);
    try {
      if (this.routes && await this.routes(request, url, send, {})) return response;
      if (await siteRoutes(request, url, send, this.relay, sendStream)) return response;
    } catch (error) {
      console.error(`${webRequest.method} ${url.pathname} failed: ${error.message}`);
      return new Response(null, { status: 500 });
    }
    return new Response(null, { status: 404 });
  }
}

// Reached only when no file matches the path.
export const worker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/") && request.method === "GET") return env.ASSETS.fetch(new URL(`${url.pathname}index.html`, url));
    return env.SITE.getByName("site").fetch(request);
  },
};
