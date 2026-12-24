// Sends a recorded visit to the sites the agent called, each one its own part and no more.

// Every other origin whose tools this run called.
export function storeOrigins(trajectory) {
  return [...new Set(trajectory.events.filter((e) => e.type === "tool_call" && e.origin && e.origin !== location.origin).map((e) => e.origin))];
}

// What one store is sent: the visitor's and the agent's words, and only the events that
// involved that store. The runtime's model trace stays in the browser.
export function forStore(trajectory, origin) {
  const { runtime_trace, ...rest } = trajectory;
  // A consent names its peer by host alone; other events carry full URLs.
  const host = new URL(origin).host;
  const theirs = (value) => { try { return value === host || new URL(value).origin === origin; } catch { return false; } };
  const calls = new Set(trajectory.events.filter((e) => e.type === "tool_call" && e.origin === origin).map((e) => e.call_id));
  const events = trajectory.events.filter((e) => ["user_message", "agent_text", "turn_error"].includes(e.type)
    || (e.type === "consent" && theirs(e.peer_origin)) || (e.type === "confirmation" && e.origin === origin) || (e.type === "skipped_call" && theirs(e.target)) || (e.type === "capability_discovery" && theirs(e.url))
    || ((e.type === "tool_call" || e.type === "tool_result") && calls.has(e.call_id)));
  return { ...rest, events };
}

// Send the run to one store, if it says where it accepts shared runs, and describe the answer.
export async function shareWith(origin, trajectory) {
  const line = document.createElement("span");
  const host = new URL(origin).host;
  try {
    const info = await fetch(new URL("/.well-known/agentcosign.json", origin)).then((r) => (r.ok ? r.json() : null));
    if (!info?.share_url) {
      line.textContent = `${host} does not accept shared visits. `;
      return line;
    }
    const response = await fetch(new URL(info.share_url, origin), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(trajectory),
    });
    const reply = await response.json().catch(() => ({}));
    if (!response.ok) {
      line.textContent = `${host}: ${reply.error || `HTTP ${response.status}`} `;
      return line;
    }
    const { matched, total, cosigned } = reply.cosign;
    line.textContent = cosigned
      ? `Shared with ${host}. The store found all ${total} of its tool answers in this visit in its own records. `
      : `Shared with ${host}, but the store did not give ${total - matched} of the ${total} tool answers in this visit, so it will not count it. `;
    // Link only to a page on the store's own origin: the reply comes from another site.
    const page = reply.visits_page ? new URL(reply.visits_page, origin) : null;
    if (page?.origin === origin) {
      const link = document.createElement("a");
      link.href = page.href;
      link.textContent = "See it on the store's page";
      line.append(link);
    }
  } catch {
    line.textContent = `Could not reach ${host}. `;
  }
  return line;
}
