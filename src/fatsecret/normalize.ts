import { BridgeError } from "../errors.js";
import {
  COMMIT_FIELDS,
  commitEntrySchema,
  commitResponseSchema,
  type CommitEntry,
  type CommitResponse
} from "../schemas.js";

type JsonRecord = Record<string, unknown>;

export const NUTRIENT_FIELDS = [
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
] as const;

export type NutrientField = (typeof NUTRIENT_FIELDS)[number];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function oneOrMany(value: unknown): JsonRecord[] {
  if (Array.isArray(value)) return value.filter(isRecord);
  return isRecord(value) ? [value] : [];
}

export interface NormalizedFoodCandidate {
  food_id: string;
  food_name: string;
  food_type: string | null;
  food_description: string | null;
  brand_name: string | null;
  food_url: string | null;
}

export interface NormalizedServing {
  serving_id: string;
  serving_description: string;
  metric_serving_amount: string | null;
  metric_serving_unit: string | null;
  number_of_units: string | null;
  measurement_description: string | null;
  nutrients: Record<NutrientField, string | null>;
}

export interface NormalizedFoodDetails {
  food_id: string;
  food_name: string;
  food_type: string | null;
  brand_name: string | null;
  servings: NormalizedServing[];
}

export function normalizeFoodSearch(raw: unknown): NormalizedFoodCandidate[] {
  if (!isRecord(raw)) return [];
  const foodsContainer = isRecord(raw.foods)
    ? raw.foods
    : isRecord(raw.foods_search) && isRecord(raw.foods_search.results)
      ? raw.foods_search.results
      : undefined;
  if (!foodsContainer) return [];

  return oneOrMany(foodsContainer.food).flatMap((food) => {
    const foodId = asString(food.food_id);
    const foodName = asString(food.food_name);
    if (!foodId || !foodName) return [];
    return [
      {
        food_id: foodId,
        food_name: foodName,
        food_type: asString(food.food_type) ?? null,
        food_description: asString(food.food_description) ?? null,
        brand_name: asString(food.brand_name) ?? null,
        food_url: asString(food.food_url) ?? null
      }
    ];
  });
}

export function normalizeFoodDetails(raw: unknown): NormalizedFoodDetails {
  if (!isRecord(raw) || !isRecord(raw.food)) {
    throw new BridgeError(
      "MALFORMED_FATSECRET_RESPONSE",
      "FatSecret returned food details in an unexpected format.",
      502,
      true
    );
  }
  const food = raw.food;
  const foodId = asString(food.food_id);
  const foodName = asString(food.food_name);
  const servingContainer = isRecord(food.servings) ? food.servings : undefined;
  if (!foodId || !foodName || !servingContainer) {
    throw new BridgeError(
      "MALFORMED_FATSECRET_RESPONSE",
      "FatSecret returned incomplete food details.",
      502,
      true
    );
  }

  const servings = oneOrMany(servingContainer.serving).flatMap((serving) => {
    const servingId = asString(serving.serving_id);
    const servingDescription = asString(serving.serving_description);
    // food.get.v5 adds derived serving_id=0 choices that FatSecret explicitly
    // disallows for food_entry.create.
    if (!servingId || servingId === "0" || !servingDescription) return [];

    const nutrients = Object.fromEntries(
      NUTRIENT_FIELDS.map((field) => [field, asString(serving[field]) ?? null])
    ) as Record<NutrientField, string | null>;
    return [
      {
        serving_id: servingId,
        serving_description: servingDescription,
        metric_serving_amount: asString(serving.metric_serving_amount) ?? null,
        metric_serving_unit: asString(serving.metric_serving_unit) ?? null,
        number_of_units: asString(serving.number_of_units) ?? null,
        measurement_description: asString(serving.measurement_description) ?? null,
        nutrients
      }
    ];
  });

  return {
    food_id: foodId,
    food_name: foodName,
    food_type: asString(food.food_type) ?? null,
    brand_name: asString(food.brand_name) ?? null,
    servings
  };
}

function findFoodEntry(raw: unknown): JsonRecord | undefined {
  if (!isRecord(raw)) return undefined;
  const directEntries = oneOrMany(raw.food_entry);
  if (directEntries.length === 1) return directEntries[0];
  if (isRecord(raw.food_entries)) {
    const entries = oneOrMany(raw.food_entries.food_entry);
    if (entries.length === 1) return entries[0];
  }
  return undefined;
}

export function normalizeCommitEntry(raw: unknown): CommitEntry {
  const source = findFoodEntry(raw);
  if (!source) {
    throw new BridgeError(
      "MALFORMED_FATSECRET_RESPONSE",
      "FatSecret returned an unexpected entry response.",
      502,
      false
    );
  }

  const required = new Set([
    "date_int",
    "food_entry_description",
    "food_entry_id",
    "food_entry_name",
    "food_id",
    "meal",
    "number_of_units",
    "serving_id"
  ]);
  const entry = Object.fromEntries(
    COMMIT_FIELDS.map((field) => {
      const value = asString(source[field]);
      return [field, required.has(field) ? value : value ?? null];
    })
  );

  const parsed = commitEntrySchema.safeParse(entry);
  if (!parsed.success) {
    throw new BridgeError(
      "MALFORMED_FATSECRET_RESPONSE",
      "FatSecret returned an incomplete entry response.",
      502,
      false
    );
  }
  return parsed.data;
}

export function makeCommitResponse(entries: CommitEntry[]): CommitResponse {
  return commitResponseSchema.parse({
    food_entries: {
      food_entry: entries
    }
  });
}
