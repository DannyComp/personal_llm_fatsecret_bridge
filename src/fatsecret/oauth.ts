import { createHmac, randomBytes } from "node:crypto";

export type ParameterPair = readonly [string, string];

export interface OAuthCredentials {
  consumerKey: string;
  consumerSecret: string;
  token?: string;
  tokenSecret?: string;
}

export interface OAuthRuntime {
  nonce?: () => string;
  timestamp?: () => string;
}

export function percentEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

export function normalizedParameterString(parameters: readonly ParameterPair[]): string {
  return parameters
    .filter(([key]) => key !== "oauth_signature")
    .map(([key, value]) => [percentEncode(key), percentEncode(value)] as const)
    .sort(([leftKey, leftValue], [rightKey, rightValue]) => {
      const keyOrder = leftKey.localeCompare(rightKey);
      return keyOrder === 0 ? leftValue.localeCompare(rightValue) : keyOrder;
    })
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

export function signatureBaseString(
  method: string,
  url: string,
  parameters: readonly ParameterPair[]
): string {
  const parsedUrl = new URL(url);
  parsedUrl.search = "";
  parsedUrl.hash = "";
  const normalizedUrl = parsedUrl.toString().replace(/\/$/, "");
  return [
    method.toUpperCase(),
    percentEncode(normalizedUrl),
    percentEncode(normalizedParameterString(parameters))
  ].join("&");
}

export function hmacSha1Signature(
  baseString: string,
  consumerSecret: string,
  tokenSecret = ""
): string {
  const key = `${percentEncode(consumerSecret)}&${percentEncode(tokenSecret)}`;
  return createHmac("sha1", key).update(baseString).digest("base64");
}

export function authorizationHeader(parameters: readonly ParameterPair[]): string {
  const oauthParameters = parameters
    .filter(([key]) => key.startsWith("oauth_"))
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${percentEncode(key)}="${percentEncode(value)}"`)
    .join(", ");
  return `OAuth ${oauthParameters}`;
}

export class OAuth1Signer {
  private readonly nonce: () => string;
  private readonly timestamp: () => string;

  constructor(
    private readonly credentials: OAuthCredentials,
    runtime: OAuthRuntime = {}
  ) {
    this.nonce = runtime.nonce ?? (() => randomBytes(16).toString("hex"));
    this.timestamp =
      runtime.timestamp ?? (() => Math.floor(Date.now() / 1000).toString());
  }

  sign(
    method: string,
    url: string,
    requestParameters: readonly ParameterPair[] = [],
    extraOAuthParameters: readonly ParameterPair[] = []
  ): { header: string; oauthParameters: ParameterPair[] } {
    const oauthParameters: ParameterPair[] = [
      ["oauth_consumer_key", this.credentials.consumerKey],
      ["oauth_nonce", this.nonce()],
      ["oauth_signature_method", "HMAC-SHA1"],
      ["oauth_timestamp", this.timestamp()],
      ["oauth_version", "1.0"],
      ...extraOAuthParameters
    ];
    if (this.credentials.token) {
      oauthParameters.push(["oauth_token", this.credentials.token]);
    }

    const baseString = signatureBaseString(method, url, [
      ...requestParameters,
      ...oauthParameters
    ]);
    const signature = hmacSha1Signature(
      baseString,
      this.credentials.consumerSecret,
      this.credentials.tokenSecret
    );
    oauthParameters.push(["oauth_signature", signature]);
    return {
      header: authorizationHeader(oauthParameters),
      oauthParameters
    };
  }
}
