import "dotenv/config";
import { ChatGoogle } from "@langchain/google";

// Fail fast on startup if configuration is missing.
// Never log the key itself — only whether it is present.
if (!process.env.GEMINI_API_KEY?.trim()) {
  throw new Error("Missing GEMINI_API_KEY. Copy .env.example to .env and set your key.");
}
if (!process.env.GEMINI_MODEL?.trim()) {
  throw new Error("Missing GEMINI_MODEL. Set it in .env (e.g. GEMINI_MODEL=gemini-3.5-flash-lite).");
}

export const MODEL_NAME = process.env.GEMINI_MODEL.trim();

// One reusable LangChain chat model, created once at module load (not per request).
// Low temperature keeps scores consistent between runs.
export const llm = new ChatGoogle({
  model: MODEL_NAME,
  apiKey: process.env.GEMINI_API_KEY.trim(),
  temperature: 0.2,
  maxRetries: 2,
});
