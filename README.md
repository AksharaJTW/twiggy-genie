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

`npm run eval` writes the full report to `EVALS.md`. Run of 25 Dec, all 40 sample intents, `gemini-3.5-flash-lite`:

| Task success | Constraint violations | Avg tool calls | Avg latency | Cost |
|---|---|---|---|---|
| 33/40 (83%) | 0 | 2.7 | 12.1 s | free tier; 343,626 input and 4,118 output tokens |

The 7 failures:

- **4 have no matching food** (#15, #29, #20, #34): no open chicken biryani in Delhi or Pune, and no vegetarian,
  tree-nut-free dessert under Rs 150 in Mumbai or Hyderabad. The script still counts them as failures.
- **3 were a real bug** (#9, #16, #30, "jain food, gluten free"): Genie listed options instead of choosing one and
  previewing it. After a prompt fix, a targeted rerun of all five such intents passed 5/5. `EVALS.md` shows the
  run from before the fix.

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
| M3 MCP server (8 tools) | Built; tested with the MCP SDK client and MCP Inspector against the live site |
| M4 Genie agent | Built, tried with a real model |
| M5 guardrails in code | Built, tested |
| M6 eval script | Built; 40 intents run |
| G3 live tracking | Built, checked in a browser |
| G1 streaming and tool trace, G2 past orders | Built, tried locally |
| Bonus: voice, Hinglish, time-of-day suggestions | Built; Hinglish and voice tried |
| ARCHITECTURE.md | Written |
| Deployment | Live at https://twiggy-genie-six-gilt.vercel.app |

## AI usage log

- 24 Dec: Claude Code generated the first version of the data model, commerce service, MCP server,
  agent, web UI and tests from the problem statement.
- 24 Dec: Claude Code wrote the eval script, agent tests and ARCHITECTURE.md.
- 25 Dec: Claude Code tested the app in a browser, fixed chat parsing and cart bugs, ran the evals and
  tested the Neon database.
- 25 Dec: Claude Code restyled the web page and updated the docs.
