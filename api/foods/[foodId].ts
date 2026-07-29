import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { getFatSecretClient } from "../../src/dependencies.js";
import { methodNotAllowed, protectedRoute } from "../../src/http.js";

const querySchema = z
  .object({
    foodId: z.string().regex(/^\d+$/),
    region: z.string().regex(/^[A-Z]{2}$/).optional(),
    language: z.string().regex(/^[a-z]{2}$/).optional()
  })
  .strict();

export default protectedRoute(
  async (request: VercelRequest, response: VercelResponse) => {
    if (request.method !== "GET") {
      return methodNotAllowed(response, ["GET"]);
    }
    const query = querySchema.parse(request.query);
    const food = await getFatSecretClient().getFood(query.foodId, {
      ...(query.region ? { region: query.region } : {}),
      ...(query.language ? { language: query.language } : {})
    });
    return response.status(200).json({ food });
  }
);
