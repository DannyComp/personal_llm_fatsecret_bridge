import { timingSafeEqual } from "node:crypto";
import { BridgeError } from "./errors.js";

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    timingSafeEqual(leftBuffer, leftBuffer);
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function requireBearer(
  authorization: string | string[] | undefined,
  expectedApiKey: string
): void {
  const header = Array.isArray(authorization) ? authorization[0] : authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new BridgeError("UNAUTHORIZED", "A valid bridge API key is required.", 401);
  }

  const supplied = header.slice("Bearer ".length);
  if (!constantTimeEqual(supplied, expectedApiKey)) {
    throw new BridgeError("UNAUTHORIZED", "A valid bridge API key is required.", 401);
  }
}
