import type { AppConfig } from "../config.js";
import { BridgeError } from "../errors.js";
import type { FoodSearchInput } from "../schemas.js";
import { normalizeFoodDetails, normalizeFoodSearch } from "./normalize.js";
import { OAuth1Signer, type ParameterPair } from "./oauth.js";

const FATSECRET_BASE_URL = "https://platform.fatsecret.com";

export class FatSecretRequestError extends BridgeError {
  constructor(
    code: string,
    message: string,
    status: number,
    retryable: boolean,
    public readonly outcomeUnknown = false
  ) {
    super(code, message, status, retryable);
    this.name = "FatSecretRequestError";
  }
}

export interface EntryCreateInput {
  food_id: string;
  food_entry_name: string;
  serving_id: string;
  number_of_units: string;
  meal: string;
  date: string;
}

export interface LocalizationInput {
  region?: string;
  language?: string;
}

function pairsToSearchParams(pairs: readonly ParameterPair[]): URLSearchParams {
  const parameters = new URLSearchParams();
  for (const [key, value] of pairs) parameters.append(key, value);
  return parameters;
}

function assertLocalizationAllowed(
  config: AppConfig,
  localization: LocalizationInput
): Required<LocalizationInput> | undefined {
  const requested = Boolean(localization.region || localization.language);
  if (requested && !config.FATSECRET_LOCALIZATION_ENABLED) {
    throw new BridgeError(
      "LOCALIZATION_NOT_ENABLED",
      "This bridge is configured for basic US-only FatSecret access.",
      400,
      false
    );
  }
  if (!config.FATSECRET_LOCALIZATION_ENABLED) return undefined;
  return {
    region: localization.region ?? config.DEFAULT_REGION,
    language: localization.language ?? config.DEFAULT_LANGUAGE
  };
}

export class FatSecretClient {
  private readonly signer: OAuth1Signer;

  constructor(
    private readonly config: AppConfig,
    private readonly fetchImplementation: typeof fetch = fetch
  ) {
    this.signer = new OAuth1Signer({
      consumerKey: config.FATSECRET_CONSUMER_KEY,
      consumerSecret: config.FATSECRET_CONSUMER_SECRET,
      token: config.FATSECRET_ACCESS_TOKEN,
      tokenSecret: config.FATSECRET_ACCESS_TOKEN_SECRET
    });
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    parameters: ParameterPair[],
    writeRequest = false
  ): Promise<unknown> {
    const url = `${FATSECRET_BASE_URL}${path}`;
    const signed = this.signer.sign(method, url, parameters);
    const options: RequestInit = {
      method,
      headers: {
        Authorization: signed.header,
        Accept: "application/json"
      }
    };
    let requestUrl = url;
    if (method === "GET") {
      requestUrl = `${url}?${pairsToSearchParams(parameters).toString()}`;
    } else {
      options.headers = {
        ...options.headers,
        "Content-Type": "application/x-www-form-urlencoded"
      };
      options.body = pairsToSearchParams(parameters).toString();
    }

    let response: Response;
    try {
      response = await this.fetchImplementation(requestUrl, options);
    } catch {
      throw new FatSecretRequestError(
        "FATSECRET_NETWORK_ERROR",
        "FatSecret could not be reached.",
        502,
        true,
        writeRequest
      );
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new FatSecretRequestError(
        "MALFORMED_FATSECRET_RESPONSE",
        "FatSecret returned an unreadable response.",
        502,
        true,
        writeRequest && response.ok
      );
    }

    if (!response.ok) {
      const retryable = response.status === 429 || response.status >= 500;
      throw new FatSecretRequestError(
        response.status === 429 ? "FATSECRET_RATE_LIMITED" : "FATSECRET_REJECTED",
        response.status === 429
          ? "FatSecret rate-limited the request."
          : "FatSecret rejected the request.",
        response.status === 429 ? 429 : 502,
        retryable,
        false
      );
    }

    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body
    ) {
      throw new FatSecretRequestError(
        "FATSECRET_REJECTED",
        "FatSecret rejected the request.",
        502,
        false,
        false
      );
    }
    return body;
  }

  async searchFoods(input: FoodSearchInput) {
    const localization = assertLocalizationAllowed(this.config, {
      ...(input.region ? { region: input.region } : {}),
      ...(input.language ? { language: input.language } : {})
    });
    const parameters: ParameterPair[] = [
      ["search_expression", input.query],
      ["page_number", String(input.page_number)],
      ["max_results", String(input.max_results)],
      ["format", "json"]
    ];
    if (localization) {
      parameters.push(["region", localization.region], ["language", localization.language]);
    }
    const raw = await this.request("GET", "/rest/foods/search/v1", parameters);
    return normalizeFoodSearch(raw);
  }

  async getFood(foodId: string, input: LocalizationInput = {}) {
    const localization = assertLocalizationAllowed(this.config, input);
    const parameters: ParameterPair[] = [
      ["food_id", foodId],
      ["format", "json"]
    ];
    if (localization) {
      parameters.push(["region", localization.region], ["language", localization.language]);
    }
    const raw = await this.request("GET", "/rest/food/v5", parameters);
    return normalizeFoodDetails(raw);
  }

  async createEntry(input: EntryCreateInput): Promise<unknown> {
    const parameters = Object.entries({
      food_id: input.food_id,
      food_entry_name: input.food_entry_name,
      serving_id: input.serving_id,
      number_of_units: input.number_of_units,
      meal: input.meal,
      date: input.date,
      format: "json"
    }) as ParameterPair[];
    return this.request("POST", "/rest/food-entries/v1", parameters, true);
  }
}
