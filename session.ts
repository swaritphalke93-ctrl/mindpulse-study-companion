import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { profiles, userSettings } from "@/lib/db/schema";
import { ensureProfile } from "@/lib/progress";
import { eq } from "drizzle-orm";

export type AppSession = {
  user: { id: string; name: string; email: string; image: string | null };
  profile: {
    userId: string;
    displayName: string | null;
    dailyGoalMinutes: number;
    xp: number;
    level: number;
    streak: number;
    longestStreak: number;
    totalFocusMinutes: number;
  };
  settings: {
    userId: string;
    soundEnabled: boolean;
    voiceEnabled: boolean;
    voiceVolume: number;
    focusReminders: boolean;
    reminderIntervalMinutes: number;
    notificationsEnabled: boolean;
    leaderboardOptIn: boolean;
    theme: string;
    purrPulseEnabled: boolean;
    purrPulseName: string;
    purrPulseOutfit: string;
  };
};

export async function getAppSession(): Promise<AppSession | null> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user) return null;

  const userId = session.user.id;
  const profile = await ensureProfile(userId);

  const existingSettings = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);

  const settings =
    existingSettings[0] ??
    (await db
      .insert(userSettings)
      .values({ userId })
      .onConflictDoNothing({ target: userSettings.userId })
      .returning())[0];

  if (!settings) return null;

  return {
    user: {
      id: userId,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
    },
    profile: {
      userId: profile.userId,
      displayName: profile.displayName,
      dailyGoalMinutes: profile.dailyGoalMinutes,
      xp: profile.xp,
      level: profile.level,
      streak: profile.streak,
      longestStreak: profile.longestStreak,
      totalFocusMinutes: profile.totalFocusMinutes,
    },
    settings: {
      userId: settings.userId,
      soundEnabled: settings.soundEnabled,
      voiceEnabled: settings.voiceEnabled,
      voiceVolume: settings.voiceVolume,
      focusReminders: settings.focusReminders,
      reminderIntervalMinutes: settings.reminderIntervalMinutes,
      notificationsEnabled: settings.notificationsEnabled,
      leaderboardOptIn: settings.leaderboardOptIn,
      theme: settings.theme,
      purrPulseEnabled: settings.purrPulseEnabled,
      purrPulseName: settings.purrPulseName,
      purrPulseOutfit: settings.purrPulseOutfit,
    },
  };
}

export async function requireSession(): Promise<AppSession> {
  const session = await getAppSession();
  if (!session) {
    redirect("/auth/sign-in");
  }
  return session;
}

export async function syncProfileLevel(userId: string, xp: number) {
  const { levelForXp } = await import("@/lib/progress");
  await db
    .update(profiles)
    .set({ level: levelForXp(xp), updatedAt: new Date() })
    .where(eq(profiles.userId, userId));
}
