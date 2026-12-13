import * as cheerio from "cheerio";
import { PDFParse } from "pdf-parse";
import { Type } from "@google/genai";
import { generateStructuredJson } from "@/lib/gemini";
import type { Chunk } from "@/types/groundtutor";

export class IngestValidationError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "IngestValidationError";
    this.status = status;
  }
}

const MAX_CHUNKS = 120;
const MAX_TOTAL_CHARS = 80_000;

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function splitLongParagraph(paragraph: string, maxLen = 700): string[] {
  if (paragraph.length <= maxLen) return [paragraph];
  const sentences = paragraph.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  if (!sentences || sentences.length <= 1) {
    const parts: string[] = [];
    for (let i = 0; i < paragraph.length; i += maxLen) {
      parts.push(paragraph.slice(i, i + maxLen).trim());
    }
    return parts.filter(Boolean);
  }

  const results: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const clean = sentence.trim();
    if (!clean) continue;
    if (current && current.length + clean.length + 1 > maxLen) {
      results.push(current.trim());
      current = clean;
    } else {
      current = current ? `${current} ${clean}` : clean;
    }
  }
  if (current.trim()) results.push(current.trim());
  return results;
}

function splitIntoCleanParagraphs(raw: string): string[] {
  const normalized = normalizeWhitespace(raw);
  if (!normalized) return [];

  const rawBlocks = normalized.split(/\n\s*\n/);
  const paragraphs: string[] = [];

  for (const block of rawBlocks) {
    const collapsed = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .join(" ");

    if (!collapsed) continue;
    // Skip isolated page numbers like "12" or "Page 3"
    if (/^(page\s*)?\d{1,4}$/i.test(collapsed)) continue;

    for (const part of splitLongParagraph(collapsed)) {
      if (part.length >= 12) {
        paragraphs.push(part);
      }
    }
  }

  return paragraphs;
}

function enforceLimits(chunks: Chunk[]): Chunk[] {
  const limited: Chunk[] = [];
  let totalChars = 0;

  for (const chunk of chunks) {
    if (limited.length >= MAX_CHUNKS) break;
    if (totalChars + chunk.text.length > MAX_TOTAL_CHARS && limited.length > 0) {
      break;
    }
    limited.push({
      ...chunk,
      id: `C${limited.length + 1}`,
    });
    totalChars += chunk.text.length;
  }

  return limited;
}

export function chunkPlainText(rawText: string): {
  titleSuggestion: string;
  chunks: Chunk[];
} {
  const normalized = normalizeWhitespace(rawText);
  if (!normalized || normalized.length < 30) {
    throw new IngestValidationError(
      "Please enter at least 30 characters of study material so GroundTutor can build topics and questions."
    );
  }

  const rawBlocks = normalized.split(/\n\s*\n/);
  const chunks: Chunk[] = [];
  let sectionNum = 1;
  let paraInSection = 0;
  let titleSuggestion = "";

  for (const block of rawBlocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const firstLine = lines[0];
    const isMarkdownHeading = /^#{1,4}\s+.+/.test(firstLine);
    const isShortHeading =
      lines.length === 1 &&
      firstLine.length <= 80 &&
      !/[.!?]$/.test(firstLine) &&
      chunks.length > 0;

    if (isMarkdownHeading || isShortHeading) {
      const headingText = firstLine.replace(/^#{1,4}\s+/, "").trim();
      if (!titleSuggestion && headingText.length >= 3) {
        titleSuggestion = headingText;
      }
      if (paraInSection > 0) {
        sectionNum += 1;
        paraInSection = 0;
      }
      if (lines.length > 1) {
        const body = lines.slice(1).join(" ");
        for (const part of splitLongParagraph(body)) {
          paraInSection += 1;
          chunks.push({
            id: `C${chunks.length + 1}`,
            location: `Section ${sectionNum}, ¶${paraInSection}`,
            text: `${headingText}: ${part}`,
          });
        }
      }
      continue;
    }

    const combined = lines.join(" ");
    for (const part of splitLongParagraph(combined)) {
      if (part.length < 12) continue;
      paraInSection += 1;
      chunks.push({
        id: `C${chunks.length + 1}`,
        location: `Section ${sectionNum}, ¶${paraInSection}`,
        text: part,
      });
    }
  }

  if (chunks.length === 0) {
    const fallbackParts = splitIntoCleanParagraphs(normalized);
    fallbackParts.forEach((part, idx) => {
      chunks.push({
        id: `C${idx + 1}`,
        location: `Section 1, ¶${idx + 1}`,
        text: part,
      });
    });
  }

  const limited = enforceLimits(chunks);
  if (limited.length === 0) {
    throw new IngestValidationError(
      "Could not extract meaningful paragraphs from your notes. Try adding a few full sentences."
    );
  }

  return {
    titleSuggestion: titleSuggestion || "Study Notes",
    chunks: limited,
  };
}

export async function chunkPdfBuffer(
  buffer: Buffer,
  fileName: string
): Promise<{ titleSuggestion: string; chunks: Chunk[] }> {
  if (!buffer || buffer.length === 0) {
    throw new IngestValidationError("The uploaded PDF file is empty.");
  }

  // Basic PDF magic bytes check
  const header = buffer.subarray(0, 5).toString("ascii");
  if (!header.startsWith("%PDF-")) {
    throw new IngestValidationError(
      "This file does not appear to be a valid PDF document."
    );
  }

  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  let textResult;
  try {
    textResult = await parser.getText();
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("password")) {
      throw new IngestValidationError(
        "This PDF is password-protected. Please upload an unlocked PDF or paste the text directly."
      );
    }
    throw new IngestValidationError(
      "Unable to read this PDF. The file may be corrupted or use an unsupported encoding."
    );
  } finally {
    await parser.destroy().catch(() => {});
  }

  const chunks: Chunk[] = [];
  for (const page of textResult.pages ?? []) {
    const paragraphs = splitIntoCleanParagraphs(page.text || "");
    paragraphs.forEach((para, idx) => {
      chunks.push({
        id: `C${chunks.length + 1}`,
        location: `Page ${page.num}, ¶${idx + 1}`,
        text: para,
      });
    });
  }

  const limited = enforceLimits(chunks);
  const totalTextLen = limited.reduce((acc, c) => acc + c.text.length, 0);

  if (limited.length === 0 || totalTextLen < 40) {
    throw new IngestValidationError(
      "No readable text was found in this PDF (it may contain only scanned images). Try uploading page photos under 'Handwritten / Scanned Image' or pasting the text."
    );
  }

  const cleanTitle = fileName.replace(/\.pdf$/i, "").trim() || "Uploaded PDF";
  return { titleSuggestion: cleanTitle, chunks: limited };
}

function isDisallowedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\./.test(host)) return true;
  if (/^10\./.test(host)) return true;
  if (/^192\.168\./.test(host)) return true;
  if (/^169\.254\./.test(host)) return true;
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export async function chunkWebUrl(
  rawUrl: string
): Promise<{ titleSuggestion: string; chunks: Chunk[] }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new IngestValidationError(
      "Please enter a valid web page URL starting with http:// or https://."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new IngestValidationError(
      "Only http:// and https:// URLs are supported."
    );
  }

  if (isDisallowedHostname(parsed.hostname)) {
    throw new IngestValidationError(
      "Local or private network URLs cannot be fetched. Please provide a public web page URL."
    );
  }

  let response: Response;
  try {
    response = await fetch(parsed.toString(), {
      signal: AbortSignal.timeout(12_000),
      headers: {
        "User-Agent": "GroundTutor/1.0 (Educational Content Extractor)",
        Accept: "text/html,text/plain,application/xhtml+xml",
      },
    });
  } catch {
    throw new IngestValidationError(
      "Could not reach that URL (connection failed or timed out). Check the address and ensure the page is publicly accessible."
    );
  }

  if (!response.ok) {
    throw new IngestValidationError(
      `The web page returned HTTP ${response.status}. Try copying the article text and using 'Paste Notes' instead.`
    );
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (
    contentType &&
    !contentType.includes("text/html") &&
    !contentType.includes("text/plain") &&
    !contentType.includes("application/xhtml")
  ) {
    throw new IngestValidationError(
      `Unsupported content type (${contentType}). Please provide an HTML article URL or upload a PDF directly.`
    );
  }

  const bodyText = await response.text();
  if (contentType.includes("text/plain")) {
    const res = chunkPlainText(bodyText);
    return {
      titleSuggestion: parsed.hostname.replace(/^www\./, ""),
      chunks: res.chunks,
    };
  }

  const $ = cheerio.load(bodyText);
  const pageTitle =
    $("title").first().text().trim() ||
    $("h1").first().text().trim() ||
    parsed.hostname.replace(/^www\./, "");

  $(
    "script, style, noscript, svg, iframe, nav, footer, header, aside, form, button, [aria-hidden='true']"
  ).remove();

  const mainCandidate = $("main, article, [role='main']").first();
  const root =
    mainCandidate.length && mainCandidate.text().trim().length > 150
      ? mainCandidate
      : $("body");

  const chunks: Chunk[] = [];
  let sectionNum = 1;
  let paraInSection = 0;
  let lastAdded = "";

  root.find("h1, h2, h3, h4, p, li, blockquote, pre").each((_, el) => {
    const tag = el.tagName?.toLowerCase() || "";
    const text = normalizeWhitespace($(el).text()).replace(/\n+/g, " ");
    if (!text || text === lastAdded) return;

    if (tag === "h1" || tag === "h2" || tag === "h3" || tag === "h4") {
      if (paraInSection > 0) {
        sectionNum += 1;
        paraInSection = 0;
      }
      return;
    }

    if (text.length < 25) return;
    lastAdded = text;

    for (const part of splitLongParagraph(text)) {
      paraInSection += 1;
      chunks.push({
        id: `C${chunks.length + 1}`,
        location: `Section ${sectionNum}, ¶${paraInSection}`,
        text: part,
      });
    }
  });

  const limited = enforceLimits(chunks);
  if (limited.length === 0) {
    throw new IngestValidationError(
      "Could not extract readable study content from this URL (it may require JavaScript rendering or login). Try copying the text into 'Paste Notes'."
    );
  }

  return { titleSuggestion: pageTitle, chunks: limited };
}

export async function chunkImageWithGemini(
  buffer: Buffer,
  mimeType: string,
  fileName: string
): Promise<{ titleSuggestion: string; chunks: Chunk[] }> {
  if (!buffer || buffer.length === 0) {
    throw new IngestValidationError("The uploaded image file is empty.");
  }

  const base64Data = buffer.toString("base64");

  const extracted = await generateStructuredJson<{
    titleSuggestion: string;
    paragraphs: string[];
  }>({
    systemInstruction:
      "You are a precise OCR and note-transcription engine. Transcribe ONLY the text, definitions, formulas, and labeled diagram points actually visible in the uploaded handwritten or scanned study image. NEVER add outside explanations, corrections, or facts that are not written in the image. Split the visible content into clean, coherent paragraphs in reading order.",
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType,
            },
          },
          {
            text: "Transcribe every visible paragraph or bullet group from this study page verbatim and suggest a concise title based strictly on what is written. If the image is blank or completely illegible, return an empty paragraphs array.",
          },
        ],
      },
    ],
    temperature: 0.1,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        titleSuggestion: { type: Type.STRING },
        paragraphs: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ["titleSuggestion", "paragraphs"],
    },
  });

  const chunks: Chunk[] = [];
  for (const para of extracted.paragraphs ?? []) {
    const clean = normalizeWhitespace(para).replace(/\n+/g, " ");
    if (clean.length < 8) continue;
    for (const part of splitLongParagraph(clean)) {
      chunks.push({
        id: `C${chunks.length + 1}`,
        location: `Image 1, ¶${chunks.length + 1}`,
        text: part,
      });
    }
  }

  const limited = enforceLimits(chunks);
  if (limited.length === 0) {
    throw new IngestValidationError(
      "No legible study text could be extracted from this image. Please upload a sharper, well-lit photo."
    );
  }

  const fallbackTitle =
    fileName.replace(/\.(png|jpe?g|webp)$/i, "").trim() || "Scanned Notes";

  return {
    titleSuggestion: extracted.titleSuggestion?.trim() || fallbackTitle,
    chunks: limited,
  };
}
