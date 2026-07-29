import { describe, expect, it } from "vitest";
import {
  normalizeCommitEntry,
  normalizeFoodDetails,
  normalizeFoodSearch
} from "../src/fatsecret/normalize.js";
import { scaleNutrition } from "../src/diary/nutrition.js";
import { COMMIT_FIELDS } from "../src/schemas.js";

describe("FatSecret response normalization", () => {
  it("normalizes both singleton and array food searches", () => {
    const singleton = normalizeFoodSearch({
      foods: { food: { food_id: "1", food_name: "Apple" } }
    });
    const array = normalizeFoodSearch({
      foods: {
        food: [
          { food_id: "1", food_name: "Apple" },
          { food_id: "2", food_name: "Pear" }
        ]
      }
    });
    expect(singleton).toHaveLength(1);
    expect(array.map((food) => food.food_name)).toEqual(["Apple", "Pear"]);
  });

  it("normalizes singleton servings and preserves absent nutrients as null", () => {
    const details = normalizeFoodDetails({
      food: {
        food_id: "1",
        food_name: "Apple",
        servings: {
          serving: {
            serving_id: "10",
            serving_description: "1 medium",
            calories: "95"
          }
        }
      }
    });
    expect(details.servings).toHaveLength(1);
    expect(details.servings[0]?.nutrients.calories).toBe("95");
    expect(details.servings[0]?.nutrients.protein).toBeNull();
  });

  it("excludes v5 derived serving zero because it cannot be logged", () => {
    const details = normalizeFoodDetails({
      food: {
        food_id: "1",
        food_name: "Brand food",
        servings: {
          serving: [
            { serving_id: "0", serving_description: "100 g", calories: "200" },
            { serving_id: "10", serving_description: "1 package", calories: "210" }
          ]
        }
      }
    });
    expect(details.servings.map((serving) => serving.serving_id)).toEqual(["10"]);
  });

  it("does not turn malformed nutrients into invented zeroes", () => {
    const details = normalizeFoodDetails({
      food: {
        food_id: "1",
        food_name: "Food",
        servings: {
          serving: {
            serving_id: "10",
            serving_description: "1 portion",
            calories: "not-a-number"
          }
        }
      }
    });
    expect(details.servings[0]?.nutrients.calories).toBe("not-a-number");
    expect(scaleNutrition(details.servings[0]!, "1").calories).toBeNull();
  });

  it("returns exactly the documented commit fields and null optional nutrients", () => {
    const entry = normalizeCommitEntry({
      food_entry: {
        date_int: "20000",
        food_entry_description: "1 medium Apple",
        food_entry_id: "900",
        food_entry_name: "Apple",
        food_id: "1",
        meal: "lunch",
        number_of_units: "1",
        serving_id: "10",
        calories: "95",
        undocumented: "remove me"
      }
    });
    expect(Object.keys(entry)).toEqual([...COMMIT_FIELDS]);
    expect(entry.calories).toBe("95");
    expect(entry.calcium).toBeNull();
    expect(entry).not.toHaveProperty("undocumented");
  });
});
