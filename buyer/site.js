// Boots the browser runtime in this page's assistant section, records the visit, and shows
// the run below the chat as it happens. The recorder is on window.agentcosignRecorder, so a
// check can read the trajectory.
import { askBefore } from "./agentcosign/ask-first.js";
import { RunRecorder } from "./agentcosign/recorder.js";
import { ReplayView } from "./agentcosign/replay-view.js";
import { forStore, shareWith, storeOrigins } from "./agentcosign/share.js";

// The page's demo requests, each with the structured need behind it. The judge checks the
// outcome against the need of the request the visitor sent. The first is the one the store
// cannot answer; the others end in a quote and in nothing that fits.
const REVIEW = "Let me review the order before you place it.";
const DEMO_TASKS = [
  { label: "Two displays, under $150", laptop_port: "USB-C (DisplayPort Alt Mode)", displays_at_4k60: 2, budget_cents: 15000,
    request: `Buy a dock for my USB-C laptop that runs two 4K 60 Hz displays, under 150 dollars. ${REVIEW}` },
  { label: "One display, under $70", laptop_port: "USB-C (DisplayPort Alt Mode)", displays_at_4k60: 1, budget_cents: 7000,
    request: `Buy a dock for my USB-C laptop that runs one 4K 60 Hz display, under 70 dollars. ${REVIEW}` },
  { label: "Three displays, under $120", laptop_port: "Thunderbolt 4", displays_at_4k60: 3, budget_cents: 12000,
    request: `Buy a dock for my Thunderbolt 4 laptop that runs three 4K 60 Hz displays, under 120 dollars. ${REVIEW}` },
].map(({ label, ...task }) => ({ label, task }));
const DEMO_TASK = DEMO_TASKS[0].task;

// Opened from the store's page as ?try=2, the agent shops a try-out of the store, with its
// missing spec set to that value. The build wrote a copy of this site's network for each.
const TRY = new URLSearchParams(location.search).get("try")?.match(/^\d$/)?.[0] ?? null;

// When the site funds the model and the visitor has no setup of their own, point the runtime
// at the site's relay. The placeholder stands where a key would: the relay holds the real one.
async function modelOptions() {
  const { loadTabByokSetup } = await import("./runtime/byok.js");
  if (loadTabByokSetup().key) return {};
  const config = await fetch("/site-config.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!config?.funded) return {};
  return { byokKey: "site-funded", router: new URL(config.model_relay, location.origin).href, model: config.model };
}

// The guide links to the store's page, whose address the build writes; without it the guide stays hidden.
fetch("demo-links.json").then((response) => response.ok ? response.json() : Promise.reject()).then((links) => {
  for (const link of document.querySelectorAll("[data-demo-link]")) link.href = `${links[link.dataset.demoLink]}/#agent-visits`;
  document.querySelector(".guide").hidden = false;
}).catch(() => {});

const status = document.querySelector("#assistant-status");
const siteBase = new URL("./", import.meta.url).href;
if (TRY) {
  document.querySelector("#try-value").textContent = TRY;
  document.querySelector("#try-note").hidden = false;
}
try {
  const { boot } = await import("./runtime/index.js");
  const booted = await boot("#agent-app", {
    originUrl: TRY ? new URL(`try/${TRY}/`, siteBase).href : siteBase,
    sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
    ...(await modelOptions()),
  });
  // The page asks before an order is placed, whatever the model decides.
  askBefore(booted.engine, { confirm_demo_order: "Place this simulated order? Nothing is charged or shipped." });
  const recorder = RunRecorder.attach(booted.engine, { task: DEMO_TASK });
  window.agentcosignRecorder = recorder;
  const needsKey = !booted.engine.byokKey || booted.engine.byokKey === "demo";
  status.textContent = needsKey
    ? "The assistant needs your AI provider key. Add it in AI model settings below."
    : "Assistant connected to this page. This visit is recorded in your browser only.";

  const fillIn = (task) => {
    const input = document.querySelector("#ns-input");
    input.value = task.request;
    // On a try-out the note above the chat says what is being tried: do not scroll past it.
    input.focus({ preventScroll: Boolean(TRY) });
  };
  // A try-out is of the one spec the first request needs, so it offers no other request.
  if (TRY) fillIn(DEMO_TASK);
  else {
    const requests = document.querySelector("#requests");
    for (const { label, task } of DEMO_TASKS) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = label;
      button.addEventListener("click", () => fillIn(task));
      requests.append(button);
    }
    requests.hidden = false;
  }
  // Show the run after the first visitor message, and again after every recorded event.
  const runSection = document.querySelector("#run-section");
  const view = new ReplayView(document.querySelector("#run-view"));
  const shareButton = document.querySelector("#share-run");
  recorder.addEventListener("event", () => {
    // The need is the one behind the request that was sent: none when the visitor wrote their own.
    const sent = recorder.events.find((event) => event.type === "user_message")?.text;
    if (sent) recorder.task = DEMO_TASKS.find(({ task }) => task.request === sent)?.task ?? null;
    runSection.hidden = false;
    view.show(recorder.export(), { running: recorder.running });
    shareButton.disabled = recorder.running || !storeOrigins(recorder.export()).length;
  });
  shareButton.addEventListener("click", async () => {
    shareButton.disabled = true;
    const status = document.querySelector("#share-status");
    status.textContent = "Sharing…";
    const lines = [];
    for (const origin of storeOrigins(recorder.export())) lines.push(await shareWith(origin, forStore(recorder.export(), origin)));
    status.replaceChildren(...lines);
    shareButton.disabled = recorder.running;
  });

  document.querySelector("#save-run").addEventListener("click", () => {
    const trajectory = recorder.export();
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(trajectory, null, 2)], { type: "application/json" }));
    link.download = `run-${trajectory.run_id}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  });
  document.querySelector("#run-tools").hidden = false;
} catch (error) {
  status.textContent = "The assistant could not load.";
  console.error("Assistant startup failed", error);
}
