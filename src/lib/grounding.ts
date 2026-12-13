import type { Chunk, Citation } from "@/types/groundtutor";

/**
 * Verifies model-returned citations against the actual source chunks so that
 * every clickable citation pill resolves to a real chunk and verbatim quote.
 */
export function normalizeCitations(
  rawCitations: Array<{
    chunkId?: string;
    location?: string;
    quote?: string;
    relevance?: string;
  }> | undefined,
  chunks: Chunk[]
): Citation[] {
  if (!rawCitations || rawCitations.length === 0 || chunks.length === 0) {
    return [];
  }

  const chunkMap = new Map(chunks.map((c) => [c.id, c]));
  const locationMap = new Map(chunks.map((c) => [c.location, c]));
  const normalized: Citation[] = [];

  for (const item of rawCitations) {
    const candidateQuote = (item.quote || "").trim();
    let matchedChunk =
      (item.chunkId && chunkMap.get(item.chunkId)) ||
      (item.location && locationMap.get(item.location)) ||
      undefined;

    if (!matchedChunk && candidateQuote.length >= 12) {
      const lowerQuote = candidateQuote.toLowerCase();
      matchedChunk = chunks.find((c) =>
        c.text.toLowerCase().includes(lowerQuote)
      );
    }

    if (!matchedChunk) continue;

    // Ensure the quote actually exists verbatim in the chunk text (case-insensitive check,
    // snapping to the exact casing inside matchedChunk.text for clean highlighting).
    let finalQuote = "";
    if (candidateQuote.length >= 6) {
      const idx = matchedChunk.text
        .toLowerCase()
        .indexOf(candidateQuote.toLowerCase());
      if (idx !== -1) {
        finalQuote = matchedChunk.text.slice(idx, idx + candidateQuote.length);
      }
    }

    if (!finalQuote) {
      // Fall back to a crisp verbatim snippet from the matched chunk
      finalQuote =
        matchedChunk.text.length > 180
          ? `${matchedChunk.text.slice(0, 180).trim()}`
          : matchedChunk.text;
    }

    // Deduplicate identical chunkId + quote pairs
    const alreadyPresent = normalized.some(
      (c) => c.chunkId === matchedChunk.id && c.quote === finalQuote
    );
    if (alreadyPresent) continue;

    normalized.push({
      chunkId: matchedChunk.id,
      location: matchedChunk.location,
      quote: finalQuote,
      ...(item.relevance ? { relevance: item.relevance } : {}),
    });
  }

  return normalized;
}

export function formatChunksForPrompt(chunks: Chunk[]): string {
  return chunks
    .map((c) => `[${c.id} | ${c.location}]\n${c.text}`)
    .join("\n\n");
}
