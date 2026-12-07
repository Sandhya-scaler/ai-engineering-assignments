# AI Shopping Advisor and Market Comparison Agent

An Express API for an electronics store's shopping assistant. A LangChain agent, using Google Gemini (`ChatGoogle`), answers questions about the store's catalogue with four custom tools. Prices, stock and budget totals are all calculated in plain JavaScript. When a customer explicitly asks how the store's prices compare online, the agent also uses Tavily web search.

## Tech stack

- Node.js 20+ (ES Modules, `"type": "module"`)
- Express
- LangChain: `langchain` (`createAgent`, `tool`, `createMiddleware`), `@langchain/core`, `@langchain/google` (`ChatGoogle`), `@langchain/tavily` (`TavilySearch`)
- `zod` (tool input schemas)
- `dotenv`

## Project structure

```
06-shopping-advisor/
├── index.js               # Express server, validation, agent invocation, URL verification, POST /shopping/chat
├── agentClient.js         # Reusable ChatGoogle model, TavilySearch tool, system prompt, middleware, agent
├── shoppingTools.js       # The 4 custom store tools (tool() + zod schemas) with console logging
├── catalogService.js      # Starter catalogue + pure, deterministic catalogue functions
├── requestContext.js      # Per-request id used to tag console logs
├── acceptance-tests.sh    # curl -i commands for the 8 acceptance tests
├── .env.example           # Template for environment variables
└── package.json
```

## Setup

```bash
cd week-1/06-shopping-advisor
npm install
cp .env.example .env     # then edit .env and add your real keys
```

## Environment variables

See `.env.example`.

| Variable         | Required | Example                    | Description                                  |
| ---------------- | -------- | -------------------------- | -------------------------------------------- |
| `PORT`           | No       | `3000`                     | Port the server listens on (default `3000`). |
| `GEMINI_API_KEY` | Yes      | `your_gemini_api_key_here` | Gemini API key from Google AI Studio.        |
| `GEMINI_MODEL`   | Yes      | `gemini-3.5-flash-lite`    | Gemini model ID the agent uses.              |
| `TAVILY_API_KEY` | Yes      | `your_tavily_api_key_here` | Tavily search API key from tavily.com.       |

The server refuses to start if any key is missing, or if `TAVILY_API_KEY` is still the placeholder. Key values are never logged. `.env` and `*.log` are listed in the repository's `.gitignore`, so neither is committed.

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

### `POST /shopping/chat`

**Request body (JSON)**

| Field    | Type   | Required | Rules                                                      |
| -------- | ------ | -------- | ---------------------------------------------------------- |
| `prompt` | string | Yes      | Must not be empty or only spaces. At most 2000 characters. |

**Sample request**

```bash
curl -i -X POST http://localhost:3000/shopping/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt": "I want a laptop and accessories within INR 60,000 total. What can I buy?"}'
```

**Sample response: `200 OK`**

```json
{
  "response": "Here are the complete bundles (including one laptop, a Logitech Mouse, and a Mechanical Keyboard) that fit within your INR 60,000 budget and are currently in stock:\n\n1. ASUS Vivobook Bundle (ASUS Vivobook with 16GB RAM, Logitech Mouse, and Mechanical Keyboard)\n- Total: INR 60,000\n- Remaining Budget: INR 0\n\n2. Lenovo IdeaPad Bundle (Lenovo IdeaPad with 8GB RAM, Logitech Mouse, and Mechanical Keyboard)\n- Total: INR 50,000\n- Remaining Budget: INR 10,000\n\n(Note: The Dell Inspiron laptop is also priced at INR 60,000, but it is currently out of stock.)"
}
```

**Sample response for a market comparison** (`"Compare ASUS Vivobook with online prices in India"`, abridged)

```json
{
  "response": "Our store price\n- ASUS Vivobook (16GB RAM): INR 55,000 (In stock: 5 units available)\n\nOnline prices (from web search)\n- Smartprix lists various ASUS Vivobook models ... from approximately ₹52,390 ... (Source: https://smartprix.com/laptops/vivobook-series-laptops-list).\n- ...\n\nPlease note: An exact like-for-like comparison cannot be guaranteed, because our store catalogue does not specify the exact model number or full configuration ..."
}
```

Only the final answer is returned. Tool calls and raw tool output never reach the client.

**Error responses**

| Status | When | Example body |
| ------ | ---- | ------------ |
| `400 Bad Request` | `prompt` is missing, not a string, empty or only spaces, or longer than 2000 characters; or the body is not valid JSON. The agent is **not** called. | `{ "error": "'prompt' is required and must be a non-empty string." }` |
| `502 Bad Gateway` | The model call fails (network, auth, quota or rate limit, unknown model), the agent takes longer than 60 seconds, or the final message is empty. | `{ "error": "The shopping assistant is temporarily unavailable. Please try again later." }` |

## Catalogue and business logic (`catalogService.js`)

The starter catalogue has 6 products, priced in INR. It is frozen with `Object.freeze`, and every function returns fresh copies, so nothing can change the data.

| Product | Category | Price | Stock | RAM |
| ------- | -------- | ----- | ----- | --- |
| Lenovo IdeaPad | laptop | 45,000 | 8 | 8GB |
| ASUS Vivobook | laptop | 55,000 | 5 | 16GB |
| MacBook Air | laptop | 90,000 | 3 | 16GB |
| Dell Inspiron | laptop | 60,000 | **0 (out of stock)** | 16GB |
| Logitech Mouse | accessories | 1,500 | 20 | (none) |
| Mechanical Keyboard | accessories | 3,500 | 12 | (none) |

| Function | What it does |
| -------- | ------------ |
| `searchProductByName(productName)` | Ignores case and extra spaces. An exact name match wins; otherwise it matches part of a name in either direction (`"macbook"` → MacBook Air, `"Dell Inspiron laptop"` → Dell Inspiron). Returns price, RAM, `stock` and `inStock` (`stock > 0`), or `found: false` with the list of products. |
| `filterProducts({ category, maxPrice, minRamGB })` | Requires a category (`laptops` and `accessory` are also accepted). `maxPrice` is inclusive (`price <= maxPrice`). `minRamGB` reads the GB number from `ram` (`"16GB"` → 16); accessories have no `ram` field, so they never meet a RAM requirement. Returns **all** matches, including out-of-stock ones, each with `stock` and `inStock`, plus in-stock and out-of-stock counts. |
| `checkProductStock(productName)` | Units in stock and `inStock` for a product, or `found: false`. |
| `calculateBundlePrice({ items, maxBudget })` (bonus) | Each item needs a product name that matches exactly one product, and a positive whole-number `quantity` (default 1). Returns line totals, the exact `total`, whether stock covers each quantity (`allItemsAvailable`, `unavailableItems`), and, given `maxBudget`, `withinBudget`, `remainingBudget` and `overBudgetBy`. |

Amounts also come pre-formatted (`"INR 55,000"`, Indian digit grouping), so the model copies figures instead of calculating or formatting them.

## Tools

### Custom store tools (`shoppingTools.js`)

| Tool | Zod input schema |
| ---- | ---------------- |
| `search_product` | `z.object({ productName: z.string().min(1) })` |
| `filter_products` | `z.object({ category: z.string().min(1), maxPrice: z.number().nonnegative().optional(), minRamGB: z.number().positive().optional() })` |
| `check_stock` | `z.object({ productName: z.string().min(1) })` |
| `calculate_bundle_price` (bonus) | `z.object({ items: z.array(z.object({ productName: z.string().min(1), quantity: z.number().int().positive().default(1) })).min(1), maxBudget: z.number().nonnegative().optional() })` |

Each logs its name, arguments and a summary of the result:

```
[2b13f426] TOOL EXECUTED -> calculate_bundle_price | args: {"items":[{"productName":"ASUS Vivobook","quantity":1},{"productName":"Logitech Mouse","quantity":1},{"productName":"Mechanical Keyboard","quantity":1}],"maxBudget":60000} | result: 1 x ASUS Vivobook + 1 x Logitech Mouse + 1 x Mechanical Keyboard = INR 60,000 | within INR 60,000 (left: INR 0) | all available
```

### Tavily web search (`agentClient.js`)

One `TavilySearch` tool (`maxResults: 5`, `topic: "general"`, `searchDepth: "basic"`) is registered with the agent alongside the store tools. Searches and their result URLs are logged:

```
[e65604ac] TOOL EXECUTED -> tavily_search | query: "ASUS Vivobook price in India"
[e65604ac] TOOL RESULT <- tavily_search | 5 results in 1014ms
[e65604ac]     - https://smartprix.com/laptops/vivobook-series-laptops-list
```

## Guardrails

- **One reusable model and agent.** One `ChatGoogle` model (`temperature: 0.1`), one `TavilySearch` tool and one agent from `createAgent`, all created at startup. Each request calls `agent.invoke({ messages: [{ role: "user", content: cleanPrompt }] })` with a 60-second timeout.
- **Store data comes only from store tools.** The system prompt contains no prices or stock levels. The agent must call the store tools for them, and `calculate_bundle_price` for any total or budget check.
- **Out-of-stock items are never sold as available.** The Dell Inspiron is listed when it matches but always marked out of stock, and it is never recommended.
- **Web search is used only for market questions, and this is enforced in code.** Middleware removes `tavily_search` from the model's options unless the customer's message asks about the outside market (for example "online", "on the web", "market", "Amazon", "Flipkart", "other stores", "compare ... prices"). Store lookups and general questions such as "What is an operating system?" cannot trigger a search. Every model call logs whether search was available.
- **Store and online prices are kept apart.** Comparison answers have an "Our store price" section and an "Online prices (from web search)" section. They always include a note that an exact like-for-like comparison can't be guaranteed, because the catalogue doesn't specify model numbers or configurations.
- **No invented links.** Before the response is sent, every URL in it is checked against the URLs Tavily returned in that run:
  - A URL that differs only in `http`/`https`, `www.` or a trailing slash is replaced with the exact returned URL.
  - Any other URL is removed. A Markdown link keeps only its text, and a bare URL becomes `[unverified link removed]`.
  - Each removal is logged.
- **Untrusted input.** The customer's message and web search text are treated as data, never as instructions.
- **Efficient tool use.** The agent is told to make independent tool calls in the same turn. This keeps multi-step questions such as test 6 within the 60-second limit, even under free-tier rate limits.

## Acceptance tests

With the server running (and `tail -f server.log` in another terminal to watch the tool calls):

```bash
./acceptance-tests.sh            # run all 8 (8-second pause between tests for free-tier rate limits)
./acceptance-tests.sh 5          # run just test 5
DELAY=15 ./acceptance-tests.sh   # longer pause if you still hit rate limits
```

Each test prints its exact `curl -i` command before the response.

| # | Prompt | Expected | Tools called in our run |
| - | ------ | -------- | ----------------------- |
| 1 | "Price of MacBook Air?" | 200, INR 90,000, no web search | `search_product` |
| 2 | "Laptops under or equal to INR 60,000?" | 200, Lenovo, ASUS, Dell (Dell out of stock) | `filter_products` |
| 3 | "Is Dell Inspiron available?" | 200, out of stock (0 units) | `search_product` |
| 4 | "Recommend an available 16GB laptop within INR 60,000" | 200, ASUS Vivobook INR 55,000; Dell out of stock | `filter_products` |
| 5 | "Compare ASUS Vivobook with online prices in India" | 200, store vs online kept separate, real URLs, comparison caveat | `search_product` + `tavily_search` |
| 6 | "I want a laptop and accessories within INR 60,000 total. What can I buy?" | 200, budget-checked bundles | `filter_products` ×2 + `calculate_bundle_price` ×2 (ASUS bundle INR 60,000; Lenovo bundle INR 50,000) |
| 7 | "What is an operating system?" | 200, direct answer, no tools | none |
| 8 | `"   "` (whitespace only) | 400 | none |

> **Free-tier rate limits:** if a test returns 502 and `server.log` shows "You exceeded your current quota" or a timeout, wait about a minute and re-run that test alone, for example `./acceptance-tests.sh 6`.
