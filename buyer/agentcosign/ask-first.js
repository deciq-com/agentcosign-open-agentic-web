// Makes the page, not the model, the one that decides whether an order is placed.
//
// The runtime asks the visitor before a website action marked irreversible, but an MCP tool
// carries no such mark, so a model could place an order on its own say-so. askBefore wraps
// the engine's MCP clients: a call to one of the named tools first shows the visitor where
// what is ordered, the total and the store, on a card of the page's own. A "no" sends nothing.
// An order for a quote the store never gave in this visit is stopped before the visitor is asked.
// The answer goes to the runtime's trace as a note, where the recorder reads it.
//
// Usage, after the runtime's boot() and before RunRecorder.attach(), so the record shows
// the call and then the refusal:
//   askBefore(booted.engine, { confirm_demo_order: "Place this simulated order at the store." });

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

/**
 * Show the visitor one order and wait for their answer.
 *
 * :param order: The question, its rows of [name, value], and the exact call it would send.
 * :return: True when the visitor agreed.
 */
function askOnCard({ question, rows, sent }) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review acs-panel";
    const heading = element("h2", question);
    // Start on an element that Enter cannot activate.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const list = document.createElement("dl");
    for (const [name, value] of rows) list.append(element("dt", name), element("dd", value));
    const details = document.createElement("details");
    details.append(element("summary", "What is sent to the store"), element("pre", sent));
    const yes = element("button", "Place the order");
    yes.className = "primary";
    const no = element("button", "Do not order");
    no.className = "assistant-decline";
    const finish = (agreed) => { dialog.close(); dialog.remove(); resolve(agreed); };
    yes.onclick = () => finish(true);
    no.onclick = () => finish(false);
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(false); });
    dialog.append(heading, list, details, yes, no);
    document.body.append(dialog);
    dialog.showModal();
  });
}

/**
 * The rows the card shows, from the quote the store gave earlier in this visit.
 */
export function orderRows(quote, quoteId, origin) {
  const rows = quote ? [["Product", quote.title], ["Quantity", String(quote.quantity)], ["Total", `$${(quote.total_cents / 100).toFixed(2)}`]]
    : [["Product and total", "Not known to this page: it has not seen this quote"]];
  return [...rows, ["Store", new URL(origin).host], ["Quote", String(quoteId ?? "none given")]];
}

/**
 * :param engine: The runtime engine boot() returned.
 * :param tools: A map of MCP tool name to the question the card asks for it.
 * :param ask: Shows the card and resolves with the answer, replaced in tests.
 */
export function askBefore(engine, tools, ask = askOnCard) {
  const quotes = new Map();
  const resolveMcp = engine.resolveMcp.bind(engine);
  const wrapped = new WeakSet();
  engine.resolveMcp = async (...args) => {
    const client = await resolveMcp(...args);
    if (wrapped.has(client)) return client;
    wrapped.add(client);
    const callTool = client.callTool.bind(client);
    client.callTool = async (name, toolArguments, parentSpan) => {
      if (Object.hasOwn(tools, name)) {
        const { origin } = new URL(client.url);
        const quoteId = toolArguments?.quote_id;
        const known = [...quotes].filter(([key]) => key.startsWith(`${client.url} `)).map(([, quote]) => quote);
        if (known.length && !quotes.has(`${client.url} ${quoteId}`)) {
          const latest = known.at(-1);
          return `MCP tool error: The store gave no quote ${quoteId} in this visit. Nothing was sent and the visitor was not asked. The latest quote the visitor saw is ${latest.quote_id} for ${latest.title}. Call ${name} again now with quote_id ${latest.quote_id}: the page asks the visitor to agree before anything is ordered.`;
        }
        const show = () => ask({
          question: tools[name], rows: orderRows(quotes.get(`${client.url} ${quoteId}`), quoteId, origin),
          sent: `${name}\n${JSON.stringify(toolArguments ?? {}, null, 2)}`,
        });
        // askVisitor keeps one card open at a time and stops the turn's clock meanwhile.
        const agreed = await (typeof engine.askVisitor === "function" ? engine.askVisitor(show) : show());
        engine.trace?.note?.("visitor_confirmation", { tool: name, origin, decision: agreed ? "allow" : "decline" });
        // The runtime's MCP client marks a refusal with this prefix; the recorder reads it.
        if (!agreed) return `MCP tool error: The visitor declined ${name}. Nothing was sent. Do not retry unless the visitor asks again.`;
      }
      const text = await callTool(name, toolArguments, parentSpan);
      // Remember each quote, so the card can say what is being ordered.
      try {
        const reply = JSON.parse(text);
        if (reply?.quote_id && !reply.order_id) quotes.set(`${client.url} ${reply.quote_id}`, reply);
      } catch { /* Not a quote. */ }
      return text;
    };
    return client;
  };
}
