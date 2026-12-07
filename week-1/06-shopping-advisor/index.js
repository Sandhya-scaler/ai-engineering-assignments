import express from "express";
import { randomUUID } from "node:crypto";
import { agent, MODEL_NAME, ALL_TOOL_NAMES, SEARCH_TOOL_NAME, parseSearchOutput } from "./agentClient.js";
import { requestContext, log } from "./requestContext.js";

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const AGENT_TIMEOUT_MS = 60_000;
const MAX_PROMPT_LENGTH = 2000;
const GENERIC_502 = { error: "The shopping assistant is temporarily unavailable. Please try again later." };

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

/** Logs a one-line trace summary and returns the URLs that web search actually returned. */
function summariseTrace(messages) {
  const toolCalls = messages.flatMap((m) => (m.getType?.() === "ai" ? (m.tool_calls ?? []) : []));
  const allowedUrls = new Set();
  for (const m of messages) {
    if (m.getType?.() === "tool" && m.name === SEARCH_TOOL_NAME) {
      parseSearchOutput(m.content).results.forEach((r) => r.url && allowedUrls.add(r.url));
    }
  }
  const searches = toolCalls.filter((c) => c.name === SEARCH_TOOL_NAME).length;
  log(
    `trace: ${messages.length} messages | ${toolCalls.length} tool call(s)` +
      (toolCalls.length ? `: ${toolCalls.map((c) => c.name).join(", ")}` : " (answered directly)") +
      ` | web searches: ${searches}${searches ? `, ${allowedUrls.size} source URLs` : ""}`
  );
  return allowedUrls;
}

/** Comparison key that ignores only cosmetic differences: protocol, "www." and a trailing slash. */
const urlKey = (url) => url.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "").toLowerCase();

/**
 * Ensures every URL in the answer came from a web search result in this run.
 * - A URL that matches a returned URL (ignoring protocol, "www." and trailing slash) is
 *   replaced by the exact returned URL.
 * - Any other URL is removed; a Markdown link [text](url) keeps only its text.
 */
function verifyUrls(text, allowedUrls) {
  const canonical = new Map([...allowedUrls].map((u) => [urlKey(u), u]));
  const removed = [];
  const resolve = (rawUrl) => canonical.get(urlKey(rawUrl)) ?? null;

  // 1) Markdown links: [label](url)
  let out = text.replace(/\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label, url) => {
    const verified = resolve(url);
    if (verified) return `[${label}](${verified})`;
    removed.push(url);
    return label;
  });

  // 2) Bare URLs (skip ones already inside a verified Markdown link)
  out = out.replace(/(\]\()?(https?:\/\/[^\s<>()"'\]]+)/g, (match, mdPrefix, raw) => {
    if (mdPrefix) return match;
    const url = raw.replace(/[.,;:!?*_`]+$/, "");
    const trailing = raw.slice(url.length);
    const verified = resolve(url);
    if (verified) return verified + trailing;
    removed.push(url);
    return `[unverified link removed]${trailing}`;
  });

  if (removed.length) log(`removed ${removed.length} URL(s) not returned by web search: ${removed.join(" , ")}`);
  return out;
}

app.use(express.json({ limit: "10kb" }));

app.post("/shopping/chat", async (req, res) => {
  const requestId = randomUUID().slice(0, 8);

  return requestContext.run({ requestId }, async () => {
    const validationError = validate(req.body);
    if (validationError) {
      log(`400 ${validationError}`);
      return res.status(400).json({ error: validationError });
    }

    const cleanPrompt = req.body.prompt.trim();
    log(`POST /shopping/chat | prompt: ${JSON.stringify(cleanPrompt)}`);
    const started = Date.now();

    try {
      const result = await agent.invoke(
        { messages: [{ role: "user", content: cleanPrompt }] },
        { signal: AbortSignal.timeout(AGENT_TIMEOUT_MS), recursionLimit: 25 }
      );

      const messages = result?.messages ?? [];
      const allowedUrls = summariseTrace(messages);

      const text = extractText(messages.at(-1));
      if (!text) {
        log("502 agent returned an empty final message.");
        return res.status(502).json(GENERIC_502);
      }

      log(`200 done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
      return res.status(200).json({ response: verifyUrls(text, allowedUrls) });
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
  console.log(`Shopping advisor API listening on http://localhost:${PORT} (model: ${MODEL_NAME}, tools: ${ALL_TOOL_NAMES.join(", ")})`);
});
