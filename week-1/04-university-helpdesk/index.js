import express from "express";
import { randomUUID } from "node:crypto";
import { agent, MODEL_NAME, TOOL_NAME } from "./agentClient.js";
import { requestContext, log } from "./requestContext.js";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const AGENT_TIMEOUT_MS = 60_000;
const MAX_PROMPT_LENGTH = 2000;
const GENERIC_502 = { error: "The helpdesk assistant is temporarily unavailable. Please try again later." };

function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Request body must be a JSON object.";
  const { prompt } = body;
  if (typeof prompt !== "string" || prompt.trim() === "") return "'prompt' is required and must be a non-empty string.";
  if (prompt.length > MAX_PROMPT_LENGTH) return `'prompt' must be at most ${MAX_PROMPT_LENGTH} characters.`;
  return null;
}

/** The final message's content can be a string or an array of content blocks; keep only text. */
function extractText(message) {
  const content = message?.content;
  if (typeof content === "string") return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((block) => (typeof block === "string" ? block : block?.type === "text" ? (block.text ?? "") : ""))
      .join("")
      .trim();
  }
  return "";
}

/** Logs a one-line summary of the agent trace (no secrets, no raw tool output). */
function logTrace(messages) {
  const toolCalls = messages.flatMap((m) => (m.getType?.() === "ai" ? (m.tool_calls ?? []) : []));
  const topics = toolCalls.filter((c) => c.name === TOOL_NAME).map((c) => c.args?.topic);
  log(
    `trace: ${messages.length} messages | ${toolCalls.length} tool call(s)` +
      (topics.length ? ` | topics: ${topics.map((t) => JSON.stringify(t)).join(", ")}` : "")
  );
  if (!topics.length) log(`WARNING: agent answered without calling ${TOOL_NAME}.`);
}

app.use(express.json({ limit: "10kb" }));

app.post("/helpdesk/chat", async (req, res) => {
  const requestId = randomUUID().slice(0, 8);

  return requestContext.run({ requestId }, async () => {
    const validationError = validate(req.body);
    if (validationError) {
      log(`400 ${validationError}`);
      return res.status(400).json({ error: validationError });
    }

    const cleanPrompt = req.body.prompt.trim();
    log(`POST /helpdesk/chat | prompt: ${JSON.stringify(cleanPrompt)}`);
    const started = Date.now();

    try {
      const result = await agent.invoke(
        { messages: [{ role: "user", content: cleanPrompt }] },
        { signal: AbortSignal.timeout(AGENT_TIMEOUT_MS), recursionLimit: 20 }
      );

      const messages = result?.messages ?? [];
      logTrace(messages);

      const text = extractText(messages.at(-1));
      if (!text) {
        log("502 agent returned an empty final message.");
        return res.status(502).json(GENERIC_502);
      }

      log(`200 done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
      return res.status(200).json({ response: text });
    } catch (err) {
      log(`502 agent failed after ${((Date.now() - started) / 1000).toFixed(1)}s: ${err?.name} ${String(err?.message ?? "").slice(0, 200)}`);
      return res.status(502).json(GENERIC_502);
    }
  });
});

// Malformed JSON or oversized body -> JSON 400 instead of Express's HTML error page.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed" || err.type === "entity.too.large") {
    return res.status(400).json({ error: "Request body must be valid JSON (max 10kb)." });
  }
  console.error("Unexpected error:", err?.message);
  return res.status(500).json({ error: "Internal server error." });
});

app.listen(PORT, () => {
  console.log(`University helpdesk API listening on http://localhost:${PORT} (model: ${MODEL_NAME}, tool: ${TOOL_NAME})`);
});
