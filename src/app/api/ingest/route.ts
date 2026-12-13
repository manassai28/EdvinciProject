import { NextResponse } from "next/server";
import { Type } from "@google/genai";
import {
  chunkImageWithGemini,
  chunkPlainText,
  chunkWebUrl,
  enforceLimits,
  IngestValidationError,
  normalizeWhitespace,
  splitLongParagraph,
} from "@/lib/chunker";
import { GeminiApiError, generateStructuredJson } from "@/lib/gemini";
import { formatChunksForPrompt } from "@/lib/grounding";
import type { Chunk, SourceType, Topic } from "@/types/groundtutor";

export const runtime = "nodejs";
export const maxDuration = 60;

const PDF_INGEST_MODEL = "gemini-3.5-flash-lite";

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

function finalizeTopics(
  rawTopics: Array<{ title: string; summary: string; chunkIds: string[] }>,
  chunks: Chunk[]
): Topic[] {
  const validIds = new Set(chunks.map((c) => c.id));
  const cleanedTopics: Topic[] = [];

  for (const rawTopic of rawTopics) {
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

  // Ensure every chunk is reachable through at least one topic
  const assigned = new Set(finalTopics.flatMap((t) => t.chunkIds));
  chunks.forEach((chunk, index) => {
    if (!assigned.has(chunk.id)) {
      const target = finalTopics[index % finalTopics.length];
      target.chunkIds.push(chunk.id);
    }
  });

  return finalTopics;
}

async function ingestPdfWithGemini(
  buffer: Buffer,
  fileName: string,
  customTitle: string
) {
  if (!buffer || buffer.length === 0) {
    throw new IngestValidationError("The uploaded PDF file is empty.");
  }

  const header = buffer.subarray(0, 5).toString("ascii");
  if (!header.startsWith("%PDF-")) {
    throw new IngestValidationError(
      "This file does not appear to be a valid PDF document."
    );
  }

  const base64Data = buffer.toString("base64");

  const extracted = await generateStructuredJson<{
    title: string;
    chunks: Array<{
      id: string;
      location: string;
      text: string;
    }>;
    topics: Array<{
      title: string;
      summary: string;
      chunkIds: string[];
    }>;
  }>({
    model: PDF_INGEST_MODEL,
    systemInstruction:
      "You are a strict document transcription and study-topic organizer. Read ONLY the text, definitions, formulas, and labeled figures actually present in the attached PDF. NEVER add outside explanations or unstated facts. Extract clean, verbatim page-indexed paragraph chunks (`Page 1, ¶1`, `Page 1, ¶2`, `Page 2, ¶1`, etc.) in reading order, and group them into 4 to 8 study topics whose chunkIds exactly match the extracted chunk IDs.",
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: base64Data,
            },
          },
          {
            text: `Extract the readable content of this PDF into indexed paragraph chunks and organize them into 4 to 8 study topics (or fewer if the document has fewer than 4 chunks).

Return JSON with:
- "title": concise, accurate title strictly from the PDF
- "chunks": array of { "id": "C1" | "C2" | ..., "location": "Page <num>, ¶<para>", "text": "<clean verbatim paragraph text>" }
- "topics": array of { "title": "<3-7 words>", "summary": "<1-2 grounded sentences>", "chunkIds": ["C1", ...] }

If the PDF is blank or completely unreadable, return an empty chunks array and empty topics array.`,
          },
        ],
      },
    ],
    temperature: 0.2,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        chunks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              location: { type: Type.STRING },
              text: { type: Type.STRING },
            },
            required: ["id", "location", "text"],
          },
        },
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
      required: ["title", "chunks", "topics"],
    },
  });

  const rawChunks: Chunk[] = [];
  const idRemap = new Map<string, string[]>();

  for (const item of extracted.chunks ?? []) {
    const cleanText = normalizeWhitespace(item.text || "").replace(/\n+/g, " ");
    if (cleanText.length < 12) continue;

    const cleanLocation =
      item.location?.trim() || `Page 1, ¶${rawChunks.length + 1}`;
    const originalId = item.id?.trim() || "";
    const parts = splitLongParagraph(cleanText);
    const mappedIds: string[] = [];

    for (const part of parts) {
      const nextId = `C${rawChunks.length + 1}`;
      rawChunks.push({
        id: nextId,
        location: cleanLocation,
        text: part,
      });
      mappedIds.push(nextId);
    }

    if (originalId && mappedIds.length > 0) {
      idRemap.set(originalId, mappedIds);
    }
  }

  const chunks = enforceLimits(rawChunks);
  const totalTextLen = chunks.reduce((acc, c) => acc + c.text.length, 0);

  if (chunks.length === 0 || totalTextLen < 40) {
    throw new IngestValidationError(
      "No readable text could be extracted from this PDF. Please upload a clearer or non-empty PDF."
    );
  }

  const remappedTopics = (extracted.topics ?? []).map((t) => ({
    title: t.title,
    summary: t.summary,
    chunkIds: (t.chunkIds ?? []).flatMap((id) => idRemap.get(id) ?? [id]),
  }));

  const topics = finalizeTopics(remappedTopics, chunks);
  const fallbackTitle =
    fileName.replace(/\.pdf$/i, "").trim() || "Uploaded PDF";

  return {
    title: customTitle || extracted.title?.trim() || fallbackTitle,
    sourceType: "pdf" as const,
    chunks,
    topics,
  };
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
        const pdfResult = await ingestPdfWithGemini(
          buffer,
          file.name,
          customTitle
        );
        return NextResponse.json(pdfResult);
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

    const finalTopics = finalizeTopics(organized.topics ?? [], chunks);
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
