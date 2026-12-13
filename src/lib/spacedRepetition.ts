import type { Difficulty, Topic } from "@/types/groundtutor";

export const DAY_MS = 86_400_000;

const STAGE_INTERVAL_DAYS = [1, 3, 7] as const;

export function getEffectiveNow(simulatedDayOffset: number): number {
  return Date.now() + simulatedDayOffset * DAY_MS;
}

export function getReviewIntervalDays(stage: number): number {
  if (stage <= 1) return STAGE_INTERVAL_DAYS[0];
  if (stage === 2) return STAGE_INTERVAL_DAYS[1];
  return STAGE_INTERVAL_DAYS[2];
}

export function applyPracticeOutcome(
  topic: Topic,
  score: number,
  effectiveNow: number
): Topic {
  const newAttempts = topic.attempts + 1;
  const newMastery =
    topic.masteryScore === null
      ? score
      : Math.round(topic.masteryScore * 0.4 + score * 0.6);

  let nextDifficulty: Difficulty = topic.difficulty;
  if (score >= 80) {
    nextDifficulty =
      topic.difficulty === "Easy"
        ? "Medium"
        : topic.difficulty === "Medium"
          ? "Hard"
          : "Hard";
  } else if (score < 50) {
    nextDifficulty =
      topic.difficulty === "Hard"
        ? "Medium"
        : topic.difficulty === "Medium"
          ? "Easy"
          : "Easy";
  }

  let nextReviewStage = topic.reviewStage;
  let nextReviewAt: number | null;

  if (score >= 60) {
    nextReviewStage = Math.min(topic.reviewStage + 1, 3);
    const days = getReviewIntervalDays(nextReviewStage);
    nextReviewAt = effectiveNow + days * DAY_MS;
  } else {
    nextReviewStage = 0;
    nextReviewAt = effectiveNow; // Due immediately for weak-topic reinforcement
  }

  return {
    ...topic,
    attempts: newAttempts,
    masteryScore: newMastery,
    difficulty: nextDifficulty,
    reviewStage: nextReviewStage,
    nextReviewAt,
  };
}

export function getSpacedRepetitionStatus(
  topic: Topic,
  effectiveNow: number
): { label: string; isDue: boolean } {
  if (topic.attempts === 0 || topic.nextReviewAt === null) {
    return { label: "Due now", isDue: true };
  }
  const diffMs = topic.nextReviewAt - effectiveNow;
  if (diffMs <= 0) {
    return { label: "Due now", isDue: true };
  }
  const remainingDays = Math.ceil(diffMs / DAY_MS);
  if (remainingDays <= 1) return { label: "In 1d", isDue: false };
  if (remainingDays <= 3) return { label: `In ${remainingDays}d`, isDue: false };
  return { label: `In ${remainingDays}d`, isDue: false };
}

export function getMasteryBand(score: number | null): {
  label: string;
  tier: "unpractised" | "weak" | "developing" | "strong";
} {
  if (score === null) {
    return { label: "New", tier: "unpractised" };
  }
  if (score < 60) {
    return { label: `Weak · ${score}%`, tier: "weak" };
  }
  if (score < 85) {
    return { label: `Developing · ${score}%`, tier: "developing" };
  }
  return { label: `Strong · ${score}%`, tier: "strong" };
}

export function sortTopicsForWeakPractice(
  topics: Topic[],
  effectiveNow: number
): Topic[] {
  return [...topics].sort((a, b) => {
    const aWeak = a.masteryScore !== null && a.masteryScore < 60 ? 0 : 1;
    const bWeak = b.masteryScore !== null && b.masteryScore < 60 ? 0 : 1;
    if (aWeak !== bWeak) return aWeak - bWeak;

    const aDue = getSpacedRepetitionStatus(a, effectiveNow).isDue ? 0 : 1;
    const bDue = getSpacedRepetitionStatus(b, effectiveNow).isDue ? 0 : 1;
    if (aDue !== bDue) return aDue - bDue;

    const aScore = a.masteryScore ?? 50;
    const bScore = b.masteryScore ?? 50;
    return aScore - bScore;
  });
}
