// Boots the browser runtime in this page's assistant section, records the visit, and shows
// the run below the chat as it happens. The recorder is on window.agentcosignRecorder, so a
// check can read the trajectory.
import { askBefore } from "./agentcosign/ask-first.js";
import { RunRecorder } from "./agentcosign/recorder.js";
import { ReplayView } from "./agentcosign/replay-view.js";
import { forStore, shareWith, storeOrigins } from "./agentcosign/share.js";

// The structured need behind the page's demo request. The judge checks the outcome against it.
const DEMO_TASK = {
  request: "Buy a dock for my USB-C laptop that runs two 4K 60 Hz displays, under 150 dollars. Let me review the order before you place it.",
  laptop_port: "USB-C (DisplayPort Alt Mode)",
  displays_at_4k60: 2,
  budget_cents: 15000,
};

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
  askBefore(booted.engine, { confirm_demo_order: "Place this simulated order at the store. Nothing is charged or shipped." });
  const recorder = RunRecorder.attach(booted.engine, { task: DEMO_TASK });
  window.agentcosignRecorder = recorder;
  const needsKey = !booted.engine.byokKey || booted.engine.byokKey === "demo";
  status.textContent = needsKey
    ? "The assistant needs your AI provider key. Add it in AI model settings below."
    : "Assistant connected to this page. This visit is recorded in your browser only.";

  const fillIn = () => {
    const input = document.querySelector("#ns-input");
    input.value = DEMO_TASK.request;
    // On a try-out the note above the chat says what is being tried: do not scroll past it.
    input.focus({ preventScroll: Boolean(TRY) });
  };
  document.querySelector("#demo-task").addEventListener("click", fillIn);
  if (TRY) fillIn();
  // Show the run after the first visitor message, and again after every recorded event.
  const runSection = document.querySelector("#run-section");
  const view = new ReplayView(document.querySelector("#run-view"));
  const shareButton = document.querySelector("#share-run");
  recorder.addEventListener("event", () => {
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
