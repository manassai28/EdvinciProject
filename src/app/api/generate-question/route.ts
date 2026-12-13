import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { GeminiApiError, generateStructuredJson } from "@/lib/gemini";
import { formatChunksForPrompt } from "@/lib/grounding";
import {
  QUESTION_TYPES,
  type Chunk,
  type Difficulty,
  type QuestionType,
  type Topic,
} from "@/types/groundtutor";

const DIFFICULTY_GUIDE: Record<Difficulty, string> = {
  Easy: "Focus on one core mechanism or rule directly explained in the chunks, with a clear, approachable conceptual prompt.",
  Medium:
    "Connect two related mechanisms, conditions, or cause-and-effect steps stated in the chunks.",
  Hard: "Probe edge cases, nuanced interactions, thresholds, or subtle contradictions grounded strictly in the chunks.",
};

const TYPE_GUIDE: Record<QuestionType, string> = {
  "Why...":
    'Ask a "Why..." conceptual question probing the reasoning, cause, or design rationale explicitly described in the chunks.',
  "What would happen if...":
    'Ask a "What would happen if..." scenario question based strictly on a rule, condition, or edge case in the chunks.',
  "Explain in your own words...":
    'Ask an "Explain in your own words..." synthesis question about a mechanism or process covered in the chunks.',
  "Spot the mistake":
    'Present a plausible-sounding 1-2 sentence claim about the topic that contains ONE subtle factual flaw directly contradicting the chunks, and ask the learner to identify the mistake and state what the material actually says.',
};

export async function POST(request: Request) {
  try {
    let body: {
      topic?: Topic;
      chunks?: Chunk[];
      previousQuestions?: string[];
      difficulty?: Difficulty;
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

    const { topic, chunks, previousQuestions = [], difficulty = "Medium", language = "English" } =
      body;

    if (!topic || !Array.isArray(chunks) || chunks.length === 0) {
      return NextResponse.json(
        { error: "A valid topic and at least one source chunk are required." },
        { status: 400 }
      );
    }

    const nextType: QuestionType =
      QUESTION_TYPES[previousQuestions.length % QUESTION_TYPES.length];

    const prevListText =
      previousQuestions.length > 0
        ? previousQuestions.map((q, i) => `${i + 1}. ${q}`).join("\n")
        : "None yet.";

    const generated = await generateStructuredJson<{
      question: string;
      questionType: QuestionType;
      difficulty: Difficulty;
      expectedKeyPoints: string[];
      sourceChunkIds: string[];
    }>({
      systemInstruction: `You are GroundTutor, a strict source-grounded Socratic tutor.
ABSOLUTE RULES:
1. Base your question and expectedKeyPoints EXCLUSIVELY on the provided source chunks. NEVER rely on general knowledge or add facts, formulas, numbers, or examples not explicitly present in the chunks.
2. You MUST generate a conceptual question of type "${nextType}" — NOT rote trivia or simple yes/no recall.
3. ${TYPE_GUIDE[nextType]}
4. Difficulty level is "${difficulty}": ${DIFFICULTY_GUIDE[difficulty]}
5. Write the "question" and every item in "expectedKeyPoints" in ${language}.
6. Do NOT repeat or closely paraphrase any previous question.`,
      contents: `TOPIC: ${topic.title}
TOPIC SUMMARY: ${topic.summary}
TARGET QUESTION TYPE: ${nextType}
TARGET DIFFICULTY: ${difficulty}
OUTPUT LANGUAGE: ${language}

PREVIOUS QUESTIONS ASKED (DO NOT REPEAT):
${prevListText}

SOURCE CHUNKS FOR THIS TOPIC:
${formatChunksForPrompt(chunks)}`,
      temperature: 0.2,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          questionType: {
            type: Type.STRING,
            enum: QUESTION_TYPES,
          },
          difficulty: {
            type: Type.STRING,
            enum: ["Easy", "Medium", "Hard"],
          },
          expectedKeyPoints: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          sourceChunkIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          "question",
          "questionType",
          "difficulty",
          "expectedKeyPoints",
          "sourceChunkIds",
        ],
      },
    });

    const validChunkIds = new Set(chunks.map((c) => c.id));
    const filteredSourceIds = (generated.sourceChunkIds ?? []).filter((id) =>
      validChunkIds.has(id)
    );

    return NextResponse.json({
      question: generated.question,
      questionType: QUESTION_TYPES.includes(generated.questionType)
        ? generated.questionType
        : nextType,
      difficulty: ["Easy", "Medium", "Hard"].includes(generated.difficulty)
        ? generated.difficulty
        : difficulty,
      expectedKeyPoints: (generated.expectedKeyPoints ?? []).filter(Boolean),
      sourceChunkIds:
        filteredSourceIds.length > 0 ? filteredSourceIds : [chunks[0].id],
    });
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to generate a practice question right now. Please try again." },
      { status: 500 }
    );
  }
}
