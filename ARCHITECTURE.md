# Architecture

## Diagram

```mermaid
flowchart LR
  A[Claude, Cursor, other MCP clients] -->|Streamable HTTP, bearer token| M[/mcp/]
  W[Genie web page] -->|session cookie| C[/api/chat: Genie agent/]
  W -->|session cookie| R[/REST API/]
  C -->|in-memory MCP| S[MCP server: 8 tools]
  M --> S
  S --> K[Commerce service]
  R --> K
  K --> G[rules.ts guardrails]
  K --> D[(Postgres)]
  C --> L[LLM]
```

One Next.js application holds all three pieces, so there is one thing to deploy.

| File | Job |
|---|---|
| `lib/rules.ts` | Every safety rule, as pure functions |
| `lib/commerce.ts` | Search, cart, preview, order, tracking |
| `lib/mcp.ts` | The eight MCP tools with typed schemas |
| `lib/agent.ts` | Genie: prompt, MCP client, approval gate |
| `lib/auth.ts` | Passwords, tokens, profiles |
| `app/` | HTTP routes and the web page |

## Data model

- `users`: login and profile (diet, allergens, city, location, budget)
- `tokens`: hashed bearer and session tokens with an expiry
- `restaurants`, `dishes`: the contest dataset
- `cart_items`: one row per user and dish; a cart holds one restaurant
- `previews`: single-use confirmation ids tied to a cart fingerprint
- `orders`: item snapshot, total, ETA, placed and cancelled times

## How ordering stays safe

1. **The confirmation id lives in code.** `place_order` needs an id that exists, belongs to this user, is unused,
   is under 10 minutes old and matches the current cart. The row is locked while spending it.
2. **Rules are re-checked** on add, preview and place: allergens, diet, open restaurant, city.
3. **Above ₹2,000** `place_order` also needs `confirm_high_value`; Genie additionally requires two yeses.
4. **Genie waits for yes.** It cannot place an order unless a clear yes arrived after the preview was shown.
5. **Restrictions said in chat** ("no peanuts") are detected in code and can only tighten the profile.
6. **Prompt injection:** restaurant descriptions are never read out of the database, so they never reach a model.

## Trade-offs and limits

- External MCP clients talk to their own user, so the server cannot see the "yes". It enforces the preview step
  and the high-value flag, and relies on the client to ask.
- Order status is computed from elapsed time, so no background worker is needed.
- ETA is preparation time plus straight-line distance at about 20 km/h.
- "Closed" means `is_open: false` in the dataset. `open_hours` is not applied, so tests run at any hour.
- Chat restriction detection is pattern matching; unusual phrasing is left to the profile and the model.
- The chat history comes from the browser. A user could forge their own "yes", but only for their own order,
  and the server still checks the confirmation id.
- No rate limiting yet on sign-up, chat or the eval token endpoint.
