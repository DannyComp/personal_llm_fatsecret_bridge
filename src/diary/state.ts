import { randomBytes } from "node:crypto";
import { Redis } from "@upstash/redis";
import type { CommitEntry } from "../schemas.js";
import type { NutritionValues } from "./nutrition.js";

export const PREVIEW_TTL_SECONDS = 30 * 60;
const LOCK_TTL_SECONDS = 120;

export type ItemStatus = "pending" | "writing" | "completed" | "uncertain";

export interface StoredPreviewItem {
  status: ItemStatus;
  request: {
    food_id: string;
    food_entry_name: string;
    serving_id: string;
    number_of_units: string;
    meal: string;
    date: string;
  };
  preview: {
    food_name: string;
    food_entry_name: string;
    serving_description: string;
    number_of_units: string;
    nutrients: NutritionValues;
  };
  completed_entry?: CommitEntry;
}

export interface PreviewState {
  version: 1;
  created_at: string;
  expires_at: string;
  date: string;
  date_int: string;
  meal: string;
  items: StoredPreviewItem[];
  totals: NutritionValues;
}

export interface PreviewStore {
  create(state: PreviewState): Promise<string>;
  get(token: string): Promise<PreviewState | null>;
  put(token: string, state: PreviewState): Promise<void>;
  acquireLock(token: string): Promise<string | null>;
  releaseLock(token: string, lockId: string): Promise<void>;
}

function previewKey(token: string): string {
  return `fatsecret:preview:${token}`;
}

function lockKey(token: string): string {
  return `fatsecret:preview-lock:${token}`;
}

export class RedisPreviewStore implements PreviewStore {
  constructor(private readonly redis: Redis) {}

  static fromEnvironment(url: string, token: string): RedisPreviewStore {
    return new RedisPreviewStore(new Redis({ url, token }));
  }

  async create(state: PreviewState): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    await this.redis.set(previewKey(token), state, { ex: PREVIEW_TTL_SECONDS });
    return token;
  }

  async get(token: string): Promise<PreviewState | null> {
    return this.redis.get<PreviewState>(previewKey(token));
  }

  async put(token: string, state: PreviewState): Promise<void> {
    const remainingSeconds = Math.ceil(
      (new Date(state.expires_at).getTime() - Date.now()) / 1000
    );
    if (remainingSeconds <= 0) return;
    await this.redis.set(previewKey(token), state, { ex: remainingSeconds });
  }

  async acquireLock(token: string): Promise<string | null> {
    const lockId = randomBytes(16).toString("hex");
    const result = await this.redis.set(lockKey(token), lockId, {
      nx: true,
      ex: LOCK_TTL_SECONDS
    });
    return result === "OK" ? lockId : null;
  }

  async releaseLock(token: string, lockId: string): Promise<void> {
    await this.redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      [lockKey(token)],
      [lockId]
    );
  }
}

interface MemoryRecord {
  state: PreviewState;
  expiresAtMs: number;
}

export class InMemoryPreviewStore implements PreviewStore {
  private readonly records = new Map<string, MemoryRecord>();
  private readonly locks = new Map<string, string>();
  private nextToken = 0;

  constructor(private readonly now: () => number = Date.now) {}

  async create(state: PreviewState): Promise<string> {
    const token = `test_confirmation_token_${++this.nextToken}`.padEnd(32, "x");
    this.records.set(token, {
      state: structuredClone(state),
      expiresAtMs: new Date(state.expires_at).getTime()
    });
    return token;
  }

  async get(token: string): Promise<PreviewState | null> {
    const record = this.records.get(token);
    if (!record || record.expiresAtMs <= this.now()) {
      this.records.delete(token);
      return null;
    }
    return structuredClone(record.state);
  }

  async put(token: string, state: PreviewState): Promise<void> {
    if (new Date(state.expires_at).getTime() <= this.now()) return;
    this.records.set(token, {
      state: structuredClone(state),
      expiresAtMs: new Date(state.expires_at).getTime()
    });
  }

  async acquireLock(token: string): Promise<string | null> {
    if (this.locks.has(token)) return null;
    const lockId = `lock-${token}`;
    this.locks.set(token, lockId);
    return lockId;
  }

  async releaseLock(token: string, lockId: string): Promise<void> {
    if (this.locks.get(token) === lockId) this.locks.delete(token);
  }
}
