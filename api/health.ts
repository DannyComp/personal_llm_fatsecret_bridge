import type { VercelRequest, VercelResponse } from "@vercel/node";
import { configurationReadiness } from "../src/config.js";
import { methodNotAllowed, publicRoute } from "../src/http.js";

export default publicRoute((request: VercelRequest, response: VercelResponse) => {
  if (request.method !== "GET") {
    return methodNotAllowed(response, ["GET"]);
  }
  const readiness = configurationReadiness();
  return response.status(readiness.ready ? 200 : 503).json({
    status: readiness.ready ? "ok" : "not_ready",
    configuration: readiness
  });
});
