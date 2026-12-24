# AgentCosign recorder and replay

Files that record what an agent network did in a page and show it afterwards. They work
with the nsdeploy browser runtime and do not edit it.

## Add it to a page in one line

```html
<script type="module" src="https://agentcosign-buyer.first-call.workers.dev/agentcosign/embed.js"></script>
```

Put the line after the script that boots the runtime, or serve this folder yourself and point
the line at your copy. `embed.js` waits for the runtime, records from then on, and adds a
"Visit record" button that opens every step the agent took: what the visitor asked, what the
visitor allowed, each call to another site and each action on the page itself, with what was
sent and what came back. The visitor can save the record, and share it with any site the agent
called that accepts shared visits. The record stays in the browser otherwise. The panel lives
in a shadow root, so its styles and the page's do not touch.

To open the panel from a button of your own, mark it `data-agentcosign-open hidden`; the file
shows it once it has loaded and adds no button itself. An element inside it marked
`data-agentcosign-count` gets the number of steps.

[First Call](https://first-call.first-call.workers.dev), a separate site with its own agent
network, uses it this way.

- `recorder.js`: `RunRecorder.attach(engine, { task })` wraps the engine's turn, consent and
  MCP entry points and the page's `fetch`. It records each visitor message, each consent
  decision, each published file read from another site, each MCP tool list, every tool call
  with its full arguments and full result, and each answer. It fires an `event` after each
  one. It also wraps the runtime's website actions, so what the agent does on the page itself
  is kept as a `tool_call` to the page's own origin, marked `source: "site_action"`. `running` is true while a visitor message has no answer yet. `export()` returns the
  trajectory document, with the runtime's own trace beside it.
- `judge.js`: `judge(trajectory)` reads a trajectory and returns the outcome, the step where
  the run stopped, and five shopping checks plus an evidence check for explicit English order claims. It knows the demo store's tools by name:
  `check_compatibility`, `prepare_order` and `confirm_demo_order`.
- `replay-view.js`: `new ReplayView(element).show(trajectory, { running })` renders a run into
  any element: the verdict, the checks and every step. While a turn is running it shows the
  steps so far and holds back the verdict. `replay.css` styles it under the class `acs-replay`.
- `embed.js`: the one-line install above. `share.js` holds what it and the buyer page use to
  send a visit to a store. `skin.css` and `fonts.css` are the look; every rule and colour is
  under the class `acs`.
- `replay.html`, `replay.js`: a static page that shows saved runs with that view. It lists the
  runs in `../runs/index.json` and opens a run file from disk.

The buyer page (`../site.js`) shows the view below the chat and redraws it on each recorder
event, so a visitor sees the run as it happens without saving a file. Its share button sends
each store the run called, if it announces `/.well-known/agentcosign.json`, that store's part
of the trajectory: the visitor's and agent's words and that store's events, without
`runtime_trace`.

The store imports `judge.js` to judge shared runs itself, and its build copies `judge.js`,
`replay-view.js` and `replay.css` to show them, so these files must not depend on the page.

## The trajectory

A JSON document with `format: "agentcosign-tool-trajectory/1"`, `run_id`, `started_at`,
`page_origin`, `network`, `model`, `task`, `events` and `runtime_trace`. Each event has `seq`,
`at` and a `type`:

| `type` | Fields |
| --- | --- |
| `user_message` | `text` |
| `consent` | `kind`, `phase`, `peer_label`, `peer_origin`, `request_text`, `decision` |
| `capability_discovery` | `source: "published_file"` with `url`, `status`, `body`; or `source: "mcp"` with `url`, `tools` |
| `tool_call` | `call_id`, `url`, `origin`, `tool`, `arguments`, `trace_span` |
| `tool_result` | `call_id`, `tool`, `is_error`, `text`, and `transport_error` when the call never reached the tool |
| `confirmation` | `tool`, `origin`, `decision`: the visitor's answer on the page's own card before an order (`ask-first.js`) |
| `skipped_call` | `target`, `reason`: a call the runtime's limits stopped before anything was sent |
| `agent_text` | `text` |
| `turn_error` | `message` |

A run file holds what the visitor typed and what other sites returned. The recorder never sees
the model key: the runtime keeps it out of its trace, and the recorder reads no settings.

## Tests

```shell
node --test "buyer/agentcosign/tests/*.test.mjs"
```
