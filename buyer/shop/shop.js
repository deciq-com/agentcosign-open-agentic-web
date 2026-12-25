// Boots the shop visitor: the runtime, the recorder, and the report the shop's owner reads.
import { RunRecorder } from "../agentcosign/recorder.js";
import { ReplayView } from "../agentcosign/replay-view.js";
import { visit } from "./site-actions.js";

const TOOL_WORDS = { search_catalog: "Searched for", get_product: "Read the product", ask_business: "Asked" };

// When the site funds the model and the visitor has no setup of their own, point the runtime
// at the site's relay. The placeholder stands where a key would: the relay holds the real one.
async function modelOptions() {
  const { loadTabByokSetup } = await import("../runtime/byok.js");
  if (loadTabByokSetup().key) return {};
  const config = await fetch("/site-config.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!config?.funded) return {};
  return { byokKey: "site-funded", router: new URL(config.model_relay, location.origin).href, model: config.model };
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(pillWords, tone, title, quote) {
  const item = element("div");
  const state = element("span", "state");
  state.append(element("span", `pill ${tone}`, pillWords));
  const main = element("span", "main");
  main.append(element("b", "", title));
  if (quote) main.append(element("blockquote", "", quote));
  item.append(state, main);
  return item;
}

const status = document.querySelector("#send-status");
const button = document.querySelector("#send-button");
const report = document.querySelector("#report");
let running = false;

function drawReport() {
  if (!visit.shop) return;
  report.hidden = false;
  document.querySelector("#report-shop").textContent = new URL(visit.shop.origin).host;
  document.querySelector("#report-state").textContent = running ? "The agent is still there" : `${visit.calls.length} ${visit.calls.length === 1 ? "call" : "calls"} to the shop`;
  // Only an answer to a question is the shop's own words; after a search they are the agent's.
  const gaps = visit.gaps.map((gap) => row("Could not say", "warn", gap.needed,
    gap.asked_with === "ask_shop" && gap.shop_said ? `The shop said: “${gap.shop_said}”`
      : gap.asked_with === "get_shop_product" ? "The product's listing does not say." : "No product the shop returned fit this."));
  if (!gaps.length) {
    const none = element("div");
    none.append(element("span", "main none", running ? "Nothing yet." : "Nothing: the shop answered everything this visit asked."));
    gaps.push(none);
  }
  document.querySelector("#gaps").replaceChildren(...gaps);
  document.querySelector("#calls").replaceChildren(...visit.calls.map((call) => {
    const [words, tone] = call.answered === null ? ["Waiting", "neutral"] : !call.answered ? ["Refused", "fail"]
      : call.found === 0 ? ["Found nothing", "warn"] : call.found ? [`${call.found} found`, "pass"] : ["Answered", "pass"];
    return row(words, tone, `${TOOL_WORDS[call.tool] || call.tool}: ${call.asked}`);
  }));
}
visit.addEventListener("change", drawReport);

// The demo store answers as a shop does, so a visitor with no shop in mind has one to send
// the agent to. Offered only when the store has a public address a visit can call.
const EXAMPLE_NEED = "A dock for a USB-C laptop that runs two 4K 60 Hz displays at once, under 150 dollars.";
fetch("/demo-links.json").then((response) => (response.ok ? response.json() : null)).then((links) => {
  if (!links?.store?.startsWith("https://")) return;
  document.querySelector("#use-example").addEventListener("click", () => {
    document.querySelector("#shop").value = new URL(links.store).host;
    document.querySelector("#need").value = EXAMPLE_NEED;
    document.querySelector("#send-button").focus();
  });
  document.querySelector("#example").hidden = false;
}).catch(() => {});

const siteBase = new URL("./", import.meta.url).href;
try {
  const { boot } = await import("../runtime/index.js");
  const booted = await boot("#agent-app", {
    originUrl: siteBase,
    sandboxWorkerUrl: new URL("../runtime/sandbox-worker.js", siteBase).href,
    ...(await modelOptions()),
  });
  const recorder = RunRecorder.attach(booted.engine);
  window.agentcosignRecorder = recorder;
  const needsKey = !booted.engine.byokKey || booted.engine.byokKey === "demo";
  status.textContent = needsKey ? "The agent needs your AI provider key. Add it in AI model settings below." : "Ready. This site pays for the model.";
  button.disabled = needsKey;

  const view = new ReplayView(document.querySelector("#run-view"));
  recorder.addEventListener("event", () => {
    running = recorder.running;
    document.querySelector("#run-section").hidden = false;
    view.show(recorder.export(), { running, judged: false });
    button.disabled = running;
    if (!running) status.textContent = "The visit is over. Nothing was bought.";
    drawReport();
  });

  document.querySelector("#send").addEventListener("submit", (event) => {
    event.preventDefault();
    const shop = document.querySelector("#shop").value.trim();
    const need = document.querySelector("#need").value.trim();
    if (!shop || !need || recorder.running) return;
    const input = document.querySelector("#ns-input");
    input.value = `Visit ${shop} for a shopper who wants: ${need}`;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector("#ns-send").click();
    status.textContent = "The agent is at the shop…";
    button.disabled = true;
  });
} catch (error) {
  status.textContent = "The agent could not load.";
  console.error("Shop visitor startup failed", error);
}
