import { ZodError } from "zod";

export interface ErrorBody {
  error: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export class BridgeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly retryable = false
  ) {
    super(message);
    this.name = "BridgeError";
  }
}

export function toBridgeError(error: unknown): BridgeError {
  if (error instanceof BridgeError) {
    return error;
  }
  if (error instanceof ZodError) {
    return new BridgeError(
      "INVALID_REQUEST",
      "The request did not match the required schema.",
      400,
      false
    );
  }
  return new BridgeError(
    "INTERNAL_ERROR",
    "The bridge could not complete the request.",
    500,
    true
  );
}

export function errorBody(error: BridgeError): ErrorBody {
  return {
    error: {
      code: error.code,
      message: error.message,
      retryable: error.retryable
    }
  };
}
