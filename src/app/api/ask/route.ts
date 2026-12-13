import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import { GeminiApiError, generateStructuredJson } from "@/lib/gemini";
import { formatChunksForPrompt, normalizeCitations } from "@/lib/grounding";
import type { AskResponse, Chunk } from "@/types/groundtutor";

const NOT_COVERED_FALLBACK: Record<string, string> = {
  English: "This isn't covered in your material.",
  Hindi: "यह आपकी अध्ययन सामग्री में शामिल नहीं है।",
  Spanish: "Esto no está cubierto en tu material.",
  French: "Cela n'est pas couvert dans votre support d'étude.",
};

export async function POST(request: Request) {
  try {
    let body: {
      userQuestion?: string;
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

    const { userQuestion = "", chunks = [], language = "English" } = body;

    if (!userQuestion.trim()) {
      return NextResponse.json(
        { error: "Please enter a question about your study material." },
        { status: 400 }
      );
    }

    if (!Array.isArray(chunks) || chunks.length === 0) {
      return NextResponse.json(
        { error: "No study material chunks were provided." },
        { status: 400 }
      );
    }

    const rawAnswer = await generateStructuredJson<AskResponse>({
      systemInstruction: `You are GroundTutor's strictly grounded Q&A tutor.
ABSOLUTE GROUNDING & REFUSAL RULES:
1. Answer the user's question USING ONLY facts explicitly stated in the provided source chunks.
2. NEVER use general knowledge, background facts, or external context—even for common concepts or definitions—if they are not directly supported by the chunks.
3. STRICT REFUSAL RULE: If the question is not directly answered by the provided chunks, you MUST return:
   { "covered": false, "answer": "<exact translation of 'This isn't covered in your material.' in ${language}>", "citations": [] }
4. If the question IS directly answered by the chunks:
   - Set "covered": true
   - Write "answer" clearly and concisely in ${language}, strictly reflecting ONLY the chunks.
   - Include 1 to 3 "citations" with exact "chunkId", "location", and verbatim "quote" copied word-for-word from the original chunk text (never translate or alter "quote").`,
      contents: `LEARNER QUESTION:
${userQuestion}

RESPONSE LANGUAGE: ${language}

SOURCE CHUNKS:
${formatChunksForPrompt(chunks)}`,
      temperature: 0.1,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          covered: { type: Type.BOOLEAN },
          answer: { type: Type.STRING },
          citations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chunkId: { type: Type.STRING },
                location: { type: Type.STRING },
                quote: { type: Type.STRING },
              },
              required: ["chunkId", "location", "quote"],
            },
          },
        },
        required: ["covered", "answer", "citations"],
      },
    });

    if (!rawAnswer.covered) {
      return NextResponse.json({
        covered: false,
        answer:
          rawAnswer.answer?.trim() ||
          NOT_COVERED_FALLBACK[language] ||
          NOT_COVERED_FALLBACK.English,
        citations: [],
      });
    }

    const verifiedCitations = normalizeCitations(rawAnswer.citations, chunks);
    if (verifiedCitations.length === 0) {
      // Enforce strict provenance: without any verifiable chunk citation, refuse.
      return NextResponse.json({
        covered: false,
        answer: NOT_COVERED_FALLBACK[language] || NOT_COVERED_FALLBACK.English,
        citations: [],
      });
    }

    return NextResponse.json({
      covered: true,
      answer: rawAnswer.answer?.trim() || "",
      citations: verifiedCitations,
    });
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Unable to answer your question right now. Please try again." },
      { status: 500 }
    );
  }
}
