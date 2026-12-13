"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  CheckCircle2,
  Flame,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import {
  SPEECH_LANG_CODES,
  type Chunk,
  type Citation,
  type GeneratedQuestion,
  type GradeResult,
  type SupportedLanguage,
  type Topic,
} from "@/types/groundtutor";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface QuizPanelProps {
  topic: Topic;
  topicChunks: Chunk[];
  language: SupportedLanguage;
  weakModeActive: boolean;
  onOutcomeRecorded: (topicId: string, score: number) => void;
  onAdvanceWeakTopic: () => void;
  onCitationClick: (citation: Citation) => void;
}

const VERDICT_STYLES: Record<GradeResult["verdict"], string> = {
  Strong: "bg-emerald-100 text-emerald-800 border-emerald-200",
  Partial: "bg-amber-100 text-amber-800 border-amber-200",
  "Needs Work": "bg-rose-100 text-rose-800 border-rose-200",
};

const DIFFICULTY_BADGE: Record<string, string> = {
  Easy: "bg-sky-50 text-sky-700 border-sky-200",
  Medium: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Hard: "bg-purple-50 text-purple-700 border-purple-200",
};

export function QuizPanel({
  topic,
  topicChunks,
  language,
  weakModeActive,
  onOutcomeRecorded,
  onAdvanceWeakTopic,
  onCitationClick,
}: QuizPanelProps) {
  const [question, setQuestion] = useState<GeneratedQuestion | null>(null);
  const [previousQuestions, setPreviousQuestions] = useState<string[]>([]);
  const [userAnswer, setUserAnswer] = useState("");
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(true);
  const [isGrading, setIsGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const previousQuestionsRef = useRef<string[]>([]);
  const activeKeyRef = useRef<string>("");

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors if already ended
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  const fetchQuestion = useCallback(
    async (prevQs: string[], targetTopic: Topic, targetLang: SupportedLanguage) => {
      const requestKey = `${targetTopic.id}:${targetLang}:${prevQs.length}`;
      activeKeyRef.current = requestKey;
      stopListening();
      setIsGenerating(true);
      setError(null);
      setGrade(null);
      setUserAnswer("");

      try {
        const res = await fetch("/api/generate-question", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic: targetTopic,
            chunks: topicChunks,
            previousQuestions: prevQs,
            difficulty: targetTopic.difficulty,
            language: targetLang,
          }),
        });

        const data = await res.json();
        if (activeKeyRef.current !== requestKey) return;

        if (!res.ok) {
          setError(
            data?.error || "Could not generate a question. Please try again."
          );
          return;
        }

        setQuestion(data as GeneratedQuestion);
      } catch {
        if (activeKeyRef.current !== requestKey) return;
        setError(
          "Network error while generating your question. Please try again."
        );
      } finally {
        if (activeKeyRef.current === requestKey) {
          setIsGenerating(false);
        }
      }
    },
    [stopListening, topicChunks]
  );

  // Fetch initial question on mount (component remounts via key when topic or language changes)
  useEffect(() => {
    let cancelled = false;
    const requestKey = `${topic.id}:${language}:0`;
    activeKeyRef.current = requestKey;

    fetch("/api/generate-question", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        topic,
        chunks: topicChunks,
        previousQuestions: [],
        difficulty: topic.difficulty,
        language,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled || activeKeyRef.current !== requestKey) return;
        if (!res.ok) {
          setError(
            data?.error || "Could not generate a question. Please try again."
          );
          return;
        }
        setQuestion(data as GeneratedQuestion);
      })
      .catch(() => {
        if (cancelled || activeKeyRef.current !== requestKey) return;
        setError(
          "Network error while generating your question. Please try again."
        );
      })
      .finally(() => {
        if (!cancelled && activeKeyRef.current === requestKey) {
          setIsGenerating(false);
        }
      });

    return () => {
      cancelled = true;
      stopListening();
    };
    // Run once on mount for the keyed topic + language instance
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleMic = () => {
    setSpeechNotice(null);

    if (isListening) {
      stopListening();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setSpeechNotice(
        "Voice dictation is not supported in this browser. Try Chrome or Edge, or type your answer below."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = SPEECH_LANG_CODES[language];
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal && result[0]?.transcript) {
            transcript += `${result[0].transcript} `;
          }
        }
        const cleaned = transcript.trim();
        if (cleaned) {
          setUserAnswer((prev) =>
            prev.trim() ? `${prev.trim()} ${cleaned}` : cleaned
          );
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setSpeechNotice(
            "Microphone access was blocked. Allow microphone permission in your browser to dictate answers."
          );
        } else if (event.error !== "aborted") {
          setSpeechNotice(
            "Could not capture voice input clearly. Please check your mic or type your answer."
          );
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setSpeechNotice("Unable to start voice dictation in this browser.");
      setIsListening(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!question) return;
    if (!userAnswer.trim()) {
      setError("Please write or dictate your answer before submitting.");
      return;
    }

    stopListening();
    setError(null);
    setIsGrading(true);

    try {
      const res = await fetch("/api/grade-answer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: question.question,
          userAnswer: userAnswer.trim(),
          expectedKeyPoints: question.expectedKeyPoints,
          chunks: topicChunks,
          language,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Unable to grade your answer right now.");
        return;
      }

      const result = data as GradeResult;
      setGrade(result);
      onOutcomeRecorded(topic.id, result.score);
    } catch {
      setError("Network error while grading your answer. Please try again.");
    } finally {
      setIsGrading(false);
    }
  };

  const handleNextQuestion = () => {
    const updatedPrev = question
      ? [...previousQuestionsRef.current, question.question]
      : previousQuestionsRef.current;
    previousQuestionsRef.current = updatedPrev;
    setPreviousQuestions(updatedPrev);
    fetchQuestion(updatedPrev, topic, language);
  };

  return (
    <div className="space-y-5">
      {/* Topic context bar */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {weakModeActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  Weak-Topics Priority
                </span>
              )}
              <h3 className="text-base font-semibold text-slate-900">
                {topic.title}
              </h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {topic.summary}
            </p>
          </div>

          <button
            type="button"
            disabled={isGenerating || isGrading}
            onClick={handleNextQuestion}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isGenerating ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            New Question
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      {/* Question Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        {isGenerating ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Loader2
              className="mb-3 h-6 w-6 animate-spin text-sky-600"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-slate-700">
              Crafting a grounded conceptual question in {language}...
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Checking only the chunks linked to &ldquo;{topic.title}&rdquo;
            </p>
          </div>
        ) : question ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white">
                  <Sparkles className="h-3 w-3 text-sky-300" aria-hidden="true" />
                  {question.questionType}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    DIFFICULTY_BADGE[question.difficulty] ||
                    DIFFICULTY_BADGE.Medium
                  }`}
                >
                  {question.difficulty}
                </span>
              </div>
              <span className="text-xs text-slate-400">
                Q#{previousQuestions.length + 1} · {language}
              </span>
            </div>

            <p className="text-base font-medium leading-relaxed text-slate-900">
              {question.question}
            </p>

            {/* Answer Box + Speech-to-Text */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="learner-answer"
                  className="text-xs font-medium text-slate-700"
                >
                  Your Conceptual Answer
                </label>
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={isGrading}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    isListening
                      ? "border-rose-300 bg-rose-50 text-rose-700 animate-pulse"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Stop Dictation ({SPEECH_LANG_CODES[language]})
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                      Dictate ({SPEECH_LANG_CODES[language]})
                    </>
                  )}
                </button>
              </div>

              {speechNotice && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  {speechNotice}
                </p>
              )}

              <textarea
                id="learner-answer"
                rows={4}
                value={userAnswer}
                onChange={(e) => {
                  setUserAnswer(e.target.value);
                  if (error) setError(null);
                }}
                disabled={isGrading}
                placeholder={`Explain your reasoning in ${language} (or use the microphone button)...`}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900 disabled:bg-slate-50"
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleSubmitAnswer}
                  disabled={isGrading || !userAnswer.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {isGrading ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Grading Strictly From Material...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Submit Answer
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="py-6 text-center text-sm text-slate-500">
            Click &ldquo;New Question&rdquo; above to generate a practice question.
          </div>
        )}
      </div>

      {/* Feedback Card */}
      {grade && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-900 text-base font-bold text-white tabular-nums">
                {grade.score}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${VERDICT_STYLES[grade.verdict]}`}
                  >
                    {grade.verdict}
                  </span>
                  <span className="text-xs text-slate-500">
                    Score out of 100
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  Mastery, adaptive difficulty &amp; spaced repetition updated
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleNextQuestion}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                Next Question
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {weakModeActive && (
                <button
                  type="button"
                  onClick={onAdvanceWeakTopic}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Next Weak/Due Topic
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                What you got right
              </div>
              <p className="text-sm leading-relaxed text-emerald-950">
                {grade.whatWasRight}
              </p>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                <AlertCircle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                What was missing
              </div>
              <p className="text-sm leading-relaxed text-amber-950">
                {grade.whatWasMissing}
              </p>
            </div>
          </div>

          {grade.followUpHint && (
            <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-sky-950">
              <Lightbulb
                className="mt-0.5 h-4 w-4 shrink-0 text-sky-600"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold">Study tip: </span>
                {grade.followUpHint}
              </div>
            </div>
          )}

          {grade.citations.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <BookmarkCheck className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
                Source Citations (click to verify in source material)
              </div>
              <div className="flex flex-wrap gap-2">
                {grade.citations.map((cit, idx) => (
                  <button
                    key={`${cit.chunkId}-${idx}`}
                    type="button"
                    onClick={() => onCitationClick(cit)}
                    title={cit.quote}
                    className="group inline-flex max-w-full items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-left text-xs transition-colors hover:border-sky-400 hover:bg-sky-100 cursor-pointer"
                  >
                    <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                      [{cit.location}]
                    </span>
                    <span className="truncate max-w-[260px] text-slate-700 italic">
                      &ldquo;{cit.quote}&rdquo;
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
