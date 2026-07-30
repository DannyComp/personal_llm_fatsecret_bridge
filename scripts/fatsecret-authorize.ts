import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { OAuth1Signer } from "../src/fatsecret/oauth.js";

const REQUEST_TOKEN_URL = "https://authentication.fatsecret.com/oauth/request_token";
const AUTHORIZE_URL = "https://authentication.fatsecret.com/oauth/authorize";
const ACCESS_TOKEN_URL = "https://authentication.fatsecret.com/oauth/access_token";

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Set ${name} in .env before running this command.`);
  }
  return value;
}

async function requestOAuth(
  method: "GET" | "POST",
  url: string,
  signer: OAuth1Signer,
  oauthParameters: readonly (readonly [string, string])[]
): Promise<URLSearchParams> {
  const signed = signer.sign(method, url, [], oauthParameters);
  const encodedOAuthParameters = new URLSearchParams();
  for (const [key, value] of signed.oauthParameters) {
    encodedOAuthParameters.append(key, value);
  }
  const requestUrl = method === "GET"
    ? `${url}?${encodedOAuthParameters.toString()}`
    : url;
  const response = await fetch(requestUrl, {
    method,
    headers: {
      Accept: "application/x-www-form-urlencoded",
      ...(method === "POST"
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : {})
    },
    ...(method === "POST"
      ? { body: encodedOAuthParameters.toString() }
      : {})
  });
  const text = await response.text();
  if (!response.ok) {
    const errorParameters = new URLSearchParams(text);
    const safeDetails = [
      errorParameters.get("oauth_problem"),
      errorParameters.get("oauth_problem_advice"),
      errorParameters.get("error"),
      errorParameters.get("error_description")
    ].filter((value): value is string => Boolean(value));
    const details = safeDetails.length > 0
      ? `: ${safeDetails.join(" — ")}`
      : "";
    throw new Error(
      `FatSecret OAuth failed with HTTP ${response.status} ${response.statusText}${details}.`
    );
  }
  return new URLSearchParams(text);
}

async function main(): Promise<void> {
  const consumerKey = requiredEnvironment("FATSECRET_CONSUMER_KEY");
  const consumerSecret = requiredEnvironment("FATSECRET_CONSUMER_SECRET");
  const consumerSigner = new OAuth1Signer({ consumerKey, consumerSecret });

  const requestTokenResponse = await requestOAuth("POST", REQUEST_TOKEN_URL, consumerSigner, [
    ["oauth_callback", "oob"]
  ]);
  const requestToken = requestTokenResponse.get("oauth_token");
  const requestTokenSecret = requestTokenResponse.get("oauth_token_secret");
  if (!requestToken || !requestTokenSecret) {
    throw new Error("FatSecret did not return a request token.");
  }

  stdout.write(
    `\nOpen this URL, sign in to FatSecret, and authorize the application:\n\n${AUTHORIZE_URL}?oauth_token=${encodeURIComponent(requestToken)}\n\n`
  );
  const terminal = createInterface({ input: stdin, output: stdout });
  const verifier = (await terminal.question("Paste the verifier/PIN: ")).trim();
  terminal.close();
  if (!verifier) throw new Error("A verifier/PIN is required.");

  const accessSigner = new OAuth1Signer({
    consumerKey,
    consumerSecret,
    token: requestToken,
    tokenSecret: requestTokenSecret
  });
  const accessTokenResponse = await requestOAuth("GET", ACCESS_TOKEN_URL, accessSigner, [
    ["oauth_verifier", verifier]
  ]);
  const accessToken = accessTokenResponse.get("oauth_token");
  const accessTokenSecret = accessTokenResponse.get("oauth_token_secret");
  if (!accessToken || !accessTokenSecret) {
    throw new Error("FatSecret did not return an access token.");
  }

  stdout.write(
    "\nAuthorization succeeded. Paste these values into your local .env file. " +
      "Do not paste them into ChatGPT or commit them:\n\n" +
      `FATSECRET_ACCESS_TOKEN=${accessToken}\n` +
      `FATSECRET_ACCESS_TOKEN_SECRET=${accessTokenSecret}\n`
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Authorization failed.";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
