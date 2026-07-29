import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireBearer } from "./auth.js";
import { getConfig } from "./config.js";
import { BridgeError, errorBody, toBridgeError } from "./errors.js";

export type RouteHandler = (
  request: VercelRequest,
  response: VercelResponse
) => Promise<unknown> | unknown;

export function parseJsonBody(request: VercelRequest): unknown {
  if (typeof request.body === "string") {
    try {
      return JSON.parse(request.body) as unknown;
    } catch {
      return request.body;
    }
  }
  return request.body;
}

export function methodNotAllowed(response: VercelResponse, allowed: string[]): void {
  response.setHeader("Allow", allowed.join(", "));
  response.status(405).json({
    error: {
      code: "METHOD_NOT_ALLOWED",
      message: `Use ${allowed.join(" or ")} for this endpoint.`,
      retryable: false
    }
  });
}

export function protectedRoute(handler: RouteHandler): RouteHandler {
  return async (request, response) => {
    try {
      const config = getConfig();
      requireBearer(request.headers.authorization, config.BRIDGE_API_KEY);
      await handler(request, response);
    } catch (error) {
      const bridgeError = toBridgeError(error);
      response.status(bridgeError.status).json(errorBody(bridgeError));
    }
  };
}

export function publicRoute(handler: RouteHandler): RouteHandler {
  return async (request, response) => {
    try {
      await handler(request, response);
    } catch (error) {
      const bridgeError = toBridgeError(error);
      response.status(bridgeError.status).json(errorBody(bridgeError));
    }
  };
}

export function requireJsonContentType(request: VercelRequest): void {
  const contentType = request.headers["content-type"];
  const value = Array.isArray(contentType) ? contentType[0] : contentType;
  if (!value?.toLowerCase().startsWith("application/json")) {
    throw new BridgeError(
      "UNSUPPORTED_MEDIA_TYPE",
      "Content-Type must be application/json.",
      415,
      false
    );
  }
}
