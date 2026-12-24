# Twiggy Genie

Order food from any MCP-capable AI assistant, or from Twiggy's own chat agent.

## Run it

    npm install
    cp .env.example .env.local   # add one LLM key for the web chat
    npm run dev                  # http://localhost:3000

No database setup is needed locally (embedded Postgres). Set `DATABASE_URL` for a hosted one.

    npm test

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
| M6 eval script | Not built yet |
| G1 streaming and tool trace, G2 past orders, G3 live tracking | Built; not yet tried in a browser |
| Bonus: voice, Hinglish, time-of-day suggestions | Built; not yet tried |
| Deployment, ARCHITECTURE.md | Not done yet |

## AI usage log

- 24 Dec: Claude Code generated the first version of the data model, commerce service, MCP server,
  agent, web UI and tests from the problem statement.
