import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const configSchema = z.object({
  FATSECRET_CONSUMER_KEY: z.string().min(1),
  FATSECRET_CONSUMER_SECRET: z.string().min(1),
  FATSECRET_ACCESS_TOKEN: z.string().min(1),
  FATSECRET_ACCESS_TOKEN_SECRET: z.string().min(1),
  BRIDGE_API_KEY: z.string().min(24),
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  FATSECRET_LOCALIZATION_ENABLED: booleanString,
  DEFAULT_REGION: z.string().regex(/^[A-Z]{2}$/).default("US"),
  DEFAULT_LANGUAGE: z.string().regex(/^[a-z]{2}$/).default("en")
});

export type AppConfig = z.infer<typeof configSchema>;

let cachedConfig: AppConfig | undefined;

export function getConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  if (env === process.env && cachedConfig) {
    return cachedConfig;
  }

  const config = configSchema.parse(env);
  if (env === process.env) {
    cachedConfig = config;
  }
  return config;
}

export function configurationReadiness(env: NodeJS.ProcessEnv = process.env) {
  const required = [
    "FATSECRET_CONSUMER_KEY",
    "FATSECRET_CONSUMER_SECRET",
    "FATSECRET_ACCESS_TOKEN",
    "FATSECRET_ACCESS_TOKEN_SECRET",
    "BRIDGE_API_KEY",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN"
  ] as const;

  const configured = Object.fromEntries(
    required.map((key) => [key.toLowerCase(), Boolean(env[key]?.trim())])
  );
  const localizationEnabled = env.FATSECRET_LOCALIZATION_ENABLED === "true";

  return {
    ready: Object.values(configured).every(Boolean),
    configured,
    localization: localizationEnabled ? "premier" : "basic_us_only"
  };
}

export function resetConfigForTests(): void {
  cachedConfig = undefined;
}
