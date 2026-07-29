import { getConfig } from "./config.js";
import { RedisPreviewStore } from "./diary/state.js";
import { FatSecretClient } from "./fatsecret/client.js";

let fatSecretClient: FatSecretClient | undefined;
let previewStore: RedisPreviewStore | undefined;

export function getFatSecretClient(): FatSecretClient {
  if (!fatSecretClient) {
    fatSecretClient = new FatSecretClient(getConfig());
  }
  return fatSecretClient;
}

export function getPreviewStore(): RedisPreviewStore {
  if (!previewStore) {
    const config = getConfig();
    previewStore = RedisPreviewStore.fromEnvironment(
      config.UPSTASH_REDIS_REST_URL,
      config.UPSTASH_REDIS_REST_TOKEN
    );
  }
  return previewStore;
}
