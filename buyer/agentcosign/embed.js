// One line adds a visit record to any page on the nsdeploy browser runtime:
//
//   <script type="module" src="https://<where these files are served>/agentcosign/embed.js"></script>
//
// It waits for the runtime to boot, records what the agent does from then on, and adds a
// button that opens the record: every step, with what was sent and what came back. A page
// that would rather use a button of its own marks it data-agentcosign-open (and, inside it,
// an element marked data-agentcosign-count for the number of steps); this file then adds none. The
// visitor can save the record, or share it with the sites the agent called, if they accept
// shared visits. Everything sits in a shadow root, so the page's styles and this one's do
// not reach each other. Nothing leaves the browser unless the visitor shares or saves.
import { RunRecorder } from "./recorder.js";
import { ReplayView } from "./replay-view.js";
import { forStore, shareWith, storeOrigins } from "./share.js";

const BASE = new URL("./", import.meta.url);

// The runtime puts its engine here when boot() ends.
async function engine(waitMs = 120_000) {
  for (let waited = 0; waited < waitMs; waited += 200) {
    if (window.__nsweb?.engine) return window.__nsweb.engine;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return null;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const STYLE = `
  :host { all: initial; }
  .open { position: fixed; left: 16px; bottom: 16px; z-index: 2147483000; }
  .count { color: var(--muted); font-weight: 400; }
  dialog { width: min(720px, 100vw); max-width: 100vw; height: 100dvh; max-height: 100dvh; margin: 0 0 0 auto; padding: 0; border: 0; border-left: 1px solid var(--border); background: var(--bg); }
  dialog::backdrop { background: rgba(26, 26, 26, 0.42); }
  .bar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 12px 16px; background: var(--bg); border-bottom: 1px solid var(--border); }
  .bar h1 { flex: 1 1 auto; }
  .body { padding: 16px; display: grid; gap: 16px; }
  .status:empty { display: none; }
  [hidden] { display: none !important; }
`;

const found = await engine();
// A page that records for itself already has a recorder; leave it alone.
if (found && !window.agentcosignRecorder) {
  const recorder = RunRecorder.attach(found);
  window.agentcosignRecorder = recorder;

  const fonts = element("link");
  fonts.rel = "stylesheet";
  fonts.href = new URL("fonts.css", BASE).href;
  document.head.append(fonts);

  const host = element("div");
  host.id = "agentcosign-embed";
  const root = host.attachShadow({ mode: "open" });
  const sheet = element("link");
  sheet.rel = "stylesheet";
  sheet.href = new URL("replay.css", BASE).href;
  const frame = element("div", "acs");
  frame.hidden = true;
  // Show nothing until the styles are in, so the button never flashes unstyled.
  sheet.addEventListener("load", () => { frame.hidden = false; });
  root.append(sheet, element("style", "", STYLE), frame);

  const open = element("button", "open");
  const count = element("span", "count");
  open.append("Visit record ", count);
  const dialog = element("dialog", "acs-panel");
  const bar = element("div", "bar");
  const save = element("button", "", "Save");
  const share = element("button", "", "Share with the sites it called");
  const close = element("button", "primary", "Close");
  bar.append(element("h1", "", "What the agent did"), share, save, close);
  const status = element("p", "status");
  status.setAttribute("role", "status");
  const view = element("div");
  view.id = "visit";
  const body = element("div", "body");
  body.append(element("p", "muted", "Recorded in your browser as it happens. Nothing is sent anywhere unless you share or save it."), status, view);
  dialog.append(bar, body);
  // The page's own button, if it has one, in place of this one.
  const own = document.querySelector("[data-agentcosign-open]");
  const ownCount = own?.querySelector("[data-agentcosign-count]");
  frame.append(...(own ? [dialog] : [open, dialog]));
  // A page keeps its own button hidden until this file is there to answer it.
  if (own) own.hidden = false;
  document.body.append(host);

  const replay = new ReplayView(view);
  const draw = () => {
    const trajectory = recorder.export();
    const steps = trajectory.events.filter((event) => event.type !== "tool_result").length;
    count.textContent = steps ? `· ${steps} ${steps === 1 ? "step" : "steps"}` : "· nothing yet";
    if (ownCount) ownCount.textContent = steps ? `· ${steps}` : "";
    share.hidden = !storeOrigins(trajectory).length;
    share.disabled = recorder.running;
    if (dialog.open) replay.show(trajectory, { running: recorder.running, judged: false });
  };
  recorder.addEventListener("event", draw);
  draw();

  (own || open).addEventListener("click", () => { dialog.showModal(); draw(); });
  close.addEventListener("click", () => dialog.close());
  // A link to a step cannot reach into a shadow root by its hash; scroll to the step here.
  view.addEventListener("click", (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link) return;
    event.preventDefault();
    root.getElementById(link.getAttribute("href").slice(1))?.scrollIntoView({ block: "center" });
  });
  save.addEventListener("click", () => {
    const trajectory = recorder.export();
    const link = element("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(trajectory, null, 2)], { type: "application/json" }));
    link.download = `visit-${trajectory.run_id}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  });
  share.addEventListener("click", async () => {
    share.disabled = true;
    status.textContent = "Sharing…";
    const lines = [];
    for (const origin of storeOrigins(recorder.export())) lines.push(await shareWith(origin, forStore(recorder.export(), origin)));
    status.replaceChildren(...lines);
    share.disabled = recorder.running;
  });
}
