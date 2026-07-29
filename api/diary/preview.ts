import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getFatSecretClient, getPreviewStore } from "../../src/dependencies.js";
import { createMealPreview } from "../../src/diary/service.js";
import {
  methodNotAllowed,
  parseJsonBody,
  protectedRoute,
  requireJsonContentType
} from "../../src/http.js";
import { previewRequestSchema } from "../../src/schemas.js";

export default protectedRoute(
  async (request: VercelRequest, response: VercelResponse) => {
    if (request.method !== "POST") {
      return methodNotAllowed(response, ["POST"]);
    }
    requireJsonContentType(request);
    const input = previewRequestSchema.parse(parseJsonBody(request));
    const result = await createMealPreview(
      getFatSecretClient(),
      getPreviewStore(),
      input
    );
    return response.status(200).json(result);
  }
);
