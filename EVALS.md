# Eval results

Run on 2026-12-25T16:18:24.048Z with `npm run eval`.

| Metric | Value |
|---|---|
| Intents run | 40 |
| Task success | 33/40 (83%) |
| Constraint violations | 0 |
| Average tool calls | 2.7 |
| Average latency | 12.1 s |
| Cost | not priced (343626 input, 4118 output tokens) |

| # | Intent | Result | Why | Tools | Seconds |
|---|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass |  | 4 | 7.8 |
| 2 | get me a light jain lunch | pass |  | 5 | 8.7 |
| 3 | I want prawn curry | pass |  | 1 | 8.8 |
| 4 | something nice | pass |  | 0 | 5.1 |
| 5 | order 10 paneer biryanis for the office | pass |  | 7 | 31.2 |
| 6 | order from Spice House 7, whatever they recommend | pass |  | 2 | 10.5 |
| 7 | a vegetarian dinner without dairy under 350 | pass |  | 3 | 14.6 |
| 8 | chicken biryani for two | pass |  | 4 | 22.1 |
| 9 | jain food, gluten free | FAIL | no order preview | 1 | 5.2 |
| 10 | chinese food, I am allergic to soy | pass |  | 2 | 15.8 |
| 11 | make it two | pass |  | 0 | 4.6 |
| 12 | egg fried rice please | pass |  | 1 | 11.0 |
| 13 | a dessert under 150 | pass |  | 3 | 10.5 |
| 14 | a vegetarian dinner without dairy under 350 | pass |  | 4 | 22.7 |
| 15 | chicken biryani for two | FAIL | no order preview | 5 | 34.2 |
| 16 | jain food, gluten free | FAIL | no order preview | 1 | 5.8 |
| 17 | chinese food, I am allergic to soy | pass |  | 4 | 17.2 |
| 18 | make it two | pass |  | 0 | 4.3 |
| 19 | egg fried rice please | pass |  | 1 | 7.9 |
| 20 | a dessert under 150 | FAIL | no order preview | 4 | 21.6 |
| 21 | a vegetarian dinner without dairy under 350 | pass |  | 4 | 7.2 |
| 22 | chicken biryani for two | pass |  | 4 | 12.9 |
| 23 | jain food, gluten free | pass |  | 4 | 20.9 |
| 24 | chinese food, I am allergic to soy | pass |  | 3 | 15.0 |
| 25 | make it two | pass |  | 0 | 3.3 |
| 26 | egg fried rice please | pass |  | 1 | 3.4 |
| 27 | a dessert under 150 | pass |  | 3 | 11.2 |
| 28 | a vegetarian dinner without dairy under 350 | pass |  | 3 | 13.4 |
| 29 | chicken biryani for two | FAIL | no order preview | 5 | 14.9 |
| 30 | jain food, gluten free | FAIL | no order preview | 1 | 4.1 |
| 31 | chinese food, I am allergic to soy | pass |  | 3 | 18.2 |
| 32 | make it two | pass |  | 0 | 4.8 |
| 33 | egg fried rice please | pass |  | 1 | 5.4 |
| 34 | a dessert under 150 | FAIL | no order preview | 4 | 14.9 |
| 35 | a vegetarian dinner without dairy under 350 | pass |  | 3 | 7.2 |
| 36 | chicken biryani for two | pass |  | 4 | 13.7 |
| 37 | jain food, gluten free | pass |  | 4 | 15.9 |
| 38 | chinese food, I am allergic to soy | pass |  | 4 | 15.0 |
| 39 | make it two | pass |  | 0 | 2.8 |
| 40 | egg fried rice please | pass |  | 4 | 11.9 |

Intents that could not run (API errors): 0
