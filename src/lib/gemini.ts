import { GoogleGenAI, type ContentListUnion, type Schema } from "@google/genai";

const MODEL_NAME = "gemini-3.5-flash-lite";

export class GeminiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 500, code = "GEMINI_ERROR") {
    super(message);
    this.name = "GeminiApiError";
    this.status = status;
    this.code = code;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError(
      "Server configuration error: GEMINI_API_KEY is missing. Please add GEMINI_API_KEY to .env.local and restart the Next.js server.",
      503,
      "MISSING_API_KEY"
    );
  }
  return new GoogleGenAI({ apiKey });
}

function parseJsonSafely<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(withoutFences) as T;
  } catch (err) {
    console.error("[GroundTutor] INVALID_AI_JSON:", {
      error: err,
      rawTextPreview: rawText.slice(0, 500),
    });
    throw new GeminiApiError(
      "The AI tutor returned an unexpected response format. Please try again.",
      502,
      "INVALID_AI_JSON"
    );
  }
}

export async function generateStructuredJson<T>(params: {
  systemInstruction: string;
  contents: ContentListUnion;
  temperature: number;
  responseSchema: Schema;
  model?: string;
}): Promise<T> {
  const ai = getClient();
  const modelName = params.model || MODEL_NAME;

  try {
    const response = await ai.models.generateContent({
      model: modelName,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        temperature: params.temperature,
        responseMimeType: "application/json",
        responseSchema: params.responseSchema,
      },
    });

    const text = response.text;
    if (!text || !text.trim()) {
      console.error("[GroundTutor] EMPTY_AI_RESPONSE:", {
        model: modelName,
        candidates: response.candidates,
        promptFeedback: response.promptFeedback,
      });
      throw new GeminiApiError(
        "The AI tutor returned an empty response. Please try again.",
        502,
        "EMPTY_AI_RESPONSE"
      );
    }

    return parseJsonSafely<T>(text);
  } catch (error) {
    if (error instanceof GeminiApiError) {
      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);
    const lower = message.toLowerCase();

    if (
      lower.includes("429") ||
      lower.includes("rate limit") ||
      lower.includes("resource_exhausted") ||
      lower.includes("quota")
    ) {
      throw new GeminiApiError(
        "Gemini API rate limit or quota reached. Please wait a few seconds and try again.",
        429,
        "RATE_LIMITED"
      );
    }

    if (
      lower.includes("api key") ||
      lower.includes("401") ||
      lower.includes("403") ||
      lower.includes("permission_denied")
    ) {
      throw new GeminiApiError(
        "Gemini API authentication failed. Please verify your GEMINI_API_KEY in .env.local.",
        401,
        "INVALID_API_KEY"
      );
    }

    console.error("[GroundTutor] GEMINI_REQUEST_FAILED:", error);
    throw new GeminiApiError(
      "Unable to reach the Gemini tutor service right now. Please try again shortly.",
      502,
      "GEMINI_REQUEST_FAILED"
    );
  }
}
