import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { GeminiApiError, generateStructuredJson } from "@/lib/gemini";
import { formatChunksForPrompt, normalizeCitations } from "@/lib/grounding";
import type { Chunk, GradeResult } from "@/types/groundtutor";

export async function POST(request: Request) {
  try {
    let body: {
      question?: string;
      userAnswer?: string;
      expectedKeyPoints?: string[];
      chunks?: Chunk[];
      language?: string;
    };

    try {
      body = (await request.json()) as typeof body;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const {
      question = "",
      userAnswer = "",
      expectedKeyPoints = [],
      chunks = [],
      language = "English",
    } = body;

    if (!question.trim() || !Array.isArray(chunks) || chunks.length === 0) {
      return NextResponse.json(
        { error: "Question and source chunks are required for grading." },
        { status: 400 }
      );
    }

    if (!userAnswer.trim()) {
      return NextResponse.json(
        { error: "Please write or dictate an answer before submitting." },
        { status: 400 }
      );
    }

    const rawGrade = await generateStructuredJson<GradeResult>({
      systemInstruction: `You are GroundTutor's strict source-grounded evaluator.
ABSOLUTE GRADING GUARDRAILS:
1. Evaluate the learner's answer EXCLUSIVELY against the provided source chunks and expectedKeyPoints.
2. NEVER mark an answer wrong using facts outside the provided chunks, and NEVER import external corrections or definitions not written in the chunks.
3. If the learner contradicts the material or omits key details, clearly explain what the material actually states.
4. Write "whatWasRight", "whatWasMissing", "followUpHint", and each citation's "relevance" in ${language}.
5. In "citations", every "quote" MUST be an exact, verbatim substring copied directly from the original chunk text (keep the quote in the source material's original language/wording — do NOT translate or paraphrase "quote"). Include 1 to 3 relevant citations.
6. Return score (integer 0-100) and verdict ("Strong" for >= 80, "Partial" for 50-79, "Needs Work" for < 50).`,
      contents: `QUESTION:
${question}

EXPECTED KEY POINTS (from material):
${expectedKeyPoints.map((p, i) => `${i + 1}. ${p}`).join("\n")}

LEARNER ANSWER:
${userAnswer}

FEEDBACK LANGUAGE: ${language}

SOURCE CHUNKS:
${formatChunksForPrompt(chunks)}`,
      temperature: 0.1,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.INTEGER },
          verdict: {
            type: Type.STRING,
            enum: ["Strong", "Partial", "Needs Work"],
          },
          whatWasRight: { type: Type.STRING },
          whatWasMissing: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chunkId: { type: Type.STRING },
                location: { type: Type.STRING },
                quote: { type: Type.STRING },
                relevance: { type: Type.STRING },
              },
              required: ["chunkId", "location", "quote", "relevance"],
            },
          },
          followUpHint: { type: Type.STRING },
        },
        required: [
          "score",
          "verdict",
          "whatWasRight",
          "whatWasMissing",
          "citations",
          "followUpHint",
        ],
      },
    });

    const clampedScore = Math.max(0, Math.min(100, Math.round(rawGrade.score ?? 0)));
    const normalizedVerdict: GradeResult["verdict"] =
      clampedScore >= 80
        ? "Strong"
        : clampedScore >= 50
          ? "Partial"
          : "Needs Work";

    const verifiedCitations = normalizeCitations(rawGrade.citations, chunks);

    return NextResponse.json({
      score: clampedScore,
      verdict: normalizedVerdict,
      whatWasRight: rawGrade.whatWasRight?.trim() || "",
      whatWasMissing: rawGrade.whatWasMissing?.trim() || "",
      citations: verifiedCitations,
      followUpHint: rawGrade.followUpHint?.trim() || "",
    });
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to grade your answer right now. Please try again." },
      { status: 500 }
    );
  }
}
