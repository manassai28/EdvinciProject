# GroundTutor

**GroundTutor** is a strictly source-grounded personal AI study tutor built with Next.js (App Router), TypeScript, Tailwind CSS, and the Google Gemini API (`gemini-2.5-flash`). Every extracted topic, conceptual question, grading rubric, feedback explanation, and Q&A response comes **exclusively** from the learner's uploaded study material—with clickable verbatim citation pills so every claim can be verified directly against the source text.

---

## Key Features & Guardrails

- **100% Source-Grounded Tutoring:**
  - Questions, grading, and Q&A strictly reference the indexed chunks extracted from the user's material.
  - **Strict Refusal Rule:** In *Ask Your Material*, questions not directly answered by the uploaded chunks return *"This isn't covered in your material."* (localized to the selected language) instead of answering from general knowledge.
- **Multi-Source Ingestion (`POST /api/ingest`):**
  - **PDF Upload:** Sends the PDF directly to Gemini (`gemini-3.5-flash-lite`) via `inlineData` to extract page-indexed chunks (`Page X, ¶Y`) and topics without native canvas/DOM dependencies.
  - **Paste Notes:** Parses headings and paragraphs (`Section X, ¶Y`).
  - **Web Page URL:** Fetches public pages safely and extracts clean content with `cheerio` (`Section X, ¶Y`).
  - **Handwritten / Scanned Image:** Uses Gemini Vision (`gemini-2.5-flash`) to transcribe visible notes verbatim (`Image 1, ¶Y`).
- **4-Type Conceptual Question Rotation (`POST /api/generate-question`):**
  - Rotates through `"Why..."`, `"What would happen if..."`, `"Explain in your own words..."`, and `"Spot the mistake"` prompts adapted to topic difficulty (`Easy`, `Medium`, `Hard`).
- **Strict Grounded Grading & Verbatim Citations (`POST /api/grade-answer`):**
  - Returns a `0–100` score, verdict (`Strong`, `Partial`, `Needs Work`), *"What you got right"*, *"What was missing"*, a follow-up hint, and clickable citation pills (`[Section 2, ¶1]`) that open the **Source Material** drawer, scroll to the exact chunk, and highlight the verbatim quote in yellow.
- **Adaptive Difficulty, Weak-Topics Mode & Spaced Repetition:**
  - Automatically adjusts topic difficulty (`>= 80%` levels up, `< 50%` levels down) and spaced repetition intervals (`1d → 3d → 7d`).
  - Includes a **"Practise My Weak Topics"** mode and a **"Demo: +1 Day"** button in the sidebar footer to simulate spaced repetition live.
- **Multilingual & Voice Dictation:**
  - Supports **English**, **Hindi**, **Spanish**, and **French** across questions, grading feedback, and Q&A, plus browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) dictation synced to the selected language.
- **Server-Only Secrets & Explicit Deletion:**
  - `GEMINI_API_KEY` stays strictly on the server in `.env.local` and Next.js Route Handlers.
  - Material and progress persist in browser `localStorage` (no login wall) and can only be deleted after explicit confirmation in a modal dialog.

---

## Setup Instructions

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure your Gemini API key:**

   Create `.env.local` in the project root (never prefix the key with `NEXT_PUBLIC_`):

   ```env
   GEMINI_API_KEY=your_google_gemini_api_key
   ```

3. **Run the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Testing Quickly with the Sample Document

1. On the upload screen, click **"Load Sample Study Material"**. This loads `public/sample-notes.txt` (*How TCP Congestion Control Works*) and organizes it into 4–8 study topics.
2. In **Quiz & Practice**, answer a conceptual question (or use the **Dictate** microphone button) and click **Submit Answer**.
3. Click any **citation pill** (e.g., `[Section 2, ¶1]`) in the feedback card to jump directly to the highlighted verbatim quote in the **Source Material** drawer.
4. Click **"Demo: +1 Day"** in the sidebar footer to simulate spaced repetition (`In 1d` → `Due now` → `In 3d` → `In 7d`) and test **"Practise My Weak Topics"**.
5. Switch to **Ask Your Material** and ask a question from the notes (e.g., *"What happens during an RTO timeout?"*), then ask an out-of-scope question (e.g., *"How does QUIC handle 0-RTT?"*) to verify the strict refusal guardrail.
6. Use the **Language Selector** in the top navbar (`English`, `Hindi`, `Spanish`, `French`) to switch tutor language immediately.

---

## Architecture Overview

```text
src/
├── app/
│   ├── api/
│   │   ├── ingest/route.ts             # PDF, text, URL, and image ingestion -> chunks + 4-8 topics
│   │   ├── generate-question/route.ts  # 4-type conceptual question generator (temp 0.2)
│   │   ├── grade-answer/route.ts       # Source-grounded grading + verified verbatim citations (temp 0.1)
│   │   └── ask/route.ts                # Grounded Q&A with strict refusal rule (temp 0.1)
│   ├── globals.css                     # Tailwind v4 + native <dialog> scroll-lock styles
│   ├── layout.tsx                      # Root metadata & slate/navy academic canvas
│   └── page.tsx                        # Entry point rendering GroundTutorApp
├── components/
│   ├── AskPanel.tsx                    # Chat-like grounded Q&A panel
│   ├── ConfirmDeleteModal.tsx          # Native <dialog> confirmation before wiping localStorage
│   ├── GroundTutorApp.tsx              # Workspace state, localStorage persistence & 3-column layout
│   ├── Navbar.tsx                      # App bar, language selector, Source toggle & Delete button
│   ├── QuizPanel.tsx                   # Conceptual quiz, Web Speech API mic & feedback card
│   ├── SourceDrawer.tsx                # Collapsible chunk viewer with smooth scroll & yellow highlights
│   ├── TopicsSidebar.tsx               # Mastery badges, weak-topic prioritization & Demo: +1 Day
│   └── UploadScreen.tsx                # 4-tab ingestion UI + Load Sample Study Material button
├── lib/
│   ├── chunker.ts                      # Plain text, URL (cheerio), and Vision OCR chunkers
│   ├── gemini.ts                       # Server-only @google/genai client & friendly error handling
│   ├── grounding.ts                    # Citation verification & verbatim quote matching
│   └── spacedRepetition.ts             # Mastery tiers, adaptive difficulty & 1d -> 3d -> 7d scheduler
└── types/
    └── groundtutor.ts                  # Shared TypeScript interfaces
```
