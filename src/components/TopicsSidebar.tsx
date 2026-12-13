"use client";

import {
  CalendarClock,
  FastForward,
  Flame,
  Layers,
  RotateCcw,
} from "lucide-react";
import {
  getMasteryBand,
  getSpacedRepetitionStatus,
} from "@/lib/spacedRepetition";
import type { Topic } from "@/types/groundtutor";

interface TopicsSidebarProps {
  topics: Topic[];
  selectedTopicId: string;
  onSelectTopic: (topicId: string) => void;
  weakModeActive: boolean;
  onToggleWeakMode: () => void;
  effectiveNow: number;
  simulatedDayOffset: number;
  onAdvanceDay: () => void;
  onResetDay: () => void;
}

const MASTERY_STYLES = {
  unpractised: "bg-slate-100 text-slate-700 border-slate-200",
  weak: "bg-rose-50 text-rose-700 border-rose-200",
  developing: "bg-amber-50 text-amber-800 border-amber-200",
  strong: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

const DIFFICULTY_STYLES = {
  Easy: "bg-sky-50 text-sky-700",
  Medium: "bg-indigo-50 text-indigo-700",
  Hard: "bg-purple-50 text-purple-700",
};

export function TopicsSidebar({
  topics,
  selectedTopicId,
  onSelectTopic,
  weakModeActive,
  onToggleWeakMode,
  effectiveNow,
  simulatedDayOffset,
  onAdvanceDay,
  onResetDay,
}: TopicsSidebarProps) {
  const weakOrDueCount = topics.filter((t) => {
    const isWeak = t.masteryScore !== null && t.masteryScore < 60;
    const isDue = getSpacedRepetitionStatus(t, effectiveNow).isDue;
    return isWeak || isDue;
  }).length;

  return (
    <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm lg:h-[calc(100vh-6.25rem)] lg:sticky lg:top-[4.75rem]">
      <div className="border-b border-slate-200 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-slate-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Study Topics
            </h2>
          </div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
            {topics.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleWeakMode}
          aria-pressed={weakModeActive}
          className={`mt-3 flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
            weakModeActive
              ? "bg-rose-600 text-white shadow-sm hover:bg-rose-700"
              : "bg-slate-900 text-white shadow-sm hover:bg-slate-800"
          }`}
        >
          <span className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />
            {weakModeActive
              ? "Weak-Topics Mode: ON"
              : "Practise My Weak Topics"}
          </span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] tabular-nums">
            {weakOrDueCount} due
          </span>
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {topics.map((topic) => {
          const isSelected = topic.id === selectedTopicId;
          const mastery = getMasteryBand(topic.masteryScore);
          const sr = getSpacedRepetitionStatus(topic, effectiveNow);

          return (
            <button
              key={topic.id}
              type="button"
              onClick={() => onSelectTopic(topic.id)}
              className={`w-full rounded-xl border p-3 text-left transition-all cursor-pointer ${
                isSelected
                  ? "border-slate-900 bg-slate-50 ring-1 ring-slate-900"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-semibold leading-snug text-slate-900">
                  {topic.title}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${MASTERY_STYLES[mastery.tier]}`}
                >
                  {mastery.label}
                </span>

                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${DIFFICULTY_STYLES[topic.difficulty]}`}
                >
                  {topic.difficulty}
                </span>

                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    sr.isDue
                      ? "bg-amber-50 text-amber-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <CalendarClock className="h-3 w-3" aria-hidden="true" />
                  {sr.label}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="border-t border-slate-200 bg-slate-50/80 px-3.5 py-2.5 rounded-b-2xl">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500">
            Spaced Rep:{" "}
            <span className="font-semibold text-slate-700">
              {simulatedDayOffset === 0
                ? "Today (Day 0)"
                : `Day +${simulatedDayOffset}`}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {simulatedDayOffset > 0 && (
              <button
                type="button"
                onClick={onResetDay}
                title="Reset simulated day offset to Day 0"
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={onAdvanceDay}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-2xs hover:bg-slate-100 cursor-pointer"
            >
              <FastForward className="h-3 w-3 text-sky-600" aria-hidden="true" />
              Demo: +1 Day
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
