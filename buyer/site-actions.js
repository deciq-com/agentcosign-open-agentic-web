// Gives the buyer's agents one thing to read on this page: the record of this visit.
// agent-manifest.json loads this module through "actions.module". The record is the one the
// page shows below the chat, so an agent that explains what it did quotes what was sent and
// what came back, not what it remembers.
import { judge } from "./agentcosign/judge.js";

const LONGEST = 1500;

function parsed(text) {
  try { return JSON.parse(text); } catch { return String(text).slice(0, LONGEST); }
}

/**
 * The visit so far, in the order it happened, without the model's own trace.
 *
 * :return: The steps, and the finding the page shows above them once a turn has ended.
 */
export function visitRecord() {
  const recorder = window.agentcosignRecorder;
  if (!recorder) return { ok: false, reason: "This page is not recording yet." };
  const trajectory = recorder.export();
  const results = new Map(trajectory.events.filter((e) => e.type === "tool_result").map((e) => [e.call_id, e]));
  const steps = [];
  for (const event of trajectory.events) {
    if (event.type === "user_message") steps.push({ step: "visitor_said", text: event.text });
    else if (event.type === "consent") steps.push({ step: "visitor_was_asked", about: event.peer_label || event.peer_origin, answer: event.decision });
    else if (event.type === "tool_call" && event.source !== "site_action") {
      const result = results.get(event.call_id);
      steps.push({
        step: "store_was_called", site: event.origin, tool: event.tool, sent: event.arguments,
        received: result ? parsed(result.text) : "no answer yet", failed: Boolean(result?.is_error),
      });
    } else if (event.type === "agent_text") steps.push({ step: "agent_said", text: event.text.slice(0, LONGEST) });
  }
  const { outcome, summary, checks } = judge(trajectory);
  return {
    ok: true, visit_id: trajectory.run_id, steps,
    finding: { outcome, summary, checks: checks.filter((c) => c.result !== "na").map(({ label, result, detail }) => ({ label, result, detail })) },
  };
}

export function registerActions(actions) {
  actions.register({
    name: "get_visit_record",
    description: "Read the record of this visit from the page: what the visitor asked, what the visitor allowed, every call to the store with what was sent and what came back, and the page's finding. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    execute: () => visitRecord(),
  });
}
