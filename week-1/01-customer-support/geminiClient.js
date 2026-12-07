import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

// Fail fast on startup if configuration is missing.
// Never log the key itself — only whether it is present.
if (!process.env.GEMINI_API_KEY?.trim()) {
  throw new Error("Missing GEMINI_API_KEY. Copy .env.example to .env and set your key.");
}
if (!process.env.GEMINI_MODEL?.trim()) {
  throw new Error("Missing GEMINI_MODEL. Set it in .env (e.g. GEMINI_MODEL=gemini-3.5-flash-lite).");
}

// The model identifier comes only from configuration.
export const MODEL_NAME = process.env.GEMINI_MODEL.trim();

// One reusable client, created once at module load (not per request).
export const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
