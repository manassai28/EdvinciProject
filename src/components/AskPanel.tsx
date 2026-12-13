"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  BookmarkCheck,
  Loader2,
  MessageSquareText,
  Send,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type {
  AskMessage,
  AskResponse,
  Chunk,
  Citation,
  SupportedLanguage,
} from "@/types/groundtutor";

interface AskPanelProps {
  chunks: Chunk[];
  language: SupportedLanguage;
  history: AskMessage[];
  onAppendMessages: (userMsg: AskMessage, tutorMsg: AskMessage) => void;
  onCitationClick: (citation: Citation) => void;
}

export function AskPanel({
  chunks,
  language,
  history,
  onAppendMessages,
  onCitationClick,
}: AskPanelProps) {
  const [question, setQuestion] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) {
      setError("Please enter a question about your uploaded material.");
      return;
    }

    setError(null);
    setIsAsking(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userQuestion: trimmed,
          chunks,
          language,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Unable to answer your question right now.");
        return;
      }

      const answerData = data as AskResponse;
      const now = Date.now();
      const userMsg: AskMessage = {
        id: `u-${now}`,
        role: "user",
        text: trimmed,
        timestamp: now,
      };
      const tutorMsg: AskMessage = {
        id: `t-${now + 1}`,
        role: "tutor",
        text: answerData.answer,
        covered: answerData.covered,
        citations: answerData.citations,
        timestamp: now + 1,
      };

      onAppendMessages(userMsg, tutorMsg);
      setQuestion("");
    } catch {
      setError("Network error while asking your material. Please try again.");
    } finally {
      setIsAsking(false);
    }
  };

  return (
    <div className="flex flex-col space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
        <ShieldCheck
          className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
          aria-hidden="true"
        />
        <div>
          <span className="font-semibold text-slate-900">
            Strict Grounding Active:
          </span>{" "}
          GroundTutor answers exclusively from your indexed chunks in{" "}
          <span className="font-medium">{language}</span>. Questions outside your
          material will be refused rather than answered from general knowledge.
        </div>
      </div>

      {/* Chat History */}
      <div className="min-h-[280px] max-h-[460px] space-y-3 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/50 p-4">
        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <MessageSquareText
              className="mb-2.5 h-8 w-8 text-slate-300"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-700">
              Ask anything about your study material
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Try asking a specific question about a mechanism in your notes—or
              test the guardrail by asking something completely unrelated.
            </p>
          </div>
        ) : (
          history.map((msg) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-slate-900 px-4 py-2.5 text-sm text-white shadow-2xs">
                  {msg.text}
                </div>
              </div>
            ) : (
              <div key={msg.id} className="flex justify-start">
                <div
                  className={`max-w-[92%] space-y-2.5 rounded-2xl rounded-bl-sm border p-4 shadow-2xs ${
                    msg.covered === false
                      ? "border-amber-200 bg-amber-50/80"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  {msg.covered === false ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Not Covered in Your Material
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
                      Grounded Answer
                    </div>
                  )}

                  <p className="text-sm leading-relaxed text-slate-900">
                    {msg.text}
                  </p>

                  {msg.citations && msg.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {msg.citations.map((cit, idx) => (
                        <button
                          key={`${cit.chunkId}-${idx}`}
                          type="button"
                          onClick={() => onCitationClick(cit)}
                          title={cit.quote}
                          className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-left text-xs transition-colors hover:border-sky-400 hover:bg-sky-100 cursor-pointer"
                        >
                          <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                            [{cit.location}]
                          </span>
                          <span className="truncate max-w-[220px] text-slate-700 italic">
                            &ldquo;{cit.quote}&rdquo;
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            if (error) setError(null);
          }}
          disabled={isAsking}
          placeholder={`Ask your notes a question in ${language}...`}
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={isAsking || !question.trim()}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {isAsking ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
