// What the shop visitor's agents can do: open a shop, search it, read a product, ask it a
// question, and note what it could not answer. Every call to the shop goes from this browser
// straight to the shop's own UCP endpoint, the one it publishes for buying agents. The page
// can only look: ../agentcosign/ucp.js refuses carts, checkouts and orders.
import { ShopRefused, UcpShop, trimProduct } from "../agentcosign/ucp.js";

// A shop reads the calling agent's profile from a public address, so a page served from this
// computer names the published one.
const PUBLISHED = "https://agentcosign-buyer.first-call.workers.dev/.well-known/ucp-agent.json";
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const AGENT_PROFILE = LOCAL ? PUBLISHED : new URL("/.well-known/ucp-agent.json", location.origin).href;

// A visit is a few questions, not a crawl: this many calls to a shop per page load, one at a
// time, at least this far apart.
const MOST_CALLS = 14;
const SPACING_MS = 800;

/**
 * The shop being visited and what the visit has found so far. The page draws from it.
 */
export const visit = new (class extends EventTarget {
  shop = null;
  calls = [];
  gaps = [];
  last = 0;
  queue = Promise.resolve();

  changed() {
    this.dispatchEvent(new Event("change"));
  }

  /**
   * Call the open shop, in turn and no faster than SPACING_MS, and keep what was asked.
   */
  ask(tool, body, summary, found = () => null) {
    const run = async () => {
      if (!this.shop) return { ok: false, reason: "Open a shop first with website_open_shop." };
      if (this.calls.length >= MOST_CALLS) return { ok: false, reason: `This visit has made its ${MOST_CALLS} calls to the shop. Report what you have.` };
      const wait = this.last + SPACING_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      const entry = { tool, asked: summary, at: new Date().toISOString(), answered: null };
      this.calls.push(entry);
      this.changed();
      let answer;
      try {
        answer = await this.shop.call(tool, body);
      } catch (error) {
        answer = { ok: false, error: error instanceof ShopRefused ? error.message : "The shop could not be reached." };
      }
      this.last = Date.now();
      entry.answered = answer.ok;
      // For a search, how many products came back: none is an answer, and a finding.
      entry.found = answer.ok ? found(answer.data) : null;
      this.changed();
      return answer.ok ? answer : { ok: false, reason: answer.error };
    };
    this.queue = this.queue.then(run, run);
    return this.queue;
  }
})();

const object = (properties, required = []) => ({ type: "object", additionalProperties: false, required, properties });

export function registerActions(actions) {
  actions.register({
    name: "open_shop",
    description: "Open one online shop for this visit, from its web address. Reads the profile the shop publishes for buying agents and says what an agent may ask it. Call it first, once.",
    effect: "read",
    inputSchema: object({ shop: { type: "string", description: "The shop's web address, such as example-shop.com." } }, ["shop"]),
    execute: async ({ shop }) => {
      try {
        visit.shop = await UcpShop.open(shop, AGENT_PROFILE);
      } catch (error) {
        visit.shop = null;
        visit.changed();
        return { ok: false, reason: error instanceof ShopRefused ? error.message : "The shop could not be reached." };
      }
      visit.calls = [];
      visit.gaps = [];
      visit.changed();
      return {
        ok: true, shop: visit.shop.origin, speaks: `UCP ${visit.shop.profile.version}`, can_answer: visit.shop.tools,
        this_visit_cannot: "add to a cart, check out or order: it only looks",
      };
    },
  });
  actions.register({
    name: "search_shop",
    description: "Search the open shop's catalogue in plain words. Returns up to 6 products with id, title, price, stock, options and a short description.",
    effect: "read",
    inputSchema: object({
      query: { type: "string", description: "What the shopper wants, in plain words." },
      max_price: { type: "number", description: "The most the shopper will pay, in the shop's currency, in whole units such as 150." },
    }, ["query"]),
    execute: async ({ query, max_price: maxPrice }) => {
      const filters = Number.isFinite(maxPrice) ? { price: { max: Math.round(maxPrice * 100) } } : undefined;
      const answer = await visit.ask("search_catalog", { query, ...(filters ? { filters } : {}) },
        Number.isFinite(maxPrice) ? `${query} (up to ${maxPrice})` : query, (data) => (data?.products || []).length);
      if (!answer.ok) return answer;
      const products = (answer.data?.products || []).slice(0, 6).map((product) => trimProduct(product));
      return { ok: true, shop: visit.shop.origin, found: products.length, products, notes: (answer.data?.messages || []).map((message) => message.content).slice(0, 3) };
    },
  });
  actions.register({
    name: "get_shop_product",
    description: "Read one product of the open shop in full: its description and up to 12 variants with price and stock. Takes an id from website_search_shop.",
    effect: "read",
    inputSchema: object({ id: { type: "string", description: "A product id from website_search_shop." } }, ["id"]),
    execute: async ({ id }) => {
      const answer = await visit.ask("get_product", { id }, id);
      if (!answer.ok) return answer;
      const product = answer.data?.product || answer.data?.products?.[0];
      return product ? { ok: true, shop: visit.shop.origin, product: trimProduct(product, { variants: 12, description: 1200 }) } : { ok: false, reason: "The shop returned no product for that id." };
    },
  });
  actions.register({
    name: "ask_shop",
    description: "Ask the open shop one question in plain words, such as its delivery time to a country, its returns, a warranty or whether a product fits a need. Returns the shop's own answer, word for word.",
    effect: "read",
    inputSchema: object({
      question: { type: "string", description: "One question, in plain words." },
      product_ids: { type: "array", items: { type: "string" }, maxItems: 3, description: "Product ids the question is about, if any." },
    }, ["question"]),
    execute: async ({ question, product_ids: ids }) => {
      // Not every shop answers questions. Say so here, without a call the shop would refuse.
      if (visit.shop && !visit.shop.tools.includes("ask_business")) {
        return { ok: false, reason: "This shop does not answer questions from agents. What its products say is all it tells an agent: read them with website_get_shop_product." };
      }
      const answer = await visit.ask("ask_business", { query: question, ...(ids?.length ? { ids } : {}) }, question);
      if (!answer.ok) return answer;
      return { ok: true, shop: visit.shop.origin, question, shop_said: answer.data?.answer?.plain ?? null };
    },
  });
  actions.register({
    name: "note_gap",
    description: "Write down one thing the shopper needed to know that the shop could not tell an agent, with the shop's own words. It goes on this page's report for the shop's owner. Changes nothing at the shop.",
    effect: "write",
    inputSchema: object({
      needed: { type: "string", description: "What the shopper needed to know, in a few words, such as 'delivery time to Canada'." },
      shop_said: { type: "string", description: "The shop's own words that show it could not say, copied from a tool result. Empty if a search found nothing." },
      asked_with: { type: "string", enum: ["search_shop", "get_shop_product", "ask_shop"], description: "The tool whose result showed the gap." },
    }, ["needed", "asked_with"]),
    execute: ({ needed, shop_said: said = "", asked_with: tool }) => {
      if (!visit.shop) return { ok: false, reason: "Open a shop first with website_open_shop." };
      if (visit.gaps.length >= 8) return { ok: false, reason: "This visit already holds 8 gaps." };
      // Only a shop that answers questions has words of its own to quote.
      const answers = visit.shop.tools.includes("ask_business");
      visit.gaps.push({ needed: String(needed).slice(0, 160), shop_said: answers ? String(said).slice(0, 600) : "", asked_with: tool === "ask_shop" && !answers ? "get_shop_product" : tool });
      visit.changed();
      return { ok: true, noted: visit.gaps.length };
    },
  });
}
