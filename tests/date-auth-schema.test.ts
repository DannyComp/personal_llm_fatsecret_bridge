import { describe, expect, it } from "vitest";
import { requireBearer } from "../src/auth.js";
import { dateToFatSecretInt } from "../src/diary/date.js";
import {
  commitRequestSchema,
  foodSearchSchema,
  previewRequestSchema
} from "../src/schemas.js";

describe("date conversion", () => {
  it("converts ISO dates to days since the Unix epoch", () => {
    expect(dateToFatSecretInt("1970-01-01")).toBe("0");
    expect(dateToFatSecretInt("1970-01-02")).toBe("1");
    expect(dateToFatSecretInt("2024-02-29")).toBe("19782");
  });

  it("rejects impossible dates", () => {
    expect(() => dateToFatSecretInt("2025-02-29")).toThrow("does not exist");
  });
});

describe("bridge authorization", () => {
  const key = "a-secure-bridge-key-that-is-long";

  it("accepts the exact Bearer key", () => {
    expect(() => requireBearer(`Bearer ${key}`, key)).not.toThrow();
  });

  it("rejects missing, malformed and incorrect headers", () => {
    expect(() => requireBearer(undefined, key)).toThrow();
    expect(() => requireBearer(`Basic ${key}`, key)).toThrow();
    expect(() => requireBearer("Bearer wrong", key)).toThrow();
  });
});

describe("strict request schemas", () => {
  it("rejects unknown search keys", () => {
    expect(() => foodSearchSchema.parse({ query: "rice", extra: true })).toThrow();
  });

  it("rejects unknown preview item keys", () => {
    expect(() =>
      previewRequestSchema.parse({
        date: "2025-01-01",
        meal: "lunch",
        items: [
          {
            food_id: "1",
            serving_id: "2",
            number_of_units: "1",
            guessed_calories: 500
          }
        ]
      })
    ).toThrow();
  });

  it("accepts only an opaque token for commit", () => {
    expect(() =>
      commitRequestSchema.parse({
        confirmation_token: "A".repeat(32),
        items: []
      })
    ).toThrow();
  });
});
