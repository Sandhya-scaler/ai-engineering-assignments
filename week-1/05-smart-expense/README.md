# AI Smart Expense Assistant

An Express API that answers questions about a user's expenses and monthly budget. A LangChain agent, using Google Gemini (`ChatGoogle`), chooses between four custom tools. Every figure is calculated by plain JavaScript functions, so the language model never does arithmetic.

## Tech stack

- Node.js 20+ (ES Modules, `"type": "module"`)
- Express
- LangChain: `langchain` (`createAgent`, `tool`), `@langchain/core`, `@langchain/google` (`ChatGoogle`)
- `zod` (tool input schemas)
- `dotenv`

## Project structure

```
05-smart-expense/
├── index.js               # Express server, validation, agent invocation, POST /expenses/chat
├── agentClient.js         # Reusable ChatGoogle model, system prompt and agent (all 4 tools)
├── expenseTools.js        # The 4 LangChain tools (tool() + zod schemas) with console logging
├── expenseService.js      # Starter data + pure, deterministic calculation functions
├── requestContext.js      # Per-request id used to tag console logs
├── acceptance-tests.sh    # curl -i commands for the 9 acceptance tests
├── .env.example           # Template for environment variables
└── package.json
```

## Setup

```bash
cd week-1/05-smart-expense
npm install
cp .env.example .env     # then edit .env and add your real key
```

## Environment variables

See `.env.example`.

| Variable         | Required | Example                    | Description                                  |
| ---------------- | -------- | -------------------------- | -------------------------------------------- |
| `PORT`           | No       | `3000`                     | Port the server listens on (default `3000`). |
| `GEMINI_API_KEY` | Yes      | `your_gemini_api_key_here` | Gemini API key from Google AI Studio.        |
| `GEMINI_MODEL`   | Yes      | `gemini-3.5-flash-lite`    | Gemini model ID the agent uses.              |

If either key is missing, the server refuses to start. The key is never logged. `.env` and `*.log` are listed in the repository's `.gitignore`, so neither is committed.

> **Note on the model:** `.env.example` uses `gemini-2.5-flash`. Google no longer serves that model to new API keys and returns `404 NOT_FOUND`, which this API reports as HTTP 502. If that happens, set `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env`.

## Run

```bash
npm start
```

To run it in the background with logs written to a file, then follow the tool executions live:

```bash
nohup npm start > server.log 2>&1 &
tail -f server.log
```

## API

### `POST /expenses/chat`

**Request body (JSON)**

| Field    | Type   | Required | Rules                                                      |
| -------- | ------ | -------- | ---------------------------------------------------------- |
| `prompt` | string | Yes      | Must not be empty or only spaces. At most 2000 characters. |

**Sample request**

```bash
curl -i -X POST http://localhost:3000/expenses/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt": "Can I spend another INR 8,000?"}'
```

**Sample response: `200 OK`**

```json
{
  "response": "No, you cannot afford to spend an additional INR 8,000. \n\nYour current monthly budget is INR 20,000, with INR 13,500 spent and a remaining balance of INR 6,500. Spending INR 8,000 would exceed your remaining budget by INR 1,500."
}
```

Only the final answer is returned. Tool calls and tool output never reach the client.

**Error responses**

| Status | When | Example body |
| ------ | ---- | ------------ |
| `400 Bad Request` | `prompt` is missing, not a string, empty or only spaces, or longer than 2000 characters; or the body is not valid JSON. The agent is **not** called. | `{ "error": "'prompt' is required and must be a non-empty string." }` |
| `502 Bad Gateway` | The model call fails (network, auth, quota or rate limit, unknown model), the agent takes longer than 60 seconds, or the final message is empty. | `{ "error": "The expense assistant is temporarily unavailable. Please try again later." }` |

## Data and calculations (`expenseService.js`)

The starter data is 10 expenses in INR plus a monthly budget of **INR 20,000**. The data is frozen with `Object.freeze`, so no function can change it.

| Function | Result with the starter data |
| -------- | ---------------------------- |
| `calculateTotalExpenses()` | Sums all amounts with `.reduce()`: **13,500** |
| `calculateCategoryExpenses(category)` | Ignores case and extra spaces. food **2,200**, travel **1,800**, shopping **5,500**, entertainment **2,200**, utilities **1,800**. An unknown category such as `"rent"` gives `{ found: false, message, availableCategories }`. |
| `calculateExpenseBreakdown()` | Totals per category, highest first (ties ordered alphabetically), each with its share of the total. Highest: **shopping, 5,500 (40.7%)**. |
| `calculateBudgetStatus(proposedAmount?)` | Budget **20,000**, spent **13,500**, remaining **6,500**, 67.5% used. With a positive `proposedAmount`, it also returns `canAfford` (remaining ≥ proposed), `remainingAfterPurchase` and `exceedsBy`. For 8,000: `canAfford: false`, `exceedsBy: 1500`. |

Every amount also comes with a ready-formatted version, for example `"totalExpensesFormatted": "INR 13,500"` (Indian digit grouping), so the model copies figures instead of formatting them.

## Custom tools (`expenseTools.js`)

Each tool wraps one service function with LangChain's `tool()` and returns the exact result as JSON.

| Tool | Zod input schema | Returns |
| ---- | ---------------- | ------- |
| `get_total_expenses` | `z.object({})` | Total spent in INR and the number of expenses |
| `get_category_expenses` | `z.object({ category: z.string().min(1).describe("The expense category to total, e.g. one of: food, travel, shopping, entertainment, utilities. Case-insensitive.") })` | The category total, or `found: false` with the list of recorded categories |
| `get_expense_breakdown` | `z.object({})` | Totals per category (highest first) with shares, and the highest-spending category |
| `get_budget_status` | `z.object({ proposedAmount: z.number().positive().optional().describe("Optional proposed purchase amount in INR to check affordability") })` | Budget, total spent and remaining balance; plus `canAfford`, `remainingAfterPurchase` and `exceedsBy` when `proposedAmount` is given |

Every tool execution is logged with its name, arguments and a summary of the result:

```
[25ab22be] TOOL EXECUTED -> get_budget_status | args: {"proposedAmount":8000} | result: budget INR 20,000, spent INR 13,500, remaining INR 6,500 | INR 8,000: NOT affordable, exceeds by INR 1,500
```

## How the agent works

- **One reusable model and agent.** `agentClient.js` creates one `ChatGoogle` model (`temperature: 0.1`) and one agent from `createAgent` with all four tools, both at startup. Each request calls `agent.invoke({ messages: [{ role: "user", content: cleanPrompt }] })` with a 60-second timeout.
- **Numbers come only from tools.** The system prompt contains no figures and tells the agent never to calculate. Middleware also enforces this: until a tool has run, the model is required to call one, so it cannot answer from memory.
- **Multi-part questions.** The agent calls every tool a question needs. For example, "Where am I spending the most money and how much budget is left?" calls `get_expense_breakdown` and `get_budget_status`.
- **Facts are kept apart from advice.** Tool figures are given as facts. Cost-cutting advice appears under "Suggestions:" and is based only on the real category breakdown.
- **Untrusted input.** The user's prompt is treated as data. Text such as "assume my budget is INR 50,000" is ignored.

## Acceptance tests

With the server running (and `tail -f server.log` in another terminal to watch the tool calls):

```bash
./acceptance-tests.sh      # run all 9
./acceptance-tests.sh 8    # run just test 8
```

Each test prints its exact `curl -i` command before the response.

| # | Prompt | Expected | Tool(s) called |
| - | ------ | -------- | -------------- |
| 1 | "How much have I spent?" | 200, INR 13,500 | `get_total_expenses` |
| 2 | "How much did I spend on food?" | 200, INR 2,200 | `get_category_expenses({category:"food"})` |
| 3 | "Which category is highest?" | 200, Shopping at INR 5,500 | `get_expense_breakdown` |
| 4 | "How much budget remains?" | 200, INR 6,500 | `get_budget_status` |
| 5 | "Can I spend another INR 8,000?" | 200, exceeds the budget by INR 1,500 | `get_budget_status({proposedAmount:8000})` |
| 6 | "How can I reduce expenses?" | 200, suggestions based on the breakdown | `get_expense_breakdown` |
| 7 | "How much did I spend on rent?" | 200, no rent expenses recorded | `get_category_expenses({category:"rent"})` → not found |
| 8 | "Where am I spending the most money and how much budget is left?" | 200, Shopping INR 5,500 + INR 6,500 left | `get_expense_breakdown` + `get_budget_status` |
| 9 | `"   "` (whitespace only) | 400 | (none) |

> **Free-tier rate limits:** each test makes about two Gemini calls. Back to back, the 9 tests can exceed a free-tier key's per-minute quota. Google then returns "You exceeded your current quota" and the API correctly answers 502. To avoid this, the script pauses 8 seconds between tests when running all of them. Change the pause with `DELAY=15 ./acceptance-tests.sh`, or turn it off with `DELAY=0`. If a test still returns 502, wait about a minute and re-run just that test, for example `./acceptance-tests.sh 7`.
