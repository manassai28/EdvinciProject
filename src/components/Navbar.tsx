"use client";

import {
  BookOpenCheck,
  FileText,
  Globe,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  SUPPORTED_LANGUAGES,
  type SupportedLanguage,
} from "@/types/groundtutor";

interface NavbarProps {
  hasMaterial: boolean;
  materialTitle?: string;
  chunkCount?: number;
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  isSourceOpen: boolean;
  onToggleSource: () => void;
  onRequestDelete: () => void;
}

export function Navbar({
  hasMaterial,
  materialTitle,
  chunkCount = 0,
  language,
  onLanguageChange,
  isSourceOpen,
  onToggleSource,
  onRequestDelete,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white shadow-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30">
            <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-lg font-semibold tracking-tight text-white">
                GroundTutor
              </span>
              <span className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-400/30 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Source-Grounded
              </span>
            </div>
            {hasMaterial && materialTitle ? (
              <p className="truncate text-xs text-slate-300 max-w-[260px] sm:max-w-[420px]">
                {materialTitle}
              </p>
            ) : (
              <p className="hidden text-xs text-slate-400 sm:block">
                Personal study tutor built strictly from your uploaded notes
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus-within:ring-2 focus-within:ring-sky-400">
            <Globe className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            <span className="sr-only">Tutor Language</span>
            <select
              aria-label="Tutor Language"
              value={language}
              onChange={(e) =>
                onLanguageChange(e.target.value as SupportedLanguage)
              }
              className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang} className="bg-slate-900 text-white">
                  {lang}
                </option>
              ))}
            </select>
          </label>

          {hasMaterial && (
            <>
              <button
                type="button"
                onClick={onToggleSource}
                aria-expanded={isSourceOpen}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  isSourceOpen
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-100"
                    : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Source Material</span>
                <span className="rounded bg-slate-950/50 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-300">
                  {chunkCount}
                </span>
              </button>

              <button
                type="button"
                onClick={onRequestDelete}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/25 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Delete Material</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
