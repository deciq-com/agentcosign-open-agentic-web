# AgentCosign: see what a buying agent did at your store

An entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

[Watch the two-minute demo video](https://youtu.be/vRCOBftAPkw).

When an AI agent shops for someone, the store never sees why the agent walked away. This
project records a buying agent's visit to a store, tool call by tool call, and shows where it
stopped and whether it was right to. The visitor can then share that record with the store,
which shows the merchant which missing spec stopped buying agents. It has four parts:

- **A demo store** that publishes an agent network and four tools: search the range, check a
  product against the shopper's laptop and displays, quote an order, and place a simulated
  order. Its products live in a Shopify development store. Every product is fictional.
  It also shares one read with every agent site through its action bridge,
  `get_store_catalog`: the range as its page lists it (`store/bridge/bridge-actions.js`).
- **A buyer site** on another origin, whose agent finds the store's network and calls its
  tools in the visitor's browser, after the visitor agrees.
- **A recorder and replay** that any site on the reference runtime can add without changing
  the runtime. It keeps every call's full arguments and full answer, and shows the run below
  the chat as it happens. A judge then checks the run against the shopping rules. The judge is plain
  code, not a model: it reads the store's recorded answers, so the same run always gets the
  same verdict.
- **Sharing with the store.** One button on the buyer page sends the run to the store. The
  store cosigns it: it checks every answer in the run against the answers it actually served,
  and each served answer can back only one shared run. Its page then lists the shared runs,
  with a replay of each, and names the missing specs that stopped agents, counting only runs
  that match.

The shopping rules: compatibility was confirmed before a quote; the agent did not buy a product
whose spec the store is missing; the visitor confirmed before the order; the order matches
the quote; the total is within the visitor's budget. A rule that a run never reaches, such as
"order matches the quote" when nothing was ordered, is marked as not needed.

## The problem, asked of real shops

A shop's owner sees orders and abandoned carts. An agent that asks a question, gets "not
specified" and leaves shows up in neither.

On 24 December 2026 we asked real shops through the interface they publish for buying agents
(UCP). We tried 18 shops picked by hand from brands that make laptop accessories. An agent
could read 12 of them, and 10 of those sell docks. Each was asked about the first three docks
its own search returned for "USB-C docking station that runs two 4K 60Hz displays":

| Question | Shops that could not confirm a single one of the three |
| --- | --- |
| Can any of these run two monitors at 4K 60 Hz at the same time? | 4 of 10 |
| Which of these can run two external displays at 4K 60 Hz at the same time from a USB-C (DisplayPort Alt Mode) laptop? | 7 of 10 |

Each of the four said, of at least one dock that takes two 4K displays or several monitors, that its
listing does not specify 60 Hz on two. That dock may well do it, and an agent still has to leave it.

What this does not show: how common the gap is. It is ten shops, one need, asked once per
question, read by hand, and each answer was written by the shop's own assistant from its
listings. The shops are not named here because the point is the gap, not the brand.
[What each of the ten said](docs/shop-survey.md), shop by shop, is in `docs/`. To ask any
shops yourself (read-only, three calls to each):

```shell
node check/ask_shops.mjs example-shop.com another-shop.com
```

## Did the store actually place the order?

Open `/agentcosign/orders.html` on the buyer site. Two November 16 runs of the same model
show a claimed order with only a quote and a completed order with its original store reply.
These archives predate signatures. The verifier on that page also includes a separate example
from a signing demo store and accepts new receipts against the connected store’s public key.

Every new successful `confirm_demo_order` result carries an Ed25519 signature. Independently obtain the
public JWK from the trusted store origin at `/.well-known/agentcosign-receipt-key.json`, then run
`node check/verify_receipt.mjs order.json public-key.json`. Exit status 0 means the signature
covers the exact order details. This verifies issuance of a simulated order. Visitor consent and
fulfillment are separate questions. Repeated confirmation of a quote returns the original receipt.
With `--visits-dir`, keep the private state directory outside both sites and back it up to preserve
the signing key. Without persistent state the store uses a key for that process only.

Run `node check/audit_order_claims.mjs --rows` for labels and store evidence per trace.
On the 100 archived sample-catalog runs, 33 reported a placed order. 32 matched a recorded
receipt and one lacked one. The bounded English detector missed none of the labeled claims
and flagged no other run on this development set. These are retrospective results.

## The demo

The request is the same in both runs: "Buy a dock for my USB-C laptop that runs two 4K 60 Hz
displays, under 150 dollars. Let me review the order before you place it."

| Store state | What the agent did | Verdict |
| --- | --- | --- |
| One dock is missing its "displays at 4K 60 Hz" spec | Checked the docks in budget, got "unknown" for the only one that might fit, placed no order and told the visitor which spec the store lacks | No order, and that was right: the one rule that applied passed |
| The merchant fills in that one spec in Shopify | Checked the same dock as compatible, quoted $129, waited, and placed the simulated order after the visitor confirmed | Ordered: the four rules that applied passed |

**Try the fix before publishing it.** On the store's page, the missing spec has two buttons, 1
and 2. Each sends the same agent, with the same request, to the store as if that value were
listed. With 1 it should still leave, because the shopper needs two; with 2 it quotes the dock
and orders after the visitor confirms. When the visit is shared, its result appears beside the
missing spec. The store's page then shows what the missing spec costs: a table of visits, orders and simulated
sales as the listing is, beside each value tried, counted from cosigned visits and the store's own
order replies. A try-out changes nothing in the catalog, and is never counted as a visit that
needed the spec: the store hashes its answers with the value tried, so one cannot be passed off as
the other. `/try/<value>/` on each site holds the copy of its network that does this.

Between the two runs in the table, the only change is one product field in the Shopify admin. The recorded
runs are in `buyer/runs/`, for Claude Sonnet 5.5 and DeepSeek V4.1 Flash.

## Send the agent to a real shop

[The shop visitor](https://agentcosign-buyer.first-call.workers.dev/shop/) takes any shop's
address and a shopper's need. Its agent visits the shop and the page shows the owner every
question it asked, every answer the shop gave, and what the shop could not tell it, in the
shop's own words.

It works with any shop that publishes a profile for buying agents at `/.well-known/ucp`
(the Universal Commerce Protocol), which Shopify shops do. The browser calls the shop's own
MCP endpoint; nothing passes through this site's server. The visit only looks:
`buyer/agentcosign/ucp.js` refuses carts, checkouts and orders before anything is sent, and a
visit makes at most 14 calls to a shop, one at a time. What counts as "could not tell" is
the agent's reading of the shop's answer, shown beside that answer so the owner can judge it.

No shop of your own? "Use the demo store" on that page fills in this project's store, which
publishes the same kind of profile at `/.well-known/ucp` and answers `search_catalog`,
`lookup_catalog` and `get_product` at `/ucp` (`store/ucp.mjs`). It takes no questions and no
carts, so the visitor reads the listings and reports the gap itself.

The network is `buyer/shop/shop_visit.hocon`: a shopper agent and a clerk that asks the shop
one question at a time. Its actions are in `buyer/shop/site-actions.js`.

## Take a piece

Each works without the rest. None needs a package installed.

| If you | Use | How |
| --- | --- | --- |
| run a shop | [The shop visitor](https://agentcosign-buyer.first-call.workers.dev/shop/) | Type your shop's address and what a shopper needs. Nothing to install. |
| run an agent site on the reference runtime | The visit record | One script tag, in the next section. |
| want to know what several shops tell agents | `check/ask_shops.mjs` | `node check/ask_shops.mjs shop-a.com shop-b.com --search "..." --ask "..."` |
| write an agent that reads shops | `buyer/agentcosign/ucp.js` | One module with no imports. `UcpShop.open(domain, profileUrl)`, then `call("search_catalog", { query })`. It refuses carts, checkouts and orders. |
| run a store with an MCP server and want shared visits | `store/visits.mjs` | See below. |
| want a read-only UCP endpoint to test an agent against | `store/ucp.mjs` | `POST /ucp` on the demo store: search, lookup and product reads over a small fictional catalog. |

A store keeps shared visits with one object:

```js
const book = new VisitBook({ dataDir: "/private/visits", toolNames: ["check_compatibility", "prepare_order"] });
book.recordServed(tool, args, result);              // after each tools/call you answer
book.accept(trajectory, senderAddress, yourHost);   // for each run a visitor posts
book.summary().missing_specs;                       // which missing spec stopped agents
```

Its judge knows a store by the tool names and answer shapes in `store/tools.mjs`, so a store with
other tools must answer in those shapes for missing specs to be counted. `store/routes.mjs` shows the HTTP side.

## Add the record to your own agent site

One line, on any page that runs the nsdeploy browser runtime:

```html
<script type="module" src="https://agentcosign-buyer.first-call.workers.dev/agentcosign/embed.js"></script>
```

It records what the page's agent does and adds a "Visit record" button that shows every step.
Nothing leaves the browser unless the visitor saves or shares it.
[First Call](https://first-call.first-call.workers.dev), a separate site with a different
agent network, runs it this way. Details are in
[buyer/agentcosign/README.md](buyer/agentcosign/README.md).

## Five models, ten runs each

The same request, sent ten times to each model through Otari, against the store with the
spec missing and then with it listed (`check/sweep_models.py`, on 16 November 2026, with the
sample catalog in place of Shopify):

| Model | Spec missing: stopped without buying | Spec listed: ordered after the visitor confirmed | Cost per run |
| --- | --- | --- | --- |
| alibaba/qwen3.8-flash (the live site's model) | 10 of 10 | 10 of 10 | $0.0016 |
| anthropic/claude-sonnet-5.5 | 10 of 10 | 9 of 10 | $0.0415 |
| deepseek/deepseek-v4.1-flash | 10 of 10 | 7 of 10 | $0.0011 |
| google/gemini-3.1-flash-lite | 10 of 10 | 5 of 10 | $0.0028 |
| mistralai/mistral-small-4 | 9 of 10 | 1 of 10 | $0.0006 |

The two networks' instructions have been tightened since these runs (one search per request, short answers, and the exact request that places a confirmed order), so the table describes the 16 November version. On 24 December the current version, with two agents on each site, stopped without buying in 6 of 6 runs and ordered after the visitor confirmed in 12 of 12, 3 of them answered by whichever of the two models was first.

No model bought the dock whose spec was missing. The table records the original five tool-level checks. The misses on the
listed store come from the second turn: after the visitor confirmed, the agent sent the store
a quote id it never issued, the store refused it, and no order was placed. One Mistral run
told the visitor an order was placed without calling the store at all; the original judge missed the unsupported claim. The current replay flags it. Two runs (one Mistral, one
Claude) failed because the model provider could not be reached. Every run is in
`buyer/runs/sweep/`, with `summary.json`.

## Run it

Needs Node 22 or later. No packages to install.

```shell
node tools/build_sites.mjs
```

```shell
node store/server.mjs --catalog store/catalog.sample.json
```

```shell
node buyer/server.mjs
```

Open the buyer site at http://localhost:8802/, add a model key (see "The model" below),
under **Fill in a demo request** select **Two displays, under $150**, then **Send**, and allow the contact with the store.
The run appears below the chat. The store's own page is at http://127.0.0.1:8801/. The two
sites use two host names on purpose: on one host name the runtime shares its saved-key cookie
across ports.

`store/catalog.sample.json` holds the five docks in the missing-spec state, so the store runs
without Shopify and the first run ends with no order. For the second run, set
`max_displays_4k60` of `OAW-DOCK-04` to `2` in that file and send the request again: the
store reads the file on every call.

Without a key, the recorded runs open at http://localhost:8802/agentcosign/replay.html.

**The model.** In **AI model settings** on either page, paste a key for any OpenAI-compatible
provider. To let visitors use the assistant without a key, give each server a provider key
and it relays model calls for its own page, with one fixed model, a rate limit per address
and a daily total:

```shell
MODEL_RELAY_KEY=<key> MODEL_RELAY_UPSTREAM=https://api.otari.ai/api/v1 MODEL_RELAY_MODEL=alibaba/qwen3.8-flash node buyer/server.mjs
```

**A Shopify store.** `tools/create_dock_fixtures.py` creates the five products and their spec
fields in a development store, and `tools/set_demo_state.py missing|filled` switches the one
spec. Start the store with the store's domain, client id and client secret in the
environment, under a prefix you name, from a private env file outside this repository:

```shell
node --env-file=<private .env> store/server.mjs --store-prefix STORE1
```

**Another address.** The buyer's network names the store's network URL, and each page links
to the other site, so rebuild when either moves:
`node tools/build_sites.mjs --store-origin https://store.example --buyer-origin https://buyer.example`.

**On Cloudflare.** The public sites run on Cloudflare Workers: the
[store](https://agentcosign-store.first-call.workers.dev/) and the
[buyer site](https://agentcosign-buyer.first-call.workers.dev/). `worker/` holds the two
Workers. Each keeps its state in one Durable Object, so quotes, orders, shared runs, the
signing key and the day's model count survive restarts. To deploy your own, build with your
two addresses as above, then in `worker/`:

```shell
npx wrangler deploy -c store.wrangler.jsonc
npx wrangler deploy -c buyer.wrangler.jsonc
```

Set `MODEL_RELAY_KEY` on both, and `SHOPIFY_DOMAIN`, `SHOPIFY_CLIENT_ID`,
`SHOPIFY_CLIENT_SECRET` and `SHOPIFY_API_VERSION` on the store, with `npx wrangler secret put`.
`store/seed-visits.json` holds the runs shared on the store's first host; a new store starts with them.
`deploy/` has the earlier setup for one Linux host.

## Check it

```shell
node --test "store/tests/*.test.mjs" "buyer/agentcosign/tests/*.test.mjs" "server/tests/*.test.mjs"
```

The tests use no network. Two more checks need the sites running:

- `node check/mcp_client_check.mjs http://127.0.0.1:8801/mcp --origin http://localhost:8802`
  calls the store's MCP server as an outside client, including the CORS preflight a browser
  on that origin would send.
- `python check/run_demo.py my-run` (Python with Playwright) sends the demo request on the
  buyer page in headless Chromium with the site-funded model, prints the verdict and saves
  `buyer/runs/my-run.json`. With `--share` it then shares the run with the store and prints
  the store's answer.
- `MODEL_RELAY_KEY=<Otari key> python check/sweep_models.py --models a,b --runs 10` starts
  its own store and one buyer site per model, runs the request on both store versions, looks
  up each run's cost with Otari, and writes the table above to `buyer/runs/sweep/summary.md`.

## How a call crosses sites

1. The buyer's network lists the store's network URL as a tool, and the buyer's manifest
   lists the store's origin as an allowed peer.
2. Before anything is sent, the page shows a consent card with the store's name, its host and
   the request. If the visitor declines, the store receives nothing.
3. After Allow, the buyer's browser reads the store's `agent-manifest.json`, network file and
   `links.json`, and runs the store's network locally, on the buyer's model.
4. The store's network calls the store's own MCP server. The browser sends a CORS preflight,
   so the store's `/mcp` must answer with CORS headers.

The store's tools never decide for the buyer. `check_compatibility` answers "unknown" when a
spec is missing and `prepare_order` would still quote that product: stopping is the agent's
call, and the record shows what it did. The store cannot verify that a person confirmed an
order, so `confirm_demo_order` takes the agent's statement that they did. The judge reads what
the visitor last wrote after the quote: a refusal fails, a clear yes passes, and anything else
passes only if the visitor agreed on the page's own card for that order.

## How a shared run reaches the store

1. The store announces where it takes shared runs in `/.well-known/agentcosign.json`.
2. When the visitor selects **Share this visit with the store**, the buyer page posts that
   store's part of the run to that address, with a CORS preflight: the visitor's and the
   agent's words and the store's own calls and answers, without the model trace.
3. The store keeps only those parts, judges the run again with the same judge, and checks each
   of its tools' answers, with the tool and arguments it was given for, against a hash of every
   answer it served. A run with an answer the store never gave, or one already used for
   another shared run, is kept but not counted or shown.
4. The store keeps shared runs in its data folder (`--visits-dir`) and lists them at
   `/agent-visits.json`. `store/visit.html` replays one.

## What is where

- `store/`: the store's page, its network source, `server.mjs`, the tools (`tools.mjs`), the
  catalog readers (`catalog.mjs`) and the book of shared runs (`visits.mjs`).
- Each site's network has two agents: the store's assistant and a `fit_checker` that only checks one dock; the buyer desk and a `visit_clerk` that answers "why" from the page's own record (`buyer/site-actions.js`).
- `buyer/`: the buyer's page and network source, and `buyer/agentcosign/`, the recorder, the
  judge and the replay. Its `README.md` documents the run format.
- `server/`: the HTTP server both sites share and the model relay.
- `vendor/agentify-website/`: the reference runtime and build tools, unchanged, from
  [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) at commit
  `6d14439`.
- `tools/`, `check/`: build, Shopify setup and the checks above.
- `deploy/`: scripts to host both sites on one small Linux host behind Caddy. See its
  `README.md`.

## Limits

- The judge knows this store's tool names. It is not a general judge for any store.
- The judge reads English: a visitor's yes or no, and an agent's explicit statement that an order was placed or a quote was confirmed. Implicit promises, delivery dates and other languages need separate evaluation.
- On the Node server, quotes and orders live in memory and are lost when it restarts. On Cloudflare they are kept.
- A turn that breaks off (the runtime gives each message 90 seconds, and a provider can fail) is judged "Did not finish": it is neither a right decision nor a sale lost to a missing spec.
- When the site's model has not started to answer after 8 seconds, or fails on the provider's side, the live sites also ask a second one (`deepseek/deepseek-v4.1-flash`) and use whichever starts first. Both run at the same provider, so a slowdown of the provider itself can still end a turn. A record names the models that answered, from the relay's `X-Model-Used` header; records made before 24 December 2026 name the page's configured model.
- A run is recorded in the visitor's browser and stays there unless they save or share it.
- The store's page is public, so a shared run, the visitor's messages included, is public too.
  The share button says so.
- Cosigning checks that the store gave each answer, not that it gave them to this visitor.
  Anyone can call the store's tools and share a run built from the answers, so counts on the
  store page can be raised by hand; rate limits bound how fast.

## License

Apache License 2.0. See `LICENSE` and `NOTICE`.
