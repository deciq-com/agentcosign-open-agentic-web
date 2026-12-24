// Makes the page, not the model, the one that decides whether an order is placed.
//
// The runtime asks the visitor before a website action marked irreversible, but an MCP tool
// carries no such mark, so a model could place an order on its own say-so. askBefore wraps
// the engine's MCP clients: a call to one of the named tools first shows the visitor where
// it goes and what it sends, on the runtime's own confirmation card. A "no" sends nothing.
//
// Usage, after the runtime's boot() and before RunRecorder.attach(), so the record shows
// the call and then the refusal:
//   askBefore(booted.engine, { confirm_demo_order: "Place this simulated order at the store." });

/**
 * :param engine: The runtime engine boot() returned.
 * :param tools: A map of MCP tool name to the sentence the card shows for it.
 */
export function askBefore(engine, tools) {
  const resolveMcp = engine.resolveMcp.bind(engine);
  const wrapped = new WeakSet();
  engine.resolveMcp = async (...args) => {
    const client = await resolveMcp(...args);
    if (wrapped.has(client)) return client;
    wrapped.add(client);
    const callTool = client.callTool.bind(client);
    client.callTool = async (name, toolArguments, parentSpan) => {
      if (Object.hasOwn(tools, name)) {
        const items = [{
          action: name, description: tools[name], origin: new URL(client.url).origin,
          effect: "irreversible", arguments: toolArguments ?? {},
        }];
        const ask = () => engine.onActionConfirm(items);
        // askVisitor keeps one card open at a time and stops the turn's clock meanwhile.
        const agreed = await (typeof engine.askVisitor === "function" ? engine.askVisitor(ask) : ask());
        // The runtime's MCP client marks a refusal with this prefix; the recorder reads it.
        if (!agreed) return `MCP tool error: The visitor declined ${name}. Nothing was sent. Do not retry unless the visitor asks again.`;
      }
      return callTool(name, toolArguments, parentSpan);
    };
    return client;
  };
}
