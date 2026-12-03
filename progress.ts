import { and, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  achievements,
  dailyActivity,
  focusSessions,
  profiles,
  quizAttempts,
  xpTransactions,
} from "@/lib/db/schema";

export const LEVEL_THRESHOLDS = [
  0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 5000, 6200,
  7600, 9200, 11000,
];

export function levelForXp(xp: number) {
  let level = 1;
  for (let index = 0; index < LEVEL_THRESHOLDS.length; index += 1) {
    if (xp >= LEVEL_THRESHOLDS[index]) level = index + 1;
  }
  return level;
}

export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const floor = LEVEL_THRESHOLDS[level - 1] ?? 0;
  const ceiling = LEVEL_THRESHOLDS[level] ?? floor + 1500;
  const span = Math.max(ceiling - floor, 1);
  return {
    level,
    floor,
    ceiling,
    percent: Math.min(100, Math.max(0, ((xp - floor) / span) * 100)),
    toNext: Math.max(0, ceiling - xp),
  };
}

export const XP_RULES = {
  focusMinute: 2,
  completedFocusSession: 15,
  quizQuestion: 3,
  quizCompleted: 25,
  flashcardReview: 2,
  summaryGenerated: 20,
  documentUploaded: 10,
} as const;

export type XpReason =
  | "focus_session"
  | "quiz_completed"
  | "flashcard_review"
  | "summary_generated"
  | "document_uploaded";

export async function getSessionUserId() {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  return session?.user?.id ?? null;
}

export async function requireUserId() {
  const userId = await getSessionUserId();
  if (!userId) {
    throw new Error("You need to be signed in to do that.");
  }
  return userId;
}

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Grants XP for a genuine learning action and keeps profile, XP log and the
 * daily activity roll-up in sync. Never call this for passive events.
 */
export async function awardXp(
  userId: string,
  amount: number,
  reason: XpReason,
  sourceId?: number,
) {
  if (amount <= 0) return null;

  await db.insert(xpTransactions).values({
    userId,
    amount,
    reason,
    sourceId: sourceId ?? null,
  });

  await db
    .update(profiles)
    .set({
      xp: sql`${profiles.xp} + ${amount}`,
      updatedAt: new Date(),
    })
    .where(eq(profiles.userId, userId));

  const day = todayKey();
  await db
    .insert(dailyActivity)
    .values({ userId, day, xpEarned: amount })
    .onConflictDoUpdate({
      target: [dailyActivity.userId, dailyActivity.day],
      set: { xpEarned: sql`${dailyActivity.xpEarned} + ${amount}` },
    });

  const current = await db
    .select({ xp: profiles.xp })
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);

  return { xp: current[0]?.xp ?? amount, level: levelForXp(current[0]?.xp ?? 0) };
}

export async function ensureProfile(userId: string) {
  const existing = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  if (existing[0]) return existing[0];

  await db
    .insert(profiles)
    .values({ userId })
    .onConflictDoNothing({ target: profiles.userId });

  const created = await db
    .select()
    .from(profiles)
    .where(eq(profiles.userId, userId))
    .limit(1);
  return created[0];
}

export async function updateStreak(userId: string) {
  const profile = await ensureProfile(userId);
  const today = todayKey();
  const last = profile.lastStudyDate
    ? new Date(profile.lastStudyDate).toISOString().slice(0, 10)
    : null;

  if (last === today) return profile.streak;

  const yesterday = new Date(Date.now() - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const streak = last === yesterday ? profile.streak + 1 : 1;

  await db
    .update(profiles)
    .set({
      streak,
      longestStreak: Math.max(streak, profile.longestStreak),
      lastStudyDate: today,
      updatedAt: new Date(),
    })
    .where(eq(profiles.userId, userId));

  return streak;
}

export async function recordDailyFocus(userId: string, minutes: number) {
  const day = todayKey();
  await db
    .insert(dailyActivity)
    .values({ userId, day, focusMinutes: minutes })
    .onConflictDoUpdate({
      target: [dailyActivity.userId, dailyActivity.day],
      set: {
        focusMinutes: sql`${dailyActivity.focusMinutes} + ${minutes}`,
      },
    });
}

export async function recordQuizActivity(
  userId: string,
  total: number,
  correct: number,
) {
  const day = todayKey();
  await db
    .insert(dailyActivity)
    .values({
      userId,
      day,
      questionsAnswered: total,
      questionsCorrect: correct,
    })
    .onConflictDoUpdate({
      target: [dailyActivity.userId, dailyActivity.day],
      set: {
        questionsAnswered: sql`${dailyActivity.questionsAnswered} + ${total}`,
        questionsCorrect: sql`${dailyActivity.questionsCorrect} + ${correct}`,
      },
    });
}

export async function recordFlashcardActivity(userId: string, count: number) {
  const day = todayKey();
  await db
    .insert(dailyActivity)
    .values({ userId, day, cardsReviewed: count })
    .onConflictDoUpdate({
      target: [dailyActivity.userId, dailyActivity.day],
      set: {
        cardsReviewed: sql`${dailyActivity.cardsReviewed} + ${count}`,
      },
    });
}

export const ACHIEVEMENT_DEFINITIONS = [
  { key: "first_focus", title: "First Session", description: "Complete your first focus session.", xpReward: 25 },
  { key: "first_quiz", title: "Quiz Taker", description: "Finish your first generated quiz.", xpReward: 25 },
  { key: "first_flashcard", title: "Card Collector", description: "Review your first flashcard.", xpReward: 15 },
  { key: "first_document", title: "Note Keeper", description: "Upload your first set of notes.", xpReward: 20 },
  { key: "streak_3", title: "Three in a Row", description: "Study three days in a row.", xpReward: 60 },
  { key: "streak_7", title: "Week of Flow", description: "Study seven days in a row.", xpReward: 150 },
  { key: "level_5", title: "Rising Scholar", description: "Reach level 5.", xpReward: 100 },
  { key: "quiz_perfect", title: "Perfect Run", description: "Score 100% on a quiz.", xpReward: 80 },
  { key: "focus_60", title: "Deep Work", description: "Complete 60 minutes of focus in one day.", xpReward: 90 },
  { key: "revision_10", title: "Revision Regular", description: "Complete ten scheduled revisions.", xpReward: 120 },
] as const;

export async function unlockAchievement(
  userId: string,
  key: string,
  title: string,
  description: string,
  xpReward: number,
) {
  const inserted = await db
    .insert(achievements)
    .values({ userId, key, title, description, xpReward })
    .onConflictDoNothing({
      target: [achievements.userId, achievements.key],
    })
    .returning({ id: achievements.id });

  if (inserted.length === 0) return null;
  if (xpReward > 0) {
    await awardXp(userId, xpReward, "quiz_completed");
  }
  return inserted[0];
}

export async function checkMilestones(userId: string) {
  const [profile, quizCount, focusTotal, revisionCount] = await Promise.all([
    ensureProfile(userId),
    db
      .select({ count: sql<number>`count(*)` })
      .from(quizAttempts)
      .where(eq(quizAttempts.userId, userId)),
    db
      .select({ minutes: sql<number>`coalesce(sum(${focusSessions.actualSeconds}), 0)` })
      .from(focusSessions)
      .where(and(eq(focusSessions.userId, userId), eq(focusSessions.completed, true))),
    db
      .select({ count: sql<number>`count(*)` })
      .from(dailyActivity)
      .where(eq(dailyActivity.userId, userId)),
  ]);

  const unlocked: string[] = [];
  const push = async (key: string) => {
    const definition = ACHIEVEMENT_DEFINITIONS.find((item) => item.key === key);
    if (!definition) return;
    const result = await unlockAchievement(
      userId,
      definition.key,
      definition.title,
      definition.description,
      definition.xpReward,
    );
    if (result) unlocked.push(definition.title);
  };

  if ((focusTotal[0]?.minutes ?? 0) >= 60) await push("focus_60");
  if (profile.streak >= 3) await push("streak_3");
  if (profile.streak >= 7) await push("streak_7");
  if (levelForXp(profile.xp) >= 5) await push("level_5");
  if ((quizCount[0]?.count ?? 0) >= 1) await push("first_quiz");
  if ((revisionCount[0]?.count ?? 0) >= 10) await push("revision_10");

  return unlocked;
}
