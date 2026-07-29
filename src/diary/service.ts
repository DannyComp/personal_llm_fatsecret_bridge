import type { FatSecretClient } from "../fatsecret/client.js";
import { FatSecretRequestError } from "../fatsecret/client.js";
import { normalizeCommitEntry, type NormalizedFoodDetails } from "../fatsecret/normalize.js";
import { BridgeError } from "../errors.js";
import { makeCommitResponse } from "../fatsecret/normalize.js";
import type { CommitResponse, PreviewRequest } from "../schemas.js";
import type { CommitEntry } from "../schemas.js";
import { dateToFatSecretInt } from "./date.js";
import { scaleNutrition, sumNutrition } from "./nutrition.js";
import {
  PREVIEW_TTL_SECONDS,
  type PreviewState,
  type PreviewStore,
  type StoredPreviewItem
} from "./state.js";

export interface PreviewResult {
  confirmation_token: string;
  expires_at: string;
  preview: {
    date: string;
    date_int: string;
    meal: string;
    entries: StoredPreviewItem["preview"][];
    totals: PreviewState["totals"];
  };
}

function findServing(food: NormalizedFoodDetails, servingId: string) {
  const serving = food.servings.find((candidate) => candidate.serving_id === servingId);
  if (!serving) {
    throw new BridgeError(
      "SERVING_NOT_FOUND",
      `Serving ${servingId} is not available for food ${food.food_id}.`,
      400,
      false
    );
  }
  return serving;
}

export async function createMealPreview(
  client: Pick<FatSecretClient, "getFood">,
  store: PreviewStore,
  input: PreviewRequest,
  now = new Date()
): Promise<PreviewResult> {
  const dateInt = dateToFatSecretInt(input.date);
  const foodDetails = await Promise.all(
    input.items.map((item) =>
      client.getFood(item.food_id, {
        ...(input.region ? { region: input.region } : {}),
        ...(input.language ? { language: input.language } : {})
      })
    )
  );

  const items = input.items.map((item, index): StoredPreviewItem => {
    const food = foodDetails[index]!;
    const serving = findServing(food, item.serving_id);
    const nutrients = scaleNutrition(serving, item.number_of_units);
    const foodEntryName = item.food_entry_name ?? food.food_name;
    return {
      status: "pending",
      request: {
        food_id: food.food_id,
        food_entry_name: foodEntryName,
        serving_id: serving.serving_id,
        number_of_units: item.number_of_units,
        meal: input.meal,
        date: dateInt
      },
      preview: {
        food_name: food.food_name,
        food_entry_name: foodEntryName,
        serving_description: serving.serving_description,
        number_of_units: item.number_of_units,
        nutrients
      }
    };
  });

  const expiresAt = new Date(now.getTime() + PREVIEW_TTL_SECONDS * 1000).toISOString();
  const state: PreviewState = {
    version: 1,
    created_at: now.toISOString(),
    expires_at: expiresAt,
    date: input.date,
    date_int: dateInt,
    meal: input.meal,
    items,
    totals: sumNutrition(items.map((item) => item.preview.nutrients))
  };
  const token = await store.create(state);
  return {
    confirmation_token: token,
    expires_at: expiresAt,
    preview: {
      date: state.date,
      date_int: state.date_int,
      meal: state.meal,
      entries: state.items.map((item) => item.preview),
      totals: state.totals
    }
  };
}

function completedResponse(state: PreviewState): CommitResponse {
  const entries = state.items
    .map((item) => item.completed_entry)
    .filter((entry): entry is CommitEntry => entry !== undefined);
  if (entries.length !== state.items.length) {
    throw new BridgeError(
      "INTERNAL_ERROR",
      "The saved confirmation state is incomplete.",
      500,
      false
    );
  }
  return makeCommitResponse(entries);
}

export async function commitMeal(
  client: Pick<FatSecretClient, "createEntry">,
  store: PreviewStore,
  token: string
): Promise<CommitResponse> {
  const initial = await store.get(token);
  if (!initial) {
    throw new BridgeError(
      "CONFIRMATION_EXPIRED",
      "The confirmation token is invalid or has expired. Create a new preview.",
      410,
      false
    );
  }

  const lockId = await store.acquireLock(token);
  if (!lockId) {
    throw new BridgeError(
      "COMMIT_IN_PROGRESS",
      "This meal is already being committed. Retry with the same token shortly.",
      409,
      true
    );
  }

  try {
    const state = await store.get(token);
    if (!state) {
      throw new BridgeError(
        "CONFIRMATION_EXPIRED",
        "The confirmation token expired before the commit started.",
        410,
        false
      );
    }
    if (state.items.every((item) => item.status === "completed")) {
      return completedResponse(state);
    }
    if (state.items.some((item) => item.status === "writing" || item.status === "uncertain")) {
      throw new BridgeError(
        "ENTRY_OUTCOME_UNCERTAIN",
        "A previous write may have reached FatSecret. Check the diary before creating a new preview.",
        409,
        false
      );
    }

    for (const item of state.items) {
      if (item.status === "completed") continue;

      item.status = "writing";
      await store.put(token, state);

      let raw: unknown;
      try {
        raw = await client.createEntry(item.request);
      } catch (error) {
        if (error instanceof FatSecretRequestError && error.outcomeUnknown) {
          item.status = "uncertain";
          await store.put(token, state);
          throw new BridgeError(
            "ENTRY_OUTCOME_UNCERTAIN",
            "FatSecret may have accepted an entry, but the response was lost. Check the diary before retrying.",
            409,
            false
          );
        }
        item.status = "pending";
        await store.put(token, state);
        throw new BridgeError(
          "PARTIAL_COMMIT_FAILED",
          "The meal was only partly committed. Retry with the same confirmation token.",
          502,
          true
        );
      }

      try {
        item.completed_entry = normalizeCommitEntry(raw);
      } catch {
        item.status = "uncertain";
        await store.put(token, state);
        throw new BridgeError(
          "ENTRY_OUTCOME_UNCERTAIN",
          "FatSecret accepted a write but returned an unexpected response. Check the diary before retrying.",
          409,
          false
        );
      }
      item.status = "completed";
      await store.put(token, state);
    }
    return completedResponse(state);
  } finally {
    await store.releaseLock(token, lockId);
  }
}
