export type SupportedLanguage = "English" | "Hindi" | "Spanish" | "French";

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  "English",
  "Hindi",
  "Spanish",
  "French",
];

export const SPEECH_LANG_CODES: Record<SupportedLanguage, string> = {
  English: "en-US",
  Hindi: "hi-IN",
  Spanish: "es-ES",
  French: "fr-FR",
};

export type SourceType = "pdf" | "text" | "url" | "image";

export type Difficulty = "Easy" | "Medium" | "Hard";

export type QuestionType =
  | "Why..."
  | "What would happen if..."
  | "Explain in your own words..."
  | "Spot the mistake";

export const QUESTION_TYPES: QuestionType[] = [
  "Why...",
  "What would happen if...",
  "Explain in your own words...",
  "Spot the mistake",
];

export interface Chunk {
  id: string;
  location: string;
  text: string;
}

export interface Topic {
  id: string;
  title: string;
  summary: string;
  chunkIds: string[];
  masteryScore: number | null;
  attempts: number;
  difficulty: Difficulty;
  reviewStage: number;
  nextReviewAt: number | null;
}

export interface StudyMaterial {
  title: string;
  sourceType: SourceType;
  chunks: Chunk[];
  topics: Topic[];
}

export interface GeneratedQuestion {
  question: string;
  questionType: QuestionType;
  difficulty: Difficulty;
  expectedKeyPoints: string[];
  sourceChunkIds: string[];
}

export interface Citation {
  chunkId: string;
  location: string;
  quote: string;
  relevance?: string;
}

export interface GradeResult {
  score: number;
  verdict: "Strong" | "Partial" | "Needs Work";
  whatWasRight: string;
  whatWasMissing: string;
  citations: Citation[];
  followUpHint: string;
}

export interface AskResponse {
  covered: boolean;
  answer: string;
  citations: Citation[];
}

export interface AskMessage {
  id: string;
  role: "user" | "tutor";
  text: string;
  covered?: boolean;
  citations?: Citation[];
  timestamp: number;
}

export interface PersistedWorkspace {
  material: StudyMaterial;
  language: SupportedLanguage;
  simulatedDayOffset: number;
  qaHistory: AskMessage[];
}
