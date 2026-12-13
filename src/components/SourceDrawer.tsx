"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Search, X } from "lucide-react";
import type { Chunk, Citation } from "@/types/groundtutor";

interface SourceDrawerProps {
  open: boolean;
  chunks: Chunk[];
  activeCitation: Citation | null;
  onClose: () => void;
}

function renderHighlightedText(text: string, quote?: string) {
  const cleanQuote = quote?.trim();
  if (!cleanQuote) return text;

  const lowerText = text.toLowerCase();
  const lowerQuote = cleanQuote.toLowerCase();
  const matchIdx = lowerText.indexOf(lowerQuote);
  if (matchIdx === -1) return text;

  const before = text.slice(0, matchIdx);
  const matched = text.slice(matchIdx, matchIdx + cleanQuote.length);
  const after = text.slice(matchIdx + cleanQuote.length);

  return (
    <>
      {before}
      <mark className="rounded bg-amber-200 px-1 py-0.5 font-medium text-slate-950 ring-1 ring-amber-300">
        {matched}
      </mark>
      {after}
    </>
  );
}

export function SourceDrawer({
  open,
  chunks,
  activeCitation,
  onClose,
}: SourceDrawerProps) {
  const [filterText, setFilterText] = useState("");
  const chunkRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!open || !activeCitation) return;
    const el = chunkRefs.current[activeCitation.chunkId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [open, activeCitation]);

  if (!open) return null;

  const visibleChunks = filterText.trim()
    ? chunks.filter(
        (c) =>
          c.text.toLowerCase().includes(filterText.trim().toLowerCase()) ||
          c.location.toLowerCase().includes(filterText.trim().toLowerCase())
      )
    : chunks;

  return (
    <>
      {/* Mobile backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] xl:hidden"
        aria-hidden="true"
      />

      <aside
        aria-label="Source Material Viewer"
        className="fixed inset-y-0 right-0 z-40 flex w-[min(92vw,420px)] flex-col border-l border-slate-200 bg-white shadow-2xl xl:static xl:z-auto xl:w-full xl:rounded-2xl xl:border xl:shadow-sm xl:h-[calc(100vh-6.25rem)] xl:sticky xl:top-[4.75rem]"
      >
        <div className="border-b border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-sky-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Source Material
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 tabular-nums">
                {chunks.length} chunks
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Source Material viewer"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="relative mt-3">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter chunks or locations..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
          {visibleChunks.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No source chunks match &ldquo;{filterText}&rdquo;.
            </p>
          ) : (
            visibleChunks.map((chunk) => {
              const isCited = activeCitation?.chunkId === chunk.id;
              return (
                <div
                  key={chunk.id}
                  ref={(el) => {
                    chunkRefs.current[chunk.id] = el;
                  }}
                  className={`rounded-xl border p-3.5 transition-all ${
                    isCited
                      ? "border-amber-400 bg-amber-50/40 ring-2 ring-amber-300/60"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                      {chunk.location}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {chunk.id}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-700">
                    {isCited
                      ? renderHighlightedText(chunk.text, activeCitation?.quote)
                      : chunk.text}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </aside>
    </>
  );
}
