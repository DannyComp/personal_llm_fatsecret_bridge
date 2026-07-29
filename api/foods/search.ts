import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getFatSecretClient } from "../../src/dependencies.js";
import {
  methodNotAllowed,
  parseJsonBody,
  protectedRoute,
  requireJsonContentType
} from "../../src/http.js";
import { foodSearchSchema } from "../../src/schemas.js";

export default protectedRoute(
  async (request: VercelRequest, response: VercelResponse) => {
    if (request.method !== "POST") {
      return methodNotAllowed(response, ["POST"]);
    }
    requireJsonContentType(request);
    const input = foodSearchSchema.parse(parseJsonBody(request));
    const foods = await getFatSecretClient().searchFoods(input);
    return response.status(200).json({
      foods
    });
  }
);
