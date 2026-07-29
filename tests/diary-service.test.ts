import { describe, expect, it, vi } from "vitest";
import {
  FatSecretRequestError,
  type EntryCreateInput
} from "../src/fatsecret/client.js";
import type {
  NormalizedFoodDetails,
  NutrientField
} from "../src/fatsecret/normalize.js";
import {
  commitMeal,
  createMealPreview
} from "../src/diary/service.js";
import { InMemoryPreviewStore } from "../src/diary/state.js";
import { COMMIT_FIELDS, commitResponseSchema } from "../src/schemas.js";

function food(foodId: string, servingId: string, name = `Food ${foodId}`): NormalizedFoodDetails {
  const nutrientNames: NutrientField[] = [
    "calories",
    "carbohydrate",
    "protein",
    "fat",
    "saturated_fat",
    "polyunsaturated_fat",
    "monounsaturated_fat",
    "cholesterol",
    "sodium",
    "potassium",
    "fiber",
    "sugar",
    "vitamin_a",
    "vitamin_c",
    "calcium",
    "iron"
  ];
  return {
    food_id: foodId,
    food_name: name,
    food_type: "Generic",
    brand_name: null,
    servings: [
      {
        serving_id: servingId,
        serving_description: "1 portion",
        metric_serving_amount: "100",
        metric_serving_unit: "g",
        number_of_units: "1",
        measurement_description: "portion",
        nutrients: Object.fromEntries(
          nutrientNames.map((field) => [
            field,
            field === "calories"
              ? "100"
              : field === "protein"
                ? "10"
                : field === "carbohydrate"
                  ? "20"
                  : field === "fat"
                    ? "5"
                    : null
          ])
        ) as Record<NutrientField, string | null>
      }
    ]
  };
}

function rawEntry(input: EntryCreateInput, id: string) {
  return {
    food_entry: {
      date_int: input.date,
      food_entry_description: `${input.number_of_units} portion ${input.food_entry_name}`,
      food_entry_id: id,
      food_entry_name: input.food_entry_name,
      food_id: input.food_id,
      meal: input.meal,
      number_of_units: input.number_of_units,
      serving_id: input.serving_id,
      calories: "100",
      protein: "10",
      carbohydrate: "20",
      fat: "5"
    }
  };
}

async function previewTwo(store: InMemoryPreviewStore, previewNow = new Date()) {
  const getFood = vi.fn(async (foodId: string) =>
    food(foodId, foodId === "1" ? "11" : "22")
  );
  return createMealPreview(
    { getFood } as never,
    store,
    {
      date: "2025-01-02",
      meal: "dinner",
      items: [
        { food_id: "1", serving_id: "11", number_of_units: "1" },
        { food_id: "2", serving_id: "22", number_of_units: "2" }
      ]
    },
    previewNow
  );
}

describe("diary preview and commit", () => {
  it("calculates a whole-meal preview and expires it after 30 minutes", async () => {
    let now = new Date("2025-01-02T12:00:00.000Z").getTime();
    const store = new InMemoryPreviewStore(() => now);
    const preview = await previewTwo(store, new Date(now));
    expect(preview.preview.entries[1]?.nutrients.calories).toBe("200");
    expect(preview.preview.totals.calories).toBe("300");

    now += 30 * 60 * 1000 + 1;
    await expect(
      commitMeal({ createEntry: vi.fn() } as never, store, preview.confirmation_token)
    ).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });
  });

  it("commits once, returns the exact schema, and reuses saved success", async () => {
    const store = new InMemoryPreviewStore();
    const preview = await previewTwo(store);
    let id = 0;
    const createEntry = vi.fn(async (input: EntryCreateInput) =>
      rawEntry(input, String(++id))
    );

    const first = await commitMeal(
      { createEntry } as never,
      store,
      preview.confirmation_token
    );
    const second = await commitMeal(
      { createEntry } as never,
      store,
      preview.confirmation_token
    );

    expect(createEntry).toHaveBeenCalledTimes(2);
    expect(second).toEqual(first);
    expect(commitResponseSchema.parse(first)).toEqual(first);
    expect(Object.keys(first)).toEqual(["food_entries"]);
    expect(Object.keys(first.food_entries)).toEqual(["food_entry"]);
    expect(Object.keys(first.food_entries.food_entry[0]!)).toEqual([...COMMIT_FIELDS]);
    expect(first.food_entries.food_entry[0]?.calcium).toBeNull();
  });

  it("resumes only unfinished entries after a definite partial failure", async () => {
    const store = new InMemoryPreviewStore();
    const preview = await previewTwo(store);
    let attempts = 0;
    const createEntry = vi.fn(async (input: EntryCreateInput) => {
      attempts += 1;
      if (attempts === 2) {
        throw new FatSecretRequestError(
          "FATSECRET_RATE_LIMITED",
          "rate limited",
          429,
          true,
          false
        );
      }
      return rawEntry(input, String(attempts));
    });

    await expect(
      commitMeal({ createEntry } as never, store, preview.confirmation_token)
    ).rejects.toMatchObject({ code: "PARTIAL_COMMIT_FAILED", retryable: true });
    const result = await commitMeal(
      { createEntry } as never,
      store,
      preview.confirmation_token
    );
    expect(createEntry).toHaveBeenCalledTimes(3);
    expect(result.food_entries.food_entry.map((entry) => entry.food_id)).toEqual([
      "1",
      "2"
    ]);
  });

  it("rejects a concurrent retry while the first commit holds the lock", async () => {
    const store = new InMemoryPreviewStore();
    const preview = await previewTwo(store);
    let release!: () => void;
    let started!: () => void;
    const didStart = new Promise<void>((resolve) => {
      started = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const createEntry = vi.fn(async (input: EntryCreateInput) => {
      started();
      await gate;
      return rawEntry(input, input.food_id);
    });

    const first = commitMeal(
      { createEntry } as never,
      store,
      preview.confirmation_token
    );
    await didStart;
    await expect(
      commitMeal({ createEntry } as never, store, preview.confirmation_token)
    ).rejects.toMatchObject({ code: "COMMIT_IN_PROGRESS", retryable: true });
    release();
    await first;
  });

  it("does not replay an outcome-unknown write", async () => {
    const store = new InMemoryPreviewStore();
    const preview = await previewTwo(store);
    const createEntry = vi.fn(async () => {
      throw new FatSecretRequestError(
        "FATSECRET_NETWORK_ERROR",
        "lost",
        502,
        true,
        true
      );
    });

    await expect(
      commitMeal({ createEntry } as never, store, preview.confirmation_token)
    ).rejects.toMatchObject({ code: "ENTRY_OUTCOME_UNCERTAIN", retryable: false });
    await expect(
      commitMeal({ createEntry } as never, store, preview.confirmation_token)
    ).rejects.toMatchObject({ code: "ENTRY_OUTCOME_UNCERTAIN", retryable: false });
    expect(createEntry).toHaveBeenCalledTimes(1);
  });
});
