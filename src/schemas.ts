import { z } from "zod";

const decimalString = z
  .string()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/)
  .refine((value) => Number(value) > 0, "Must be greater than zero.");

export const localizationSchema = z
  .object({
    region: z.string().regex(/^[A-Z]{2}$/).optional(),
    language: z.string().regex(/^[a-z]{2}$/).optional()
  })
  .strict();

export const foodSearchSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
    page_number: z.number().int().min(0).max(100).default(0),
    max_results: z.number().int().min(1).max(50).default(10),
    region: z.string().regex(/^[A-Z]{2}$/).optional(),
    language: z.string().regex(/^[a-z]{2}$/).optional()
  })
  .strict();

export const foodDetailsQuerySchema = localizationSchema;

export const mealSchema = z.enum(["breakfast", "lunch", "dinner", "other"]);

export const previewRequestSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    meal: mealSchema,
    items: z
      .array(
        z
          .object({
            food_id: z.string().regex(/^\d+$/),
            serving_id: z.string().regex(/^\d+$/),
            number_of_units: decimalString,
            food_entry_name: z.string().trim().min(1).max(255).optional()
          })
          .strict()
      )
      .min(1)
      .max(25),
    region: z.string().regex(/^[A-Z]{2}$/).optional(),
    language: z.string().regex(/^[a-z]{2}$/).optional()
  })
  .strict();

export const commitRequestSchema = z
  .object({
    confirmation_token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/)
  })
  .strict();

export const COMMIT_FIELDS = [
  "calcium",
  "calories",
  "carbohydrate",
  "cholesterol",
  "date_int",
  "fat",
  "fiber",
  "food_entry_description",
  "food_entry_id",
  "food_entry_name",
  "food_id",
  "iron",
  "meal",
  "monounsaturated_fat",
  "number_of_units",
  "polyunsaturated_fat",
  "potassium",
  "protein",
  "saturated_fat",
  "serving_id",
  "sodium",
  "sugar",
  "vitamin_a",
  "vitamin_c"
] as const;

const nullableScalar = z.string().nullable();

export const commitEntrySchema = z
  .object({
    calcium: nullableScalar,
    calories: nullableScalar,
    carbohydrate: nullableScalar,
    cholesterol: nullableScalar,
    date_int: z.string(),
    fat: nullableScalar,
    fiber: nullableScalar,
    food_entry_description: z.string(),
    food_entry_id: z.string(),
    food_entry_name: z.string(),
    food_id: z.string(),
    iron: nullableScalar,
    meal: z.string(),
    monounsaturated_fat: nullableScalar,
    number_of_units: z.string(),
    polyunsaturated_fat: nullableScalar,
    potassium: nullableScalar,
    protein: nullableScalar,
    saturated_fat: nullableScalar,
    serving_id: z.string(),
    sodium: nullableScalar,
    sugar: nullableScalar,
    vitamin_a: nullableScalar,
    vitamin_c: nullableScalar
  })
  .strict();

export const commitResponseSchema = z
  .object({
    food_entries: z
      .object({
        food_entry: z.array(commitEntrySchema)
      })
      .strict()
  })
  .strict();

export type FoodSearchInput = z.infer<typeof foodSearchSchema>;
export type PreviewRequest = z.infer<typeof previewRequestSchema>;
export type CommitResponse = z.infer<typeof commitResponseSchema>;
export type CommitEntry = z.infer<typeof commitEntrySchema>;
