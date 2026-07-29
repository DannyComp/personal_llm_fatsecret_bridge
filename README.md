# FatSecret GPT Bridge

A private, phone-usable Custom GPT workflow that analyses a meal photo in ChatGPT, resolves foods and servings through FatSecret, previews the whole meal, and logs it only after explicit confirmation.

The bridge uses Vercel serverless functions, FatSecret three-legged OAuth 1.0, and Upstash Redis. It does **not** use the OpenAI API and does not need an OpenAI API key. The desktop is needed for initial setup and deployment; ordinary use happens in the ChatGPT phone app.

## What is included

- Strict TypeScript request and response validation.
- FatSecret OAuth 1.0 HMAC-SHA1 signing.
- US-only basic search plus a separately documented Premier-localized mode.
- Thirty-minute immutable previews.
- Per-item Redis state and commit locking.
- Retry-safe partial batch recovery.
- A conservative `writing`/`uncertain` state: if a write may have reached FatSecret but its response was lost, the bridge refuses to replay it automatically.
- Exact successful commit envelope: `food_entries.food_entry[]`, with every documented field and missing optional nutrients as `null`.
- Custom GPT instructions and two standalone Action OpenAPI files.

## Quick start

Follow [SETUP.md](./SETUP.md). The local `.env` contains blank placeholders and is ignored by Git.

Useful commands:

```bash
pnpm install
pnpm check
pnpm fatsecret:authorize
pnpm fatsecret:smoke-search -- "banana"
```

Automated tests never create a real diary entry. The smoke command is read-only.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Secret-free configuration readiness |
| `POST /api/foods/search` | Strict normalized food search |
| `GET /api/foods/:foodId` | Exact normalized servings |
| `POST /api/diary/preview` | Resolve a complete meal and issue a 30-minute token |
| `POST /api/diary/commit` | Commit only the immutable token payload |

All endpoints except health require `Authorization: Bearer <BRIDGE_API_KEY>`.

## Reliability boundary

FatSecret's create endpoint does not provide a caller-supplied idempotency key. The bridge therefore writes an item-level `writing` marker before calling FatSecret and a `completed` entry afterward. Normal retries and concurrent requests do not duplicate completed items. In the narrow crash/network ambiguity between FatSecret accepting a write and the bridge saving its response, the item remains uncertain and is **not** automatically replayed; the user must check the diary. This favors avoiding duplicate entries over unattended completion.
