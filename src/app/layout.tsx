import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GroundTutor — Strictly Source-Grounded AI Study Tutor",
  description:
    "Upload PDFs, notes, web articles, or handwritten images and master them with conceptual questions, strict source-grounded grading, verbatim citations, and spaced repetition.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
