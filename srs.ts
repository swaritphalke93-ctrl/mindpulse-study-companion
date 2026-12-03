/**
 * SM-2 spaced repetition.
 *
 * Each card carries an ease factor (default 2.5), a repetition count and an
 * interval in days. Ratings are 1 = difficult, 2 = medium, 3 = easy.
 *
 * - quality < 3 resets repetitions to 0 and schedules the card for today
 *   plus ten minutes (in minutes rather than days, so the next session
 *   still sees it).
 * - quality >= 3 advances the repetition count and grows the interval:
 *   1 day, then 6 days, then `interval * ease`.
 * - the ease factor is adjusted by 0.1 per failed review and by 0.05 minus
 *   0.15 for easy reviews, then clamped to a floor of 1.3.
 *
 * Reference: Wozniak, "SuperMemo 2" (1987).
 */

export type ReviewRating = 1 | 2 | 3;

export type SrsState = {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
};

export type SrsResult = SrsState & {
  dueAt: Date;
};

const MIN_EASE = 1.3;
const MAX_INTERVAL_DAYS = 365;

export function scheduleReview(
  state: SrsState,
  rating: ReviewRating,
  from: Date = new Date(),
): SrsResult {
  const { repetitions, intervalDays, easeFactor } = state;

  if (rating < 3) {
    const nextEase = Math.max(MIN_EASE, easeFactor - 0.2);
    return {
      repetitions: 0,
      intervalDays: 0,
      easeFactor: nextEase,
      dueAt: new Date(from.getTime() + 10 * 60 * 1000),
    };
  }

  const nextRepetitions = repetitions + 1;
  const nextInterval =
    nextRepetitions === 1
      ? 1
      : nextRepetitions === 2
        ? 6
        : Math.min(
            Math.round(Math.max(intervalDays, 1) * easeFactor),
            MAX_INTERVAL_DAYS,
          );

  const easeDelta = rating === 3 ? 0.05 : 0;
  const nextEase = Math.max(MIN_EASE, easeFactor + easeDelta);

  return {
    repetitions: nextRepetitions,
    intervalDays: nextInterval,
    easeFactor: Number(nextEase.toFixed(2)),
    dueAt: new Date(from.getTime() + nextInterval * 86_400_000),
  };
}

export function describeSchedule(state: SrsState): string {
  if (state.repetitions === 0) return "Learning";
  if (state.repetitions === 1) return "Familiar";
  if (state.repetitions === 2) return "Recalling";
  return "Mastered";
}
