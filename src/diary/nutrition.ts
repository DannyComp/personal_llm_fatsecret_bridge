import {
  NUTRIENT_FIELDS,
  type NormalizedServing,
  type NutrientField
} from "../fatsecret/normalize.js";

export type NutritionValues = Record<NutrientField, string | null>;

function formatNumber(value: number): string {
  return Number(value.toFixed(6)).toString();
}

export function scaleNutrition(
  serving: NormalizedServing,
  units: string
): NutritionValues {
  const multiplier = Number(units);
  return Object.fromEntries(
    NUTRIENT_FIELDS.map((field) => {
      const raw = serving.nutrients[field];
      if (raw === null) return [field, null];
      const amount = Number(raw);
      return [
        field,
        Number.isFinite(amount) ? formatNumber(amount * multiplier) : null
      ];
    })
  ) as NutritionValues;
}

export function sumNutrition(values: NutritionValues[]): NutritionValues {
  return Object.fromEntries(
    NUTRIENT_FIELDS.map((field) => {
      const present = values.map((value) => value[field]).filter((value) => value !== null);
      if (present.length !== values.length) return [field, null];
      return [
        field,
        formatNumber(present.reduce((total, value) => total + Number(value), 0))
      ];
    })
  ) as NutritionValues;
}
