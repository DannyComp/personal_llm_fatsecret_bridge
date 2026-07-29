# Setup

Never paste credentials into ChatGPT. Enter them only in the local `.env`, provider secret settings, and the Custom GPT Action authentication field described below.

## 1. Prerequisites

- Node.js 22 and pnpm.
- ChatGPT Plus with permission to create a private Custom GPT.
- A FatSecret account and FatSecret Platform developer account.
- Vercel and Upstash accounts.

## 2. Register the FatSecret application

1. Sign in to the FatSecret Platform developer portal.
2. Register an application for personal/non-commercial use as appropriate.
3. Request OAuth 1.0 Consumer Key and Shared Secret credentials and access to the food diary methods.
4. If you need country/language selection, separately request Premier localization. Basic access must remain US-only.
5. Put the Consumer Key and Shared Secret in `.env`:

```dotenv
FATSECRET_CONSUMER_KEY=
FATSECRET_CONSUMER_SECRET=
```

Do not put these values in the Custom GPT.

FatSecret references: [three-legged OAuth](https://platform.fatsecret.com/docs/guides/authentication/oauth1/three-legged), [OAuth 1.0 signing](https://platform.fatsecret.com/docs/guides/authentication/oauth1), and [`food_entry.create`](https://platform.fatsecret.com/docs/v1/food_entry.create#json).

## 3. Authorize the existing FatSecret user

Install dependencies, then run the interactive out-of-band flow:

```bash
pnpm install
pnpm fatsecret:authorize
```

The command prints a FatSecret authorization URL. Open it, approve access to the existing account, and paste the verifier/PIN into the terminal. Copy the resulting values directly from the terminal into `.env`:

```dotenv
FATSECRET_ACCESS_TOKEN=
FATSECRET_ACCESS_TOKEN_SECRET=
```

The authorization command intentionally never prints the consumer secret. Do not capture or commit its output.

## 4. Create Redis and the bridge API key

1. Create an Upstash Redis database.
2. Copy its REST URL and REST token into `.env`.
3. Generate a dedicated, random bridge key locally, for example:

```bash
openssl rand -base64 32
```

4. Put that value in `BRIDGE_API_KEY` in `.env`.

Complete local file:

```dotenv
FATSECRET_CONSUMER_KEY=
FATSECRET_CONSUMER_SECRET=
FATSECRET_ACCESS_TOKEN=
FATSECRET_ACCESS_TOKEN_SECRET=
BRIDGE_API_KEY=
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
FATSECRET_LOCALIZATION_ENABLED=false
DEFAULT_REGION=US
DEFAULT_LANGUAGE=en
```

Leave localization false unless FatSecret confirms the Premier entitlement.

## 5. Verify locally

```bash
pnpm check
pnpm fatsecret:smoke-search -- "banana"
```

The smoke search is read-only. No automated command creates a live diary entry.

## 6. Deploy to Vercel

Import this Git repository into Vercel or run the Vercel CLI from the project folder. Configure Node.js 22.

In Vercel Project Settings → Environment Variables, create the same variables shown above for **Production**. Enter the values directly in Vercel. The remote deployment cannot and should not read your local `.env`.

Deploy, then check:

```text
https://YOUR_VERCEL_DOMAIN/api/health
```

The health response reveals only readiness booleans and localization mode, never credential values.

## 7. Configure the private Custom GPT

1. In ChatGPT, create a GPT and keep its sharing setting **Only me**.
2. Paste the contents of `custom-gpt-instructions.md` into Instructions.
3. Choose one Action schema:
   - Use `openapi-basic.yaml` for ordinary US-only access.
   - Use `openapi-localized.yaml` only after Premier localization is enabled in FatSecret and `FATSECRET_LOCALIZATION_ENABLED=true`.
4. Replace `https://YOUR_VERCEL_DOMAIN` in that YAML with the deployed HTTPS origin.
5. Paste the chosen YAML into the GPT Action schema editor.
6. Set Action authentication to **API Key**, choose **Bearer** authentication, and enter only the value of `BRIDGE_API_KEY`.
7. Do not add any FatSecret or Upstash credential to the GPT.
8. Test health, search, food details, and preview. Do not test commit until you have inspected the preview and explicitly want a real diary entry.

The bridge API key is stored in the GPT Action configuration, not in the GPT instructions or a conversation.

OpenAI documents that GPT Actions accept API-key authentication through the GPT editor and encrypt the stored key: [GPT Action authentication](https://developers.openai.com/api/docs/actions/authentication#api-key-authentication).

## 8. First real meal

From the ChatGPT phone app:

1. Open the private GPT and attach a meal photo.
2. Answer its ingredient and portion questions.
3. Review every resolved food, serving, macro, and total.
4. Explicitly confirm only if the preview is correct.
5. Verify the returned entry descriptions/IDs in the FatSecret app.

If the GPT reports an uncertain write outcome, inspect FatSecret before doing anything else. Do not ask it to replay that item automatically.

## Secret rotation

When rotating `BRIDGE_API_KEY`, update Vercel first and immediately update the Custom GPT Action authentication. Rotate FatSecret and Upstash credentials in `.env` and Vercel only. Never commit `.env`.
