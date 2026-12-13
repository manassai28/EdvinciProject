import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import {
  chunkImageWithGemini,
  chunkPdfBuffer,
  chunkPlainText,
  chunkWebUrl,
  IngestValidationError,
} from "@/lib/chunker";
import { GeminiApiError, generateStructuredJson } from "@/lib/gemini";
import { formatChunksForPrompt } from "@/lib/grounding";
import type { Chunk, SourceType, Topic } from "@/types/groundtutor";

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

function detectImageMime(file: File): string | null {
  const mime = file.type.toLowerCase();
  if (ALLOWED_IMAGE_TYPES.has(mime)) {
    return mime === "image/jpg" ? "image/jpeg" : mime;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".png")) return "image/png";
  if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return "image/jpeg";
  }
  if (lowerName.endsWith(".webp")) return "image/webp";
  return null;
}

function detectIsPdf(file: File): boolean {
  const mime = file.type.toLowerCase();
  return mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function buildFallbackTopics(chunks: Chunk[]): Topic[] {
  const targetCount = Math.min(Math.max(4, Math.ceil(chunks.length / 3)), 6);
  const groupCount = Math.min(targetCount, chunks.length);
  const perGroup = Math.ceil(chunks.length / groupCount);
  const topics: Topic[] = [];

  for (let i = 0; i < groupCount; i++) {
    const slice = chunks.slice(i * perGroup, (i + 1) * perGroup);
    if (slice.length === 0) continue;
    topics.push({
      id: `T${i + 1}`,
      title: `Study Section ${i + 1}`,
      summary: slice[0].text.slice(0, 140),
      chunkIds: slice.map((c) => c.id),
      masteryScore: null,
      attempts: 0,
      difficulty: "Medium",
      reviewStage: 0,
      nextReviewAt: null,
    });
  }

  return topics;
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    let sourceType: SourceType | null = null;
    let customTitle = "";
    let extractedTitle = "";
    let chunks: Chunk[] = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawSource = String(formData.get("sourceType") || "").trim();
      customTitle = String(formData.get("title") || "").trim();
      const file = formData.get("file");

      if (rawSource === "pdf") {
        sourceType = "pdf";
        if (!(file instanceof File)) {
          throw new IngestValidationError("Please choose a PDF file to upload.");
        }
        if (!detectIsPdf(file)) {
          throw new IngestValidationError(
            "Unsupported file type. Please upload a valid .pdf file."
          );
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new IngestValidationError(
            "PDF exceeds the 15 MB upload limit. Please upload a smaller file."
          );
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        const res = await chunkPdfBuffer(buffer, file.name);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else if (rawSource === "image") {
        sourceType = "image";
        if (!(file instanceof File)) {
          throw new IngestValidationError(
            "Please select an image of handwritten or scanned notes."
          );
        }
        const mime = detectImageMime(file);
        if (!mime) {
          throw new IngestValidationError(
            "Unsupported image format. Please upload a .png, .jpg, .jpeg, or .webp image."
          );
        }
        if (file.size > MAX_UPLOAD_BYTES) {
          throw new IngestValidationError(
            "Image exceeds the 15 MB upload limit. Please upload a smaller photo."
          );
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        const res = await chunkImageWithGemini(buffer, mime, file.name);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else if (rawSource === "text") {
        sourceType = "text";
        const text = String(formData.get("text") || "");
        const res = chunkPlainText(text);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else if (rawSource === "url") {
        sourceType = "url";
        const url = String(formData.get("url") || "");
        const res = await chunkWebUrl(url);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else {
        throw new IngestValidationError(
          "Unsupported ingestion sourceType. Use 'pdf', 'text', 'url', or 'image'."
        );
      }
    } else {
      let body: Record<string, unknown>;
      try {
        body = (await request.json()) as Record<string, unknown>;
      } catch {
        throw new IngestValidationError("Invalid JSON request body.");
      }

      const rawSource = String(body.sourceType || "").trim();
      customTitle = typeof body.title === "string" ? body.title.trim() : "";

      if (rawSource === "text") {
        sourceType = "text";
        const text = typeof body.text === "string" ? body.text : "";
        const res = chunkPlainText(text);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else if (rawSource === "url") {
        sourceType = "url";
        const url = typeof body.url === "string" ? body.url : "";
        const res = await chunkWebUrl(url);
        extractedTitle = res.titleSuggestion;
        chunks = res.chunks;
      } else {
        throw new IngestValidationError(
          "Unsupported request. Upload PDF/image via multipart form-data or send JSON with sourceType 'text' or 'url'."
        );
      }
    }

    const desiredTopicRange =
      chunks.length >= 4
        ? "4 to 8"
        : `${Math.max(1, chunks.length)} to ${Math.max(1, chunks.length)}`;

    const organized = await generateStructuredJson<{
      title: string;
      topics: Array<{
        title: string;
        summary: string;
        chunkIds: string[];
      }>;
    }>({
      systemInstruction:
        "You are organizing a learner's study material into structured study topics. STRICT GROUNDING RULE: Base topic titles and summaries EXCLUSIVELY on the provided indexed chunks. Never introduce outside terminology, external concepts, or unstated facts. Every chunkId in each topic MUST exactly match one of the provided chunk IDs.",
      contents: `Analyze these ${chunks.length} indexed study chunks and organize them into ${desiredTopicRange} distinct, coherent study topics covering the material.

Return JSON with:
- "title": a concise, accurate title for the overall study material derived strictly from the content.
- "topics": array of ${desiredTopicRange} study topics, each having:
  - "title": short topic title (3-7 words)
  - "summary": 1-2 sentence grounded summary using ONLY facts in those chunks
  - "chunkIds": non-empty array of relevant chunk IDs (e.g. ["C1", "C2"])

STUDY MATERIAL CHUNKS:
${formatChunksForPrompt(chunks)}`,
      temperature: 0.2,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          topics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                chunkIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ["title", "summary", "chunkIds"],
            },
          },
        },
        required: ["title", "topics"],
      },
    });

    const validIds = new Set(chunks.map((c) => c.id));
    const cleanedTopics: Topic[] = [];

    for (const rawTopic of organized.topics ?? []) {
      const filteredIds = Array.from(
        new Set((rawTopic.chunkIds ?? []).filter((id) => validIds.has(id)))
      );
      if (filteredIds.length === 0) continue;

      cleanedTopics.push({
        id: `T${cleanedTopics.length + 1}`,
        title: rawTopic.title?.trim() || `Topic ${cleanedTopics.length + 1}`,
        summary:
          rawTopic.summary?.trim() ||
          chunks.find((c) => c.id === filteredIds[0])?.text.slice(0, 140) ||
          "",
        chunkIds: filteredIds,
        masteryScore: null,
        attempts: 0,
        difficulty: "Medium",
        reviewStage: 0,
        nextReviewAt: null,
      });

      if (cleanedTopics.length >= 8) break;
    }

    const finalTopics =
      cleanedTopics.length > 0 ? cleanedTopics : buildFallbackTopics(chunks);

    // Ensure every chunk is reachable through at least one topic if possible
    const assigned = new Set(finalTopics.flatMap((t) => t.chunkIds));
    chunks.forEach((chunk, index) => {
      if (!assigned.has(chunk.id)) {
        const target = finalTopics[index % finalTopics.length];
        target.chunkIds.push(chunk.id);
      }
    });

    const finalTitle =
      customTitle || organized.title?.trim() || extractedTitle || "Study Material";

    return NextResponse.json({
      title: finalTitle,
      sourceType,
      chunks,
      topics: finalTopics,
    });
  } catch (error) {
    if (error instanceof IngestValidationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof GeminiApiError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    return NextResponse.json(
      {
        error:
          "Something went wrong while processing your study material. Please check your input and try again.",
      },
      { status: 500 }
    );
  }
}
