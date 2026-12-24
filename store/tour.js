// Replays one saved visit in the page's first screen, a step every few seconds, so a visitor
// sees the whole story without a key, a second site or a click. Every line is read from the
// record the shopper shared and from the store's own book; nothing here is written by hand.

const SPEC_WORDS = { host_port: "Connects to", video_outputs: "Video outputs", max_displays_4k60: "Displays at 4K 60 Hz", power_delivery_w: "Power delivery" };
const OUTCOME_PILL = {
  ordered: ["Order placed", "pass"], quoted: ["Quoted, no order", "warn"], stopped_missing_information: ["Left with nothing", "fail"],
  stopped_nothing_compatible: ["Nothing fit", "neutral"], no_purchase_attempt: ["Did not try to buy", "neutral"], did_not_finish: ["Did not finish", "neutral"],
};
// Each step stays up this long before the next one joins it: long enough to read its first
// line, short enough that the last step, what the store learned, is on screen within seconds.
const STEP_MS = 2000;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function parsed(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function shorten(text, longest) {
  const plain = String(text || "").replace(/[*`#|]/g, "").replace(/\s+/g, " ").trim();
  return plain.length > longest ? `${plain.slice(0, longest - 1).trimEnd()}…` : plain;
}

function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/**
 * The steps of a replay.
 *
 * :param visit: The visit's row from agent-visits.json.
 * :param trajectory: Its record, from agent-visits/<id>.json.
 * :param gap: The store's missing-spec row this visit counts against, or undefined.
 * :return: A list of { who, title, detail, pill }, in the order they happened.
 */
export function tourSteps(visit, trajectory, gap) {
  const steps = [];
  const events = trajectory.events || [];
  const results = new Map(events.filter((e) => e.type === "tool_result").map((e) => [e.call_id, parsed(e.text)]));
  const from = visit.page_origin ? new URL(visit.page_origin).host : "another site";
  const request = events.find((e) => e.type === "user_message")?.text;
  if (request) steps.push({ who: "Shopper", title: `“${shorten(request, 150)}”`, detail: `Asked on ${from}, a different site from this store.` });

  let checks = 0;
  for (const call of events.filter((e) => e.type === "tool_call")) {
    const result = results.get(call.call_id);
    if (call.tool === "search_products" && result?.products) {
      steps.push({ who: "Buyer's agent", title: `Searches this store: “${shorten(call.arguments?.query, 90)}”`, detail: `The store's tool returned ${plural(result.products.length, "product")}.` });
    } else if (call.tool === "check_compatibility" && result?.result && checks < 3) {
      checks += 1;
      const failed = (result.checks || []).find((check) => check.result === "fail");
      const unknown = (result.checks || []).find((check) => check.result === "unknown");
      const [detail, pill] = result.result === "unknown" && unknown
        ? [`The store could not say. “${SPEC_WORDS[unknown.spec] || unknown.check}” is not listed for this product.`, ["Store could not say", "warn"]]
        : result.result === "incompatible" && failed
          ? [`${SPEC_WORDS[failed.spec] || failed.check}: the shopper needs ${failed.required}, this one has ${failed.actual}.`, ["Does not fit", "neutral"]]
          : result.result === "compatible" ? ["Every check the store ran passed.", ["Fits", "pass"]] : [`The store answered “${result.result}”.`, null];
      steps.push({ who: "Buyer's agent", title: `Asks the store if ${result.title || call.arguments?.product_id} fits`, detail, pill });
    }
  }

  const answer = [...events].reverse().find((e) => e.type === "agent_text")?.text;
  if (answer) steps.push({ who: "Buyer's agent", title: "Answers the shopper", detail: `“${shorten(answer.split("\n").find((line) => line.trim()) || answer, 170)}”`, pill: OUTCOME_PILL[visit.outcome] || null });

  if (visit.cosign?.total) {
    steps.push({ who: "This store", title: "Checks the record the shopper shared", detail: `${visit.cosign.matched} of ${visit.cosign.total} answers in it match what the store's tools gave.`, pill: visit.cosign.matched === visit.cosign.total ? ["Record matches", "pass"] : null });
  }
  if (gap) {
    steps.push({
      who: "This store", title: `Sees what cost the sale: ${gap.title}, “${SPEC_WORDS[gap.field] || gap.field}”`,
      detail: `${plural(gap.visits, "agent visit")} needed it. ${gap.without_order} left without an order.`, pill: gap.listed_now ? ["Listed now", "pass"] : ["Not listed", "warn"],
    });
  }
  return steps;
}

function clock(ms) {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Draw the replay in `root` and start it when it scrolls into view.
 *
 * :param root: The replay's section, holding #tour-steps, #tour-toggle, #tour-clock, #tour-bar and #tour-open.
 * :param visit, trajectory, gap: As for tourSteps.
 * :param href: Where the full record opens.
 */
export function mountTour(root, { visit, trajectory, gap, href }) {
  const steps = tourSteps(visit, trajectory, gap);
  if (steps.length < 3) return;
  const list = root.querySelector("#tour-steps");
  const toggle = root.querySelector("#tour-toggle");
  const bar = root.querySelector("#tour-bar");
  const time = root.querySelector("#tour-clock");
  const stepMs = STEP_MS;
  const total = stepMs * steps.length;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  list.replaceChildren(...steps.map((step) => {
    const item = element("li", "todo");
    const state = element("span", "state");
    state.append(element("span", "pill plain", step.who));
    const main = element("div", "main");
    main.append(element("b", "", step.title), element("span", "", step.detail));
    item.append(state, main);
    if (step.pill) item.append(element("span", `pill ${step.pill[1]} end`, step.pill[0]));
    return item;
  }));
  root.querySelector("#tour-open").href = href;
  root.querySelector("#tour-source").textContent = `Recorded ${new Date(trajectory.started_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${visit.model ? ` with ${visit.model}` : ""}.`;
  root.hidden = false;

  let elapsed = 0;
  let playing = false;
  let last = 0;
  let frame = 0;

  const draw = () => {
    const shown = Math.min(steps.length, Math.floor(elapsed / stepMs) + 1);
    [...list.children].forEach((item, index) => {
      item.classList.toggle("todo", index >= shown);
      item.classList.toggle("now", index === shown - 1 && elapsed < total);
    });
    bar.style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
    time.textContent = `${clock(Math.min(elapsed, total))} / ${clock(total)}`;
    toggle.textContent = elapsed >= total ? "Replay" : playing ? "Pause" : "Play";
  };
  const tick = (now) => {
    if (!playing) return;
    elapsed += now - last;
    last = now;
    if (elapsed >= total) { elapsed = total; playing = false; }
    draw();
    if (playing) frame = requestAnimationFrame(tick);
  };
  const play = () => {
    if (playing) return;
    if (elapsed >= total) elapsed = 0;
    playing = true;
    last = performance.now();
    frame = requestAnimationFrame(tick);
    draw();
  };
  const pause = () => {
    playing = false;
    cancelAnimationFrame(frame);
    draw();
  };

  let stoppedByVisitor = false;
  toggle.addEventListener("click", () => {
    if (playing) { stoppedByVisitor = true; pause(); } else { stoppedByVisitor = false; play(); }
  });
  // A visitor who asked for less motion gets every step at once and a button to play it.
  if (still) { elapsed = total; draw(); return; }
  draw();
  // Plays while it is on screen and the tab is in front, unless the visitor paused it.
  let onScreen = false;
  const sync = () => {
    if (onScreen && !document.hidden && !stoppedByVisitor && elapsed < total) play();
    else if (playing && (!onScreen || document.hidden)) pause();
  };
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); }, { threshold: 0.35 }).observe(root);
  document.addEventListener("visibilitychange", sync);
}
