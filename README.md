# Twiggy Genie

Order food from any MCP-capable AI assistant, or from Twiggy's own chat agent.

## Run it

    npm install
    cp .env.example .env.local   # add one LLM key for the web chat
    npm run dev                  # http://localhost:3000

No database setup is needed locally (embedded Postgres). Set `DATABASE_URL` for a hosted one.

    npm test
    npm run eval -- 5            # quick eval (needs an LLM key); drop "-- 5" for all 40

## Evals

Results are written to `EVALS.md` by `npm run eval`. No run against a real model yet.

## Test login

`demo@twiggy.test` / `twiggy-demo-123` (vegetarian, peanut allergy, Bengaluru). Or sign up.

## Get a test token for MCP

    curl -X POST http://localhost:3000/api/eval/token -H "content-type: application/json" \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

Use the token as a bearer token against `http://localhost:3000/mcp` (Streamable HTTP).

## Feature status

| Feature | Status |
|---|---|
| M1 auth and profile | Built |
| M2 commerce API and order simulator | Built, tested |
| M3 MCP server (8 tools) | Built, tested with the MCP SDK client; not yet tried in Claude Desktop, Cursor or Inspector |
| M4 Genie agent | Built; not yet run against a real model |
| M5 guardrails in code | Built, tested |
| M6 eval script | Built; not yet run against a real model |
| G3 live tracking | Built, checked in a browser |
| G1 streaming and tool trace, G2 past orders | Built; needs a real model to try |
| Bonus: voice, Hinglish, time-of-day suggestions | Built; not yet tried |
| ARCHITECTURE.md | Written |
| Deployment | Not done yet |

## AI usage log

- 24 Dec: Claude Code generated the first version of the data model, commerce service, MCP server,
  agent, web UI and tests from the problem statement.
- 24 Dec: Claude Code wrote the eval script, agent tests and ARCHITECTURE.md.
