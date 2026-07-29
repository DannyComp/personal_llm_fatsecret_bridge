import { BridgeError } from "../errors.js";

const MILLISECONDS_PER_DAY = 86_400_000;

export function dateToFatSecretInt(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new BridgeError("INVALID_DATE", "Date must use YYYY-MM-DD.", 400, false);
  }
  const [year, month, day] = isoDate.split("-").map(Number);
  const milliseconds = Date.UTC(year!, month! - 1, day!);
  const parsed = new Date(milliseconds);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month! - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new BridgeError("INVALID_DATE", "The supplied date does not exist.", 400, false);
  }
  return String(Math.floor(milliseconds / MILLISECONDS_PER_DAY));
}
