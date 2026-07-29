import { describe, expect, it, vi } from "vitest";
import type { AppConfig } from "../src/config.js";
import {
  FatSecretClient,
  FatSecretRequestError
} from "../src/fatsecret/client.js";

const config: AppConfig = {
  FATSECRET_CONSUMER_KEY: "consumer",
  FATSECRET_CONSUMER_SECRET: "consumer-secret",
  FATSECRET_ACCESS_TOKEN: "access",
  FATSECRET_ACCESS_TOKEN_SECRET: "access-secret",
  BRIDGE_API_KEY: "bridge-key-that-is-at-least-24-chars",
  UPSTASH_REDIS_REST_URL: "https://redis.example.com",
  UPSTASH_REDIS_REST_TOKEN: "redis-token",
  FATSECRET_LOCALIZATION_ENABLED: false,
  DEFAULT_REGION: "US",
  DEFAULT_LANGUAGE: "en"
};

describe("FatSecretClient", () => {
  it("sends an OAuth Authorization header and normalizes success", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(new Headers(init?.headers).get("Authorization")).toMatch(/^OAuth /);
      return new Response(
        JSON.stringify({
          foods: { food: { food_id: "1", food_name: "Rice" } }
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    const client = new FatSecretClient(config, fetchMock as typeof fetch);
    const foods = await client.searchFoods({
      query: "rice",
      page_number: 0,
      max_results: 10
    });
    expect(foods[0]?.food_name).toBe("Rice");
  });

  it("rejects localization when Premier is disabled", async () => {
    const client = new FatSecretClient(config, vi.fn() as unknown as typeof fetch);
    await expect(
      client.searchFoods({
        query: "chips",
        page_number: 0,
        max_results: 10,
        region: "GB"
      })
    ).rejects.toMatchObject({ code: "LOCALIZATION_NOT_ENABLED" });
  });

  it("maps rate limits to a stable retryable error", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 13 } }), {
        status: 429,
        headers: { "Content-Type": "application/json" }
      })
    );
    const client = new FatSecretClient(config, fetchMock as typeof fetch);
    await expect(
      client.searchFoods({ query: "rice", page_number: 0, max_results: 10 })
    ).rejects.toMatchObject({
      code: "FATSECRET_RATE_LIMITED",
      retryable: true,
      outcomeUnknown: false
    });
  });

  it("maps a rejected request to a stable non-retryable error", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 106, message: "Invalid ID" } }), {
        status: 400,
        headers: { "Content-Type": "application/json" }
      })
    );
    const client = new FatSecretClient(config, fetchMock as typeof fetch);
    await expect(client.getFood("999")).rejects.toMatchObject({
      code: "FATSECRET_REJECTED",
      retryable: false,
      outcomeUnknown: false
    });
  });

  it("marks a lost create response as outcome-unknown", async () => {
    const client = new FatSecretClient(
      config,
      vi.fn(async () => {
        throw new TypeError("network failed");
      }) as unknown as typeof fetch
    );
    await expect(
      client.createEntry({
        food_id: "1",
        food_entry_name: "Rice",
        serving_id: "2",
        number_of_units: "1",
        meal: "lunch",
        date: "20000"
      })
    ).rejects.toEqual(
      expect.objectContaining({
        code: "FATSECRET_NETWORK_ERROR",
        outcomeUnknown: true,
        retryable: true
      })
    );
  });

  it("rejects malformed JSON responses", async () => {
    const client = new FatSecretClient(
      config,
      vi.fn(async () =>
        new Response("not-json", {
          status: 200,
          headers: { "Content-Type": "text/plain" }
        })
      ) as unknown as typeof fetch
    );
    await expect(
      client.searchFoods({ query: "rice", page_number: 0, max_results: 10 })
    ).rejects.toMatchObject({ code: "MALFORMED_FATSECRET_RESPONSE" });
  });
});
