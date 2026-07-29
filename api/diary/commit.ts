import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getFatSecretClient, getPreviewStore } from "../../src/dependencies.js";
import { commitMeal } from "../../src/diary/service.js";
import {
  methodNotAllowed,
  parseJsonBody,
  protectedRoute,
  requireJsonContentType
} from "../../src/http.js";
import { commitRequestSchema, commitResponseSchema } from "../../src/schemas.js";

export default protectedRoute(
  async (request: VercelRequest, response: VercelResponse) => {
    if (request.method !== "POST") {
      return methodNotAllowed(response, ["POST"]);
    }
    requireJsonContentType(request);
    const input = commitRequestSchema.parse(parseJsonBody(request));
    const committed = await commitMeal(
      getFatSecretClient(),
      getPreviewStore(),
      input.confirmation_token
    );
    const strictResponse = commitResponseSchema.parse(committed);
    return response.status(200).json(strictResponse);
  }
);
