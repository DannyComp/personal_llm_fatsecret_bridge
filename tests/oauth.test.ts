import { describe, expect, it } from "vitest";
import {
  OAuth1Signer,
  hmacSha1Signature,
  normalizedParameterString,
  percentEncode,
  signatureBaseString,
  type ParameterPair
} from "../src/fatsecret/oauth.js";

describe("OAuth 1.0", () => {
  it("uses RFC 3986 percent encoding", () => {
    expect(percentEncode("Ladies + Gentlemen")).toBe("Ladies%20%2B%20Gentlemen");
    expect(percentEncode("An encoded string!")).toBe("An%20encoded%20string%21");
  });

  it("normalizes and signs the RFC 5849 example", () => {
    const parameters: ParameterPair[] = [
      ["b5", "=%3D"],
      ["a3", "a"],
      ["c@", ""],
      ["a2", "r b"],
      ["oauth_consumer_key", "9djdj82h48djs9d2"],
      ["oauth_token", "kkk9d7dh3k39sjv7"],
      ["oauth_signature_method", "HMAC-SHA1"],
      ["oauth_timestamp", "137131201"],
      ["oauth_nonce", "7d8f3e4a"],
      ["c2", ""],
      ["a3", "2 q"]
    ];
    expect(normalizedParameterString(parameters)).toBe(
      "a2=r%20b&a3=2%20q&a3=a&b5=%3D%253D&c%40=&c2=&" +
        "oauth_consumer_key=9djdj82h48djs9d2&oauth_nonce=7d8f3e4a&" +
        "oauth_signature_method=HMAC-SHA1&oauth_timestamp=137131201&" +
        "oauth_token=kkk9d7dh3k39sjv7"
    );
    const base = signatureBaseString("POST", "http://example.com/request", parameters);
    expect(hmacSha1Signature(base, "j49sk3j29djd", "dh893hdasih9")).toBe(
      "r6/TJjbCOr97/+UU0NsvSne7s5g="
    );
  });

  it("creates a deterministic OAuth Authorization header", () => {
    const signer = new OAuth1Signer(
      {
        consumerKey: "consumer",
        consumerSecret: "secret",
        token: "token",
        tokenSecret: "token-secret"
      },
      { nonce: () => "nonce", timestamp: () => "123" }
    );
    const result = signer.sign("GET", "https://example.com/resource", [["q", "rice"]]);
    expect(result.header).toContain('oauth_consumer_key="consumer"');
    expect(result.header).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(result.header).toContain("oauth_signature=");
    expect(result.header).not.toContain("token-secret");
  });
});
