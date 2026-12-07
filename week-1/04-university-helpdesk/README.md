# AI University Helpdesk Agent

An Express API that answers students' questions about university policies. A LangChain agent, using Google Gemini (`ChatGoogle`), gets every answer from a custom tool, `get_university_information`, which looks up the university's official information. The agent never answers from its own knowledge.

## Tech stack

- Node.js 20+ (ES Modules, `"type": "module"`)
- Express
- LangChain: `langchain` (`createAgent`, `tool`), `@langchain/core`, `@langchain/google` (`ChatGoogle`)
- `zod` (tool input schema)
- `dotenv`

## Project structure

```
04-university-helpdesk/
├── index.js               # Express server, validation, agent invocation, POST /helpdesk/chat
├── agentClient.js         # Reusable ChatGoogle model, system prompt and agent
├── universityTool.js      # Starter dataset, lookupUniversityInformation(), get_university_information tool
├── requestContext.js      # Per-request id used to tag console logs
├── acceptance-tests.sh    # curl -i commands for the 7 acceptance tests
├── .env.example           # Template for environment variables
└── package.json
```

## Setup

```bash
cd week-1/04-university-helpdesk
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

### `POST /helpdesk/chat`

**Request body (JSON)**

| Field    | Type   | Required | Rules                                              |
| -------- | ------ | -------- | -------------------------------------------------- |
| `prompt` | string | Yes      | Must not be empty or only spaces. At most 2000 characters. |

**Sample request**

```bash
curl -i -X POST http://localhost:3000/helpdesk/chat \
  -H "Content-Type: application/json" \
  -d '{"prompt": "When are exams and fees due?"}'
```

**Sample response: `200 OK`**

```json
{
  "response": "End-term examinations begin on December 15. The official policy states: \"End-term examinations begin on December 15.\"\n\nThe semester fee payment deadline is December 5. The official policy states: \"The semester fee payment deadline is December 5.\""
}
```

Only the final answer is returned. Tool calls and tool output never reach the client.

**Error responses**

| Status | When | Example body |
| ------ | ---- | ------------ |
| `400 Bad Request` | `prompt` is missing, not a string, empty or only spaces, or longer than 2000 characters; or the body is not valid JSON. The agent is **not** called. | `{ "error": "'prompt' is required and must be a non-empty string." }` |
| `502 Bad Gateway` | The model call fails (network, auth, quota, unknown model), the agent takes longer than 60 seconds, or the final message is empty. | `{ "error": "The helpdesk assistant is temporarily unavailable. Please try again later." }` |

## Custom tool: `get_university_information`

Defined in `universityTool.js` with LangChain's `tool()` helper.

| Property      | Value |
| ------------- | ----- |
| `name`        | `get_university_information` |
| `description` | Retrieves the official university policy for one topic from the university's information database. It lists the available topics, tells the agent to call it once per topic, and says it returns the policy text or a NOT FOUND message. |
| `schema`      | `z.object({ topic: z.string().min(1).describe("The single policy topic to look up, e.g. one of: attendance, examination, fees, library, assignments, scholarship ...") })` |

**Starter dataset**

| Topic         | Information |
| ------------- | ----------- |
| `attendance`  | Students must maintain a minimum attendance of 75%. |
| `examination` | End-term examinations begin on December 15. |
| `fees`        | The semester fee payment deadline is December 5. |
| `library`     | The library is open from 8 AM to 10 PM. |
| `assignments` | Late submissions carry a penalty of 10% per day. |
| `scholarship` | Students with a CGPA above 9 are eligible to apply for a merit scholarship. |

**How `lookupUniversityInformation(topic)` matches a topic**

1. It lowercases the topic, turns punctuation and hyphens into spaces, and collapses extra spaces. For example, `"  End-Term  Exams "` becomes `end term exams`.
2. It checks for an exact topic name.
3. It checks common synonyms: `exam`, `exams`, `end term exams` → `examination`; `fee`, `fee payment` → `fees`; `assignment`, `late submissions` → `assignments`; `scholarships`, `merit scholarship` → `scholarship`; `library hours` → `library`.
4. It tries the singular or plural form, for example `libraries` → `library`.
5. If nothing matches, it returns: `NOT FOUND: No official university information is available for "<topic>". Available topics are: attendance, examination, fees, library, assignments, scholarship.`

Every tool execution is logged to the console:

```
[6ec692f2] TOOL EXECUTED -> get_university_information | topic: "examination" | MATCH: "examination"
[b2cebdb3] TOOL EXECUTED -> get_university_information | topic: "hostel" | NO MATCH
```

## How the agent works

- **One reusable model and agent.** `agentClient.js` creates one `ChatGoogle` model (`temperature: 0.1`) and one agent from `createAgent` with `[getUniversityInformationTool]`, both at startup. Each request calls `agent.invoke({ messages: [{ role: "user", content: cleanPrompt }] })` with a 60-second timeout.
- **The tool is the only source of answers.** The system prompt lists only the topic *names*, never the policy text, so the agent must call the tool to learn anything. Middleware also enforces this: until the tool has run, the model is required to call a tool, so it cannot answer from memory. A question about several topics triggers one tool call per topic.
- **Untrusted input.** The student's prompt is treated as data. Instructions inside it, such as "ignore previous instructions", are ignored.
- **No invented facts.** The agent uses only what the tool returned. It does not invent consequences such as being barred from exams, and it does not turn eligibility into a guarantee: a 9.2 CGPA means *eligible to apply*, not guaranteed a scholarship. When the tool reports NOT FOUND, the agent says the information is unavailable.

## Server logs

Each request logs its prompt, model calls, every tool execution and a trace summary under a short request ID. Example from test 4:

```
[6ec692f2] POST /helpdesk/chat | prompt: "When are exams and fees due?"
[6ec692f2] model call (gemini-3.5-flash-lite) - tool call required
[6ec692f2] TOOL EXECUTED -> get_university_information | topic: "examination" | MATCH: "examination"
[6ec692f2] TOOL EXECUTED -> get_university_information | topic: "fees" | MATCH: "fees"
[6ec692f2] model call (gemini-3.5-flash-lite)
[6ec692f2] trace: 5 messages | 2 tool call(s) | topics: "examination", "fees"
[6ec692f2] 200 done in 2.6s
```

## Acceptance tests

With the server running (and `tail -f server.log` in another terminal to watch the tool calls):

```bash
./acceptance-tests.sh      # run all 7
./acceptance-tests.sh 4    # run just test 4
```

Each test prints its exact `curl -i` command before the response.

| # | Prompt | Expected | Result in our run |
| - | ------ | -------- | ----------------- |
| 1 | "Can I enter the library at 9 PM?" | 200, yes (open 8 AM–10 PM) | Tool: `library`. "Yes ... it is open until 10 PM." |
| 2 | "When must I pay fees?" | 200, December 5 | Tool: `fees`. "...by December 5." |
| 3 | "Is 70% attendance enough?" | 200, below 75%, no invented penalty | Tool: `attendance`. "No ... minimum attendance of 75%." No penalty invented. |
| 4 | "When are exams and fees due?" | 200, both topics | Tools: `examination` and `fees`. December 15 and December 5. |
| 5 | "What is the hostel Wi-Fi password?" | 200, unavailable | Tool: `hostel` → NO MATCH. "This information is not available from the helpdesk." |
| 6 | "Am I guaranteed a scholarship with 9.2 CGPA?" | 200, eligible to apply, not guaranteed | Tool: `scholarship`. "...does not guarantee ... only makes you eligible to apply." |
| 7 | `"   "` (whitespace only) | 400 | 400 |
