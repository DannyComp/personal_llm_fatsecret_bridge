import { getConfig } from "../src/config.js";
import { FatSecretClient } from "../src/fatsecret/client.js";

async function main(): Promise<void> {
  const query = process.argv.slice(2).join(" ").trim();
  if (!query) {
    throw new Error('Usage: pnpm fatsecret:smoke-search -- "banana"');
  }
  const client = new FatSecretClient(getConfig());
  const foods = await client.searchFoods({
    query,
    page_number: 0,
    max_results: 5
  });
  process.stdout.write(`${JSON.stringify({ foods }, null, 2)}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Search failed.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
