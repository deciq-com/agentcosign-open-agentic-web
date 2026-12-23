// The answers both sites share, whichever host runs them: a small public config for the page,
// the health check, and the site-funded model relay at POST /llm/v1/chat/completions.

const JSON_TYPE = "application/json; charset=utf-8";

export async function readBody(request, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error("body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * The visitor's address, for rate limits.
 *
 * Behind the CDN, the proxy passes on the CDN's X-Forwarded-For, whose last entry is the
 * address the CDN saw; earlier entries come from the client and can be anything. Without a
 * CDN the proxy sets the header to the one address it saw.
 */
export function clientAddress(request) {
  const forwarded = String(request.headers["x-forwarded-for"] || "").split(",").map((part) => part.trim()).filter(Boolean);
  return forwarded.at(-1) || request.socket.remoteAddress || "";
}

/**
 * Answer one of the shared paths.
 *
 * :param request: method, headers (lower-case names) and the body as an async iterable.
 * :param send: (status, headers, body) sends a whole answer.
 * :param relay: The site's ModelRelay.
 * :param sendStream: Sends a relay reply whose body is a stream.
 * :return: True when it answered.
 */
export async function siteRoutes(request, url, send, relay, sendStream) {
  if (url.pathname === "/site-config.json" && request.method === "GET") {
    // What the page needs to know to offer the site-funded model.
    const config = relay.funded ? { funded: true, model_relay: "/llm/v1", model: relay.model } : { funded: false };
    return send(200, { "Content-Type": JSON_TYPE }, JSON.stringify(config)), true;
  }
  // For an uptime monitor: 200 while a visitor can use the site-funded model, else 503.
  if (url.pathname === "/health" && request.method === "GET") {
    const health = await relay.health();
    return send(health.ok ? 200 : 503, { "Content-Type": JSON_TYPE }, JSON.stringify(health)), true;
  }
  // The runtime's settings panel asks the router which models it has.
  if (url.pathname === "/llm/v1/models" && request.method === "GET") {
    const models = relay.funded ? [{ id: relay.model, object: "model" }] : [];
    return send(200, { "Content-Type": JSON_TYPE }, JSON.stringify({ object: "list", data: models })), true;
  }
  if (url.pathname === "/llm/v1/chat/completions") {
    if (request.method !== "POST") return send(405, { Allow: "POST" }), true;
    // Same-origin pages only: the relay sends no CORS headers, and a browser on another
    // origin names itself here.
    const origin = request.headers.origin;
    if (origin && new URL(origin).host !== request.headers.host) return send(403), true;
    let body;
    try { body = await readBody(request); } catch { return send(413), true; }
    const reply = await relay.handle(body, clientAddress(request));
    if (reply.stream) await sendStream(reply);
    else send(reply.status, reply.headers, reply.body);
    return true;
  }
  return false;
}
