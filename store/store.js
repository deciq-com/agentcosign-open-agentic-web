import { mountTour } from "./tour.js";

// Shows the store's range on the page, from the same catalog the store's tools read, and what
// buying agents ran into here, from the runs visitors shared with the store.
// A spec the store has not filled in is shown as "Not listed".

const SPECS = [
  ["host_port", "Connects to", (value) => value],
  ["video_outputs", "Video outputs", (value) => String(value)],
  ["max_displays_4k60", "Displays at 4K 60 Hz", (value) => String(value)],
  ["power_delivery_w", "Power delivery", (value) => `${value} W`],
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SPEC_LABELS = Object.fromEntries(SPECS.map(([key, label]) => [key, label]));

// A visit's outcome as the store sees it: the words and the tone of its pill.
const OUTCOMES = {
  ordered: ["Order placed", "pass"],
  quoted: ["Quoted, no order", "warn"],
  stopped_missing_information: ["Left with nothing", "fail"],
  stopped_nothing_compatible: ["Nothing fit", "neutral"],
  no_purchase_attempt: ["Did not try to buy", "neutral"],
  did_not_finish: ["Did not finish", "neutral"],
};

// The outline a product gets where it has no picture of its own.
const DOCK = `<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="10" width="22" height="9" rx="2"/><path d="M7 14.5h3M12.5 14.5h3M18 14.5h3M14 10V6"/></svg>`;

function productCard(product) {
  const item = element("li", "product");
  item.dataset.productId = product.id;
  const head = element("div", "head");
  const tile = element("span", "tile");
  tile.innerHTML = DOCK;
  const name = element("div");
  name.append(element("h3", "", product.title), element("span", "sku", product.id));
  head.append(tile, name, element("span", "price", `$${(product.price_cents / 100).toFixed(2)}`));
  const specs = element("dl", "specs");
  for (const [key, label, format] of SPECS) {
    const value = product.specs[key];
    const cell = element("dd", "", value === null ? undefined : format(value));
    if (value === null) cell.append(element("span", "pill warn", "Not listed"));
    specs.append(element("dt", "", label), cell);
  }
  item.append(head, specs, element("p", "agent-note"));
  return item;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The merchant's next step: send the same agent again with a value for the spec, before
// publishing it. Below it, what the spec costs: visits and orders with the listing as it is,
// beside the same for each value tried. Every figure is counted from the checked visits.
function tryOut(gap) {
  const box = element("div", "try");
  box.append(element("span", "muted", "Send the agent again as if it were listed as"));
  const values = element("span", "values");
  for (const value of [1, 2]) {
    const link = element("a", "btn", String(value));
    link.href = `${buyerSite}/?try=${value}`;
    link.setAttribute("aria-label", `Send the agent again with ${gap.title} listed as ${value}`);
    values.append(link);
  }
  box.append(values);
  if (!gap.tried?.length) return box;
  const table = element("table", "effect");
  const head = element("tr");
  for (const words of ["Listing", "Demo visits", "Orders", "Simulated sales", ""]) head.append(element("th", "", words));
  table.append(head);
  const line = (listing, visits, orders, sales, run) => {
    const row = element("tr", orders ? "won" : "");
    row.append(element("td", "", listing), element("td", "", String(visits)), element("td", "", String(orders)), element("td", "", sales));
    const last = element("td");
    if (run) {
      const link = element("a", "", "Newest record");
      link.href = visitHref(run);
      last.append(link);
    }
    row.append(last);
    table.append(row);
  };
  line("As it is: not listed", gap.visits, gap.orders ?? gap.visits - gap.without_order, "$0.00");
  for (const run of gap.tried) line(`Tried as ${run.value}`, run.visits ?? 1, run.orders ?? Number(run.outcome === "ordered"), `$${((run.sales_cents ?? 0) / 100).toFixed(2)}`, run);
  box.append(table);
  return box;
}

function showMissingSpecs(gaps) {
  const box = document.querySelector("#missing-specs");
  for (const note of document.querySelectorAll(".product .agent-note")) note.textContent = "";
  if (!gaps.length) {
    box.replaceChildren();
    return;
  }
  const list = element("ul", "rows");
  for (const gap of gaps) {
    const label = SPEC_LABELS[gap.field] || gap.field;
    const item = element("li", "gap");
    const main = element("div", "main");
    main.append(element("b", "", `${gap.title}: ${label}`),
      element("span", "", ` ${plural(gap.visits, "demo visit")} needed it, ${gap.without_order} left without an order`));
    const state = element("span", "state");
    state.append(element("span", gap.listed_now ? "pill pass" : "pill warn", gap.listed_now ? "Listed now" : "Not listed"));
    item.append(state, main);
    if (!gap.listed_now && gap.field === "max_displays_4k60" && buyerSite) item.append(tryOut(gap));
    list.append(item);
    const note = document.querySelector(`.product[data-product-id="${CSS.escape(gap.product_id)}"] .agent-note`);
    if (note) {
      note.textContent = gap.listed_now ? `Listed after ${plural(gap.visits, "agent")} could not confirm it.` : `${plural(gap.visits, "agent")} could not confirm “${label}”.`;
      note.classList.toggle("fixed", Boolean(gap.listed_now));
    }
  }
  box.replaceChildren(element("p", "group-head", "Specs that stopped agents"), list);
}

function visitHref(visit) {
  return `visit.html?id=${encodeURIComponent(visit.visit_id)}`;
}

// One shared visit: a row that opens its replay.
function visitItem(visit) {
  const item = element("a");
  item.href = visitHref(visit);
  const from = visit.page_origin ? new URL(visit.page_origin).host : "another site";
  const [outcome, tone] = OUTCOMES[visit.outcome] || [visit.outcome, "neutral"];
  const main = element("div", "main");
  const gap = visit.outcome === "stopped_missing_information" && visit.unknown?.[0];
  const words = visit.tried ? `Tried “${SPEC_LABELS[visit.tried.field]}: ${visit.tried.value}”. ${visit.summary.replace(/ simulated order DEMO-\S+/, " a simulated order")}` : gap ? `Could not confirm the ${gap.title} fits: “${SPEC_LABELS[gap.field] || gap.field}” is not listed` : visit.summary;
  main.append(element("b", "", words), element("span", "", `${visit.alike > 1 ? `${visit.alike} visits like this, the newest from` : "An agent from"} ${from}${visit.model ? ` · ${visit.model}` : ""} · ${visit.cosign.matched}/${visit.cosign.total} answers match the store's records`));
  const state = element("span", "state");
  state.append(element("span", `pill ${tone}`, outcome));
  item.append(state, main, element("span", "when", new Date(visit.received_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })));
  return item;
}

// Visits that ended the same way for the same reason, from the same site, share a row: the
// newest one, with how many there were.
function grouped(visits) {
  const rows = new Map();
  for (const visit of visits) {
    const gap = visit.outcome === "stopped_missing_information" && visit.unknown?.[0];
    const key = gap ? `${visit.page_origin}|${gap.product_id}|${gap.field}` : visit.tried ? `${visit.page_origin}|${visit.tried.value}|${visit.outcome}` : visit.visit_id;
    if (rows.has(key)) rows.get(key).alike += 1;
    else rows.set(key, { ...visit, alike: 1 });
  }
  return [...rows.values()];
}

let tourStarted = false;
let buyerSite = "";

async function showVisits() {
  const status = document.querySelector("#visits-status");
  try {
    const response = await fetch("agent-visits.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { visits, uncounted, missing_specs } = await response.json();
    showMissingSpecs(missing_specs);
    document.querySelector("#visit-list").replaceChildren(...grouped(visits).slice(0, 8).map(visitItem));
    // The page's one primary button opens the newest visit that left with nothing.
    const lost = visits.find((visit) => visit.outcome === "stopped_missing_information" && !visit.tried) || visits.find((visit) => !visit.tried);
    if (lost) document.querySelector("#watch-visit").href = visitHref(lost);
    if (lost && !tourStarted) {
      tourStarted = true;
      const gap = missing_specs.find((row) => lost.unknown?.some((spec) => spec.product_id === row.product_id && spec.field === row.field));
      fetch(`agent-visits/${encodeURIComponent(lost.visit_id)}.json`).then((reply) => (reply.ok ? reply.json() : Promise.reject()))
        .then((trajectory) => mountTour(document.querySelector("#tour"), { visit: lost, trajectory, gap, href: visitHref(lost) })).catch(() => {});
    }
    const notCounted = uncounted ? ` ${plural(uncounted, "other shared visit")} did not match the store's answers and ${uncounted === 1 ? "is" : "are"} not shown.` : "";
    status.textContent = (visits.length ? "" : "No agent visit has been shared with the store yet.") + notCounted;
    status.hidden = !status.textContent;
  } catch {
    status.textContent = "The store could not load its shared visits.";
    status.hidden = false;
  }
}

document.querySelector("#network-url").textContent = `${location.origin}/dock_store`;
document.querySelector("#mcp-url").textContent = `${location.origin}/mcp`;

// The guide links to the buyer site, whose address the build writes; without it the guide stays hidden.
const linked = fetch("demo-links.json").then((response) => response.ok ? response.json() : Promise.reject()).then((links) => {
  buyerSite = links.buyer;
  for (const link of document.querySelectorAll("[data-demo-link]")) {
    link.href = `${links[link.dataset.demoLink]}/${link.dataset.path || ""}`;
    link.hidden = false;
  }
  document.querySelector(".guide").hidden = false;
}).catch(() => {});

const status = document.querySelector("#range-status");
try {
  const response = await fetch("products.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { products } = await response.json();
  document.querySelector("#products").replaceChildren(...products.map(productCard));
  status.hidden = true;
} catch {
  status.textContent = "The store could not load its products. Try again later.";
}
await linked;
await showVisits();
setInterval(showVisits, 10_000);
