"use client";

import { useState, type DragEvent, type FormEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  FileText,
  FileUp,
  Globe,
  Image as ImageIcon,
  Loader2,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import type { SourceType, StudyMaterial } from "@/types/groundtutor";

interface UploadScreenProps {
  onIngested: (material: StudyMaterial) => void;
}

type UploadTab = "pdf" | "text" | "url" | "image";

const TABS: Array<{ id: UploadTab; label: string; icon: typeof FileUp }> = [
  { id: "pdf", label: "Upload PDF", icon: FileUp },
  { id: "text", label: "Paste Notes", icon: FileText },
  { id: "url", label: "Web Page URL", icon: Globe },
  { id: "image", label: "Handwritten / Scanned Image", icon: ImageIcon },
];

export function UploadScreen({ onIngested }: UploadScreenProps) {
  const [activeTab, setActiveTab] = useState<UploadTab>("pdf");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [pageUrl, setPageUrl] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSelectImage = (file: File | null) => {
    setError(null);
    setImageFile(file);
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    if (file) {
      setImagePreviewUrl(URL.createObjectURL(file));
    } else {
      setImagePreviewUrl(null);
    }
  };

  const handleDrop = (e: DragEvent<HTMLLabelElement>, kind: "pdf" | "image") => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    setError(null);
    if (kind === "pdf") {
      setPdfFile(dropped);
    } else {
      handleSelectImage(dropped);
    }
  };

  const submitIngest = async (
    source: SourceType,
    payload: FormData | Record<string, string>
  ) => {
    setError(null);
    setIsLoading(true);
    setLoadingStage(
      source === "image"
        ? "Transcribing handwritten/scanned notes and extracting study topics..."
        : source === "url"
          ? "Fetching web page and indexing paragraphs into study topics..."
          : source === "pdf"
            ? "Extracting PDF pages and organizing grounded study topics..."
            : "Indexing your notes and organizing grounded study topics..."
    );

    try {
      const isFormData = payload instanceof FormData;
      const response = await fetch("/api/ingest", {
        method: "POST",
        headers: isFormData ? undefined : { "Content-Type": "application/json" },
        body: isFormData ? payload : JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(
          data?.error ||
            "Could not process your study material. Please check your input and try again."
        );
        return;
      }

      onIngested(data as StudyMaterial);
    } catch {
      setError(
        "Network error while contacting the server. Please verify the app is running and try again."
      );
    } finally {
      setIsLoading(false);
      setLoadingStage("");
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (activeTab === "pdf") {
      if (!pdfFile) {
        setError("Please select a PDF file to upload.");
        return;
      }
      const fd = new FormData();
      fd.append("sourceType", "pdf");
      fd.append("file", pdfFile);
      await submitIngest("pdf", fd);
      return;
    }

    if (activeTab === "text") {
      if (!pastedText.trim()) {
        setError("Please paste your study notes before continuing.");
        return;
      }
      await submitIngest("text", {
        sourceType: "text",
        title: pastedTitle.trim(),
        text: pastedText,
      });
      return;
    }

    if (activeTab === "url") {
      if (!pageUrl.trim()) {
        setError("Please enter a public web page URL.");
        return;
      }
      await submitIngest("url", {
        sourceType: "url",
        url: pageUrl.trim(),
      });
      return;
    }

    if (activeTab === "image") {
      if (!imageFile) {
        setError("Please select an image (.png, .jpg, .jpeg, .webp) to transcribe.");
        return;
      }
      const fd = new FormData();
      fd.append("sourceType", "image");
      fd.append("file", imageFile);
      await submitIngest("image", fd);
    }
  };

  const handleLoadSample = async () => {
    setError(null);
    setIsLoading(true);
    setLoadingStage("Loading sample notes on TCP Congestion Control...");
    try {
      const sampleRes = await fetch("/sample-notes.txt");
      if (!sampleRes.ok) {
        setError("Could not load sample study material file.");
        setIsLoading(false);
        return;
      }
      const sampleText = await sampleRes.text();
      await submitIngest("text", {
        sourceType: "text",
        title: "How TCP Congestion Control Works",
        text: sampleText,
      });
    } catch {
      setError("Failed to load sample study material. Please try again.");
      setIsLoading(false);
      setLoadingStage("");
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-8 sm:px-6">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-800">
          <ShieldCheck className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
          100% Source-Grounded · Zero Outside Facts · Verbatim Citations
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Study strictly from your own material
        </h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-slate-600">
          Upload a PDF, paste lecture notes, import a web article, or snap a photo
          of handwritten notes. GroundTutor builds conceptual quizzes, grades you
          only against your source, and cites every claim.
        </p>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div
          role="tablist"
          aria-label="Study material source type"
          className="flex overflow-x-auto border-b border-slate-200 bg-slate-50/70"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`upload-tab-${tab.id}`}
                aria-selected={selected}
                onClick={() => {
                  setActiveTab(tab.id);
                  setError(null);
                }}
                className={`relative flex flex-none items-center gap-2 px-4 py-3.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer sm:flex-1 sm:justify-center sm:text-sm ${
                  selected
                    ? "bg-white text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-slate-900"
                    : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="p-6">
          <div
            role="tabpanel"
            aria-labelledby={`upload-tab-${activeTab}`}
            className="space-y-4"
          >
            {activeTab === "pdf" && (
              <div>
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, "pdf")}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center transition-colors hover:border-slate-400 hover:bg-slate-50"
                >
                  <Upload className="mb-3 h-8 w-8 text-slate-400" aria-hidden="true" />
                  <span className="text-sm font-medium text-slate-800">
                    {pdfFile
                      ? `Selected: ${pdfFile.name} (${(pdfFile.size / 1024).toFixed(0)} KB)`
                      : "Click to choose a PDF or drag and drop it here"}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Text-based PDFs up to 15 MB · Indexed by page &amp; paragraph
                  </span>
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(e) => {
                      setError(null);
                      setPdfFile(e.target.files?.[0] ?? null);
                    }}
                  />
                </label>
              </div>
            )}

            {activeTab === "text" && (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="notes-title"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Material Title (optional)
                  </label>
                  <input
                    id="notes-title"
                    type="text"
                    value={pastedTitle}
                    onChange={(e) => setPastedTitle(e.target.value)}
                    placeholder="e.g., Biology Chapter 4 — Cellular Respiration"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
                <div>
                  <label
                    htmlFor="notes-body"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Paste Study Notes
                  </label>
                  <textarea
                    id="notes-body"
                    rows={8}
                    value={pastedText}
                    onChange={(e) => {
                      setError(null);
                      setPastedText(e.target.value);
                    }}
                    placeholder="Paste lecture notes, textbook excerpts, or revision summaries here..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>
              </div>
            )}

            {activeTab === "url" && (
              <div className="space-y-2">
                <label
                  htmlFor="webpage-url"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Public Article or Documentation URL
                </label>
                <input
                  id="webpage-url"
                  type="url"
                  value={pageUrl}
                  onChange={(e) => {
                    setError(null);
                    setPageUrl(e.target.value);
                  }}
                  placeholder="https://example.com/study-guide"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
                <p className="text-xs text-slate-500">
                  Extracts clean article text using Cheerio and indexes paragraphs by
                  section. Pages behind logins or heavy client-side JS may need
                  Copy &amp; Paste instead.
                </p>
              </div>
            )}

            {activeTab === "image" && (
              <div className="space-y-3">
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, "image")}
                  className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center transition-colors hover:border-slate-400 hover:bg-slate-50"
                >
                  <ImageIcon
                    className="mb-3 h-8 w-8 text-slate-400"
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium text-slate-800">
                    {imageFile
                      ? `Selected: ${imageFile.name}`
                      : "Upload a photo of handwritten notes or a scanned textbook page"}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    Supports .png, .jpg, .jpeg, .webp up to 15 MB · Transcribed via
                    Gemini Vision
                  </span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) =>
                      handleSelectImage(e.target.files?.[0] ?? null)
                    }
                  />
                </label>

                {imagePreviewUrl && (
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imagePreviewUrl}
                      alt="Preview of uploaded study notes"
                      className="h-16 w-16 rounded object-cover border border-slate-200"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-slate-800">
                        {imageFile?.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Ready for Gemini Vision transcription
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          )}

          {isLoading && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
              <span>{loadingStage}</span>
            </div>
          )}

          <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              disabled={isLoading}
              onClick={handleLoadSample}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <BookOpen className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Load Sample Study Material
            </button>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
              {isLoading ? "Processing Material..." : "Build Study Workspace"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
