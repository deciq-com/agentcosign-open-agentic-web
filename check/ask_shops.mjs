// Asks shops one question about their own products, through the interface they publish for
// buying agents (UCP), and prints each shop's answer word for word.
//
// Usage:
//   node check/ask_shops.mjs <shop> [<shop> ...] [--search "<words>"] [--ask "<question>"]
//
// It only reads: one profile, one search and one question per shop, spaced out. It does not
// score the answers; read them.
import { UcpShop } from "../buyer/agentcosign/ucp.js";

const AGENT_PROFILE = "https://agentcosign-buyer.first-call.workers.dev/.well-known/ucp-agent.json";
const SPACING_MS = 900;

const shops = [];
const options = {
  "--search": "USB-C docking station that runs two 4K 60Hz displays",
  "--ask": "Can any of these run two monitors at 4K 60 Hz at the same time? Say which ones.",
};
for (let at = 2; at < process.argv.length; at += 1) {
  const word = process.argv[at];
  if (word in options) options[word] = process.argv[at += 1];
  else shops.push(word);
}
if (!shops.length || Object.values(options).some((value) => !value)) {
  console.error('Usage: node check/ask_shops.mjs <shop> [<shop> ...] [--search "<words>"] [--ask "<question>"]');
  process.exit(1);
}

const pause = () => new Promise((resolve) => setTimeout(resolve, SPACING_MS));
const timed = (...args) => fetch(args[0], { ...args[1], signal: AbortSignal.timeout(20_000) });

async function askShop(name) {
  // Some shops publish the profile only on their www name.
  const shop = await UcpShop.open(name, AGENT_PROFILE, timed).catch(async (error) => {
    if (name.startsWith("www.")) throw error;
    await pause();
    return UcpShop.open(`www.${name}`, AGENT_PROFILE, timed);
  });
  await pause();
  const found = await shop.call("search_catalog", { query: options["--search"] });
  if (!found.ok) return `The search was refused: ${found.error}`;
  const products = (found.data?.products || []).slice(0, 3);
  if (!products.length) return "The search found no product.";
  await pause();
  const answer = await shop.call("ask_business", { query: options["--ask"], ids: products.map((product) => product.id) });
  const said = answer.ok ? answer.data?.answer?.plain ?? "The shop gave no answer in words." : `The question was refused: ${answer.error}`;
  return `Asked about: ${products.map((product) => product.title).join(" | ")}\n${said}`;
}

const answers = await Promise.all(shops.map((name) => askShop(name).catch((error) => error.message)));
for (const [index, name] of shops.entries()) console.log(`== ${name}\n${answers[index]}\n`);
