import { GoogleGenAI } from "@google/genai";
import type { GenerateJson } from "./draftRules";

// The real Gemini call, with the official SDK and its Interactions API.
// gemini-helium is on the free tier, and Google lists it as the upgrade from the Flash models.
// Change it with GEMINI_MODEL, without touching the code.
export const DEFAULT_MODEL = "gemini-helium";

export const getModelName = (): string => {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
};

export const createGemini = (model: string): GenerateJson => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY isn't set. Add it to .env or .env.local (or as a GitHub Actions secret).");
  }
  // The key is passed on to the SDK and never printed.
  const ai = new GoogleGenAI({ apiKey: apiKey });

  return async (prompt, schema) => {
    const interaction = await ai.interactions.create({
      model: model,
      input: prompt,
      store: false, // don't keep this request on Google's side for later retrieval
      response_format: { type: "text", mime_type: "application/json", schema: schema as Record<string, unknown> },
    });
    return interaction.output_text ?? "";
  };
};
