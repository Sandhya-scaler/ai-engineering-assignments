# AI Career Research Assistant

An Express API that researches the current job market for a target role and location, then compares the user's skills against it and returns a personalised learning plan. It uses a LangChain agent: Google Gemini (`ChatGoogle`) as the model and Tavily web search (`TavilySearch`) as its tool.

## Tech stack

- Node.js 20+ (ES Modules, `"type": "module"`)
- Express
- LangChain: `langchain` (`createAgent`), `@langchain/core`, `@langchain/google` (`ChatGoogle`), `@langchain/tavily` (`TavilySearch`)
- `dotenv`

## Project structure

```
03-career-research/
├── index.js               # Express server, validation, agent invocation, POST /career/analyze
├── agentClient.js         # Reusable ChatGoogle model, TavilySearch tool, system prompt, middleware, agent
├── acceptance-tests.sh    # curl -i commands for the 6 acceptance tests
├── .env.example           # Template for environment variables
└── package.json
```

## Setup

```bash
cd week-1/03-career-research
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

The server refuses to start if any key is missing, or if `TAVILY_API_KEY` is still the placeholder. Key values are never logged. `.env` is listed in the repository's `.gitignore`, so it is never committed.

> **Note on the model:** `.env.example` uses `gemini-2.5-flash`. Google no longer serves that model to new API keys and returns `404 NOT_FOUND`, which this API reports as HTTP 502. If that happens, set `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env`.

## Run

```bash
npm start
```

Expected output:

```
Career research API listening on http://localhost:3000 (model: gemini-3.5-flash-lite, tool: tavily_search)
```

## API

### `POST /career/analyze`

**Request body (JSON)**

| Field             | Type             | Required | Rules |
| ----------------- | ---------------- | -------- | ----- |
| `targetRole`      | string           | Yes      | Must not be empty or only spaces. |
| `currentSkills`   | array of strings | Yes      | Each item must be a non-empty string. An empty array `[]` is allowed and means a complete beginner. At most 50 items. |
| `experienceLevel` | string           | Yes      | Must not be empty or only spaces. Example: `"Fresher"`, `"Junior"`. |
| `location`        | string           | Yes      | Must not be empty or only spaces. Example: `"India"`, `"Germany"`. |
| `weeksAvailable`  | integer          | No (bonus) | Length of the learning roadmap, from 1 to 52. Defaults to **4** when omitted. Any other value (0, 53, 2.5, `"6"`) returns 400. |

**Sample request**

```bash
curl -i -X POST http://localhost:3000/career/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "targetRole": "AI Engineer",
    "currentSkills": [],
    "experienceLevel": "Beginner",
    "location": "India",
    "weeksAvailable": 6
  }'
```

**Sample response: `200 OK`** (abridged)

```json
{
  "response": "1. Current market requirements (from search)\nObserved in search results: The entry-level AI Engineer job market in India for 2026 ... Key technical skills requested by employers include Python programming, SQL, data structures, and foundational Machine Learning (from search) ...\n\n2. Existing strengths\n- Complete beginner, providing a clean slate ...\n\n3. Skill gaps and priorities\n(Recommendation) ...\n\n4. Learning roadmap (6 weeks)\n(Recommendation)\n- Week 1: Python Programming Fundamentals ...\n- Week 6: Version Control, Portfolio Packaging, and Interview Prep ...\n\n5. Project recommendations\n(Recommendation) ...\n\n6. Sources\n- How to Become an AI Engineer in India: Skills, Salary & Roadmap 2026 - Cybotrix Technologies: https://cybotrix.in/blog/how-to-become-an-ai-engineer-in-india\n- ..."
}
```

The `response` text always uses these six numbered sections:

1. Current market requirements (from search)
2. Existing strengths
3. Skill gaps and priorities
4. Learning roadmap (N weeks)
5. Project recommendations
6. Sources

Only the final answer is returned. Intermediate tool calls and raw search results never reach the client.

**Error responses**

| Status | When | Example body |
| ------ | ---- | ------------ |
| `400 Bad Request` | A required field is missing or invalid, `currentSkills` is not an array of non-empty strings, `weeksAvailable` is not an integer from 1 to 52, or the body is not valid JSON. The agent is **not** called. | `{ "error": "'targetRole' is required and must be a non-empty string." }` |
| `502 Bad Gateway` | The model call fails (network, auth, quota, unknown model), the agent takes longer than 60 seconds, or the final message is empty. | `{ "error": "Failed to generate career analysis. Please try again later." }` |

If the **search** fails (for example, Tavily is down or the key is invalid), the request still returns `200`. The answer then says at the top of section 1 that live search was unavailable, labels its content as general expectations, and lists "No sources retrieved." under Sources.

## How the agent works

- **One reusable model and tool.** `agentClient.js` creates one `ChatGoogle` model (`temperature: 0.2`), one `TavilySearch` tool (`maxResults: 5`, `topic: "general"`, `searchDepth: "basic"`) and one agent from `createAgent`, all at startup. Each request calls `agent.invoke({ messages: [{ role: "user", content }] })` with a 60-second timeout.
- **Search before claims.** The system prompt tells the agent to search for the target role in the given location before saying anything about the market. Middleware also enforces this: until a search has run, the model *must* call a tool (`toolChoice: "required"`), so it cannot answer from memory. Searches are capped at 3 per request.
- **Untrusted data.** The user's fields go in tagged sections and are treated as data. The system prompt tells the agent the same about web search results.
- **No invented URLs.** The agent may cite only URLs from Tavily results. The server also checks this: any URL in the final answer that did not appear in a search result in that run is replaced with `[unverified link removed]`, and the removal is logged.
- **Evidence and advice are kept apart.** Section 1 starts with "Observed in search results:". Sections 3–5 are marked "(Recommendation)", and any specific fact taken from search in those sections is tagged "(from search)".

## Server logs (tool execution)

Every request logs its tool activity under a short request ID. Secrets are never logged. Example from test 1:

```
[dbc396a4] POST /career/analyze | role="Frontend Developer" level="Fresher" location="India" skills=4 weeks=4
[dbc396a4] model call (gemini-3.5-flash-lite) - tool call required (no search yet)
[dbc396a4] TOOL CALL -> tavily_search | query: "Frontend Developer fresher job requirements skills India 2026"
[dbc396a4] TOOL RESULT <- tavily_search | 5 results in 291ms
[dbc396a4]     - https://devhives.in/blog/study-tips/skills-required-front-end-developer-fresher-india-10-week
[dbc396a4]     - https://careersat.tech/jobs/role/frontend
[dbc396a4]     - ...
[dbc396a4] model call (gemini-3.5-flash-lite)
[dbc396a4] trace: 4 messages | 1 tavily_search call(s) | 0 failed | 5 unique source URLs
[dbc396a4] 200 done in 4.8s
```

## Acceptance tests

Start the server in one terminal (`npm start`) and keep it visible to see the tool logs. In a second terminal:

```bash
./acceptance-tests.sh      # run all 6
./acceptance-tests.sh 3    # run just test 3
```

Each test prints its exact `curl -i` command before the response.

| # | Request | Expected | Result in our run |
| - | ------- | -------- | ----------------- |
| 1 | Frontend Developer, `["HTML","CSS","JavaScript","React"]`, Fresher, India | 200, frontend roadmap + real URLs | 200; 1 search, 5 sources, 4-week plan |
| 2 | Backend Developer, `["JavaScript","Node.js","Express","MongoDB"]`, Fresher, India | 200, backend roadmap + real URLs | 200; 1 search, 5 sources, 4-week plan |
| 3 | AI Engineer, `[]`, Beginner, India, `weeksAvailable: 6` | 200, beginner 6-week plan | 200; 1 search, 5 sources, Weeks 1–6 starting from Python basics |
| 4 | Cloud Engineer, `["Linux","Python"]`, Junior, Germany | 200, Germany-specific research | 200; 1 search, sources include stepstone.de and Germany job listings |
| 5 | Missing `targetRole` | 400 | 400 |
| 6 | `currentSkills` is the string `"Node.js"` | 400 | 400 |
