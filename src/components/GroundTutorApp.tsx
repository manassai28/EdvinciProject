"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { GraduationCap, MessageSquareText } from "lucide-react";
import { AskPanel } from "@/components/AskPanel";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { Navbar } from "@/components/Navbar";
import { QuizPanel } from "@/components/QuizPanel";
import { SourceDrawer } from "@/components/SourceDrawer";
import { TopicsSidebar } from "@/components/TopicsSidebar";
import { UploadScreen } from "@/components/UploadScreen";
import {
  applyPracticeOutcome,
  DAY_MS,
  sortTopicsForWeakPractice,
} from "@/lib/spacedRepetition";
import type {
  AskMessage,
  Citation,
  PersistedWorkspace,
  StudyMaterial,
  SupportedLanguage,
} from "@/types/groundtutor";

const STORAGE_KEY = "groundtutor_workspace_v1";

type CenterTab = "quiz" | "ask";

interface WorkspaceState {
  material: StudyMaterial | null;
  language: SupportedLanguage;
  simulatedDayOffset: number;
  qaHistory: AskMessage[];
  baseNow: number;
}

const SERVER_SNAPSHOT: WorkspaceState = {
  material: null,
  language: "English",
  simulatedDayOffset: 0,
  qaHistory: [],
  baseNow: 0,
};

let clientCache: WorkspaceState | null = null;
const listeners = new Set<() => void>();

function readClientStorage(): WorkspaceState {
  if (clientCache) return clientCache;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      const validMaterial =
        parsed.material &&
        Array.isArray(parsed.material.topics) &&
        parsed.material.topics.length > 0
          ? parsed.material
          : null;
      clientCache = {
        material: validMaterial,
        language: parsed.language ?? "English",
        simulatedDayOffset:
          typeof parsed.simulatedDayOffset === "number"
            ? parsed.simulatedDayOffset
            : 0,
        qaHistory: Array.isArray(parsed.qaHistory) ? parsed.qaHistory : [],
        baseNow: Date.now(),
      };
      return clientCache;
    }
  } catch {
    // Ignore malformed localStorage
  }
  clientCache = { ...SERVER_SNAPSHOT, baseNow: Date.now() };
  return clientCache;
}

function updateWorkspace(
  updater: (prev: WorkspaceState) => WorkspaceState
): void {
  const prev = readClientStorage();
  const next = { ...updater(prev), baseNow: Date.now() };
  clientCache = next;
  try {
    if (!next.material) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      const persisted: PersistedWorkspace = {
        material: next.material,
        language: next.language,
        simulatedDayOffset: next.simulatedDayOffset,
        qaHistory: next.qaHistory,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    }
  } catch {
    // Ignore quota errors
  }
  listeners.forEach((listener) => listener());
}

function subscribeWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const emptySubscribe = () => () => {};

export function GroundTutorApp() {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const workspace = useSyncExternalStore(
    subscribeWorkspace,
    readClientStorage,
    () => SERVER_SNAPSHOT
  );

  const { material, language, simulatedDayOffset, qaHistory, baseNow } =
    workspace;

  const [selectedTopicId, setSelectedTopicId] = useState<string>("");
  const [centerTab, setCenterTab] = useState<CenterTab>("quiz");
  const [weakModeActive, setWeakModeActive] = useState(false);
  const [isSourceOpen, setIsSourceOpen] = useState(true);
  const [activeCitation, setActiveCitation] = useState<Citation | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const effectiveNow = baseNow + simulatedDayOffset * DAY_MS;

  const activeTopic = useMemo(() => {
    if (!material || material.topics.length === 0) return null;
    return (
      material.topics.find((t) => t.id === selectedTopicId) ??
      material.topics[0]
    );
  }, [material, selectedTopicId]);

  const activeTopicChunks = useMemo(() => {
    if (!material || !activeTopic) return [];
    const idSet = new Set(activeTopic.chunkIds);
    const matched = material.chunks.filter((c) => idSet.has(c.id));
    return matched.length > 0 ? matched : material.chunks;
  }, [material, activeTopic]);

  const handleIngested = (newMaterial: StudyMaterial) => {
    updateWorkspace((prev) => ({
      ...prev,
      material: newMaterial,
      simulatedDayOffset: 0,
      qaHistory: [],
    }));
    setSelectedTopicId(newMaterial.topics[0]?.id ?? "");
    setWeakModeActive(false);
    setActiveCitation(null);
    setCenterTab("quiz");
    setIsSourceOpen(true);
  };

  const handleConfirmDelete = () => {
    setDeleteModalOpen(false);
    updateWorkspace((prev) => ({
      ...prev,
      material: null,
      simulatedDayOffset: 0,
      qaHistory: [],
    }));
    setSelectedTopicId("");
    setWeakModeActive(false);
    setActiveCitation(null);
  };

  const handleOutcomeRecorded = (topicId: string, score: number) => {
    updateWorkspace((prev) => {
      if (!prev.material) return prev;
      return {
        ...prev,
        material: {
          ...prev.material,
          topics: prev.material.topics.map((t) =>
            t.id === topicId ? applyPracticeOutcome(t, score, effectiveNow) : t
          ),
        },
      };
    });
  };

  const handleToggleWeakMode = () => {
    if (!material) return;
    const nextState = !weakModeActive;
    setWeakModeActive(nextState);
    if (nextState) {
      const prioritized = sortTopicsForWeakPractice(
        material.topics,
        effectiveNow
      );
      if (prioritized[0]) {
        setSelectedTopicId(prioritized[0].id);
        setCenterTab("quiz");
      }
    }
  };

  const handleAdvanceWeakTopic = () => {
    if (!material) return;
    const prioritized = sortTopicsForWeakPractice(
      material.topics,
      effectiveNow
    );
    if (prioritized.length === 0) return;

    const nextCandidate =
      prioritized.find((t) => t.id !== activeTopic?.id) ?? prioritized[0];
    setSelectedTopicId(nextCandidate.id);
    setCenterTab("quiz");
  };

  const handleCitationClick = (citation: Citation) => {
    setActiveCitation({ ...citation });
    setIsSourceOpen(true);
  };

  const handleAppendAskMessages = (
    userMsg: AskMessage,
    tutorMsg: AskMessage
  ) => {
    updateWorkspace((prev) => ({
      ...prev,
      qaHistory: [...prev.qaHistory, userMsg, tutorMsg],
    }));
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Navbar
        hasMaterial={isClient && Boolean(material)}
        materialTitle={material?.title}
        chunkCount={material?.chunks.length ?? 0}
        language={language}
        onLanguageChange={(lang) =>
          updateWorkspace((prev) => ({ ...prev, language: lang }))
        }
        isSourceOpen={isSourceOpen}
        onToggleSource={() => setIsSourceOpen((v) => !v)}
        onRequestDelete={() => setDeleteModalOpen(true)}
      />

      {!isClient ? (
        <div className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center p-8">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-slate-900" />
        </div>
      ) : !material ? (
        <UploadScreen onIngested={handleIngested} />
      ) : (
        <main
          className={`mx-auto grid w-full max-w-[1600px] flex-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[290px_minmax(0,1fr)] ${
            isSourceOpen ? "xl:grid-cols-[290px_minmax(0,1fr)_380px]" : ""
          }`}
        >
          {/* Left Sidebar: Topics & Weak-Topics Priority */}
          <TopicsSidebar
            topics={material.topics}
            selectedTopicId={activeTopic?.id ?? ""}
            onSelectTopic={(id) => {
              setSelectedTopicId(id);
              setCenterTab("quiz");
            }}
            weakModeActive={weakModeActive}
            onToggleWeakMode={handleToggleWeakMode}
            effectiveNow={effectiveNow}
            simulatedDayOffset={simulatedDayOffset}
            onAdvanceDay={() =>
              updateWorkspace((prev) => ({
                ...prev,
                simulatedDayOffset: prev.simulatedDayOffset + 1,
              }))
            }
            onResetDay={() =>
              updateWorkspace((prev) => ({
                ...prev,
                simulatedDayOffset: 0,
              }))
            }
          />

          {/* Center Panel: Quiz & Practice / Ask Your Material */}
          <section className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div
              role="tablist"
              aria-label="Tutor workspace mode"
              className="flex border-b border-slate-200 bg-slate-50/70 rounded-t-2xl overflow-hidden"
            >
              <button
                type="button"
                role="tab"
                id="workspace-tab-quiz"
                aria-selected={centerTab === "quiz"}
                onClick={() => setCenterTab("quiz")}
                className={`relative flex flex-1 items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium transition-colors cursor-pointer ${
                  centerTab === "quiz"
                    ? "bg-white text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-slate-900"
                    : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900"
                }`}
              >
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
                <span>Quiz &amp; Practice</span>
              </button>

              <button
                type="button"
                role="tab"
                id="workspace-tab-ask"
                aria-selected={centerTab === "ask"}
                onClick={() => setCenterTab("ask")}
                className={`relative flex flex-1 items-center justify-center gap-2 px-4 py-3.5 text-sm font-medium transition-colors cursor-pointer ${
                  centerTab === "ask"
                    ? "bg-white text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-slate-900"
                    : "text-slate-600 hover:bg-slate-100/70 hover:text-slate-900"
                }`}
              >
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                <span>Ask Your Material</span>
              </button>
            </div>

            <div className="flex-1 p-5">
              {centerTab === "quiz" ? (
                <div role="tabpanel" aria-labelledby="workspace-tab-quiz">
                  {activeTopic && (
                    <QuizPanel
                      key={`${activeTopic.id}-${language}`}
                      topic={activeTopic}
                      topicChunks={activeTopicChunks}
                      language={language}
                      weakModeActive={weakModeActive}
                      onOutcomeRecorded={handleOutcomeRecorded}
                      onAdvanceWeakTopic={handleAdvanceWeakTopic}
                      onCitationClick={handleCitationClick}
                    />
                  )}
                </div>
              ) : (
                <div role="tabpanel" aria-labelledby="workspace-tab-ask">
                  <AskPanel
                    chunks={material.chunks}
                    language={language}
                    history={qaHistory}
                    onAppendMessages={handleAppendAskMessages}
                    onCitationClick={handleCitationClick}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Right Drawer: Collapsible Source Material Viewer */}
          <SourceDrawer
            open={isSourceOpen}
            chunks={material.chunks}
            activeCitation={activeCitation}
            onClose={() => setIsSourceOpen(false)}
          />
        </main>
      )}

      <ConfirmDeleteModal
        open={deleteModalOpen}
        materialTitle={material?.title ?? "your study material"}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
