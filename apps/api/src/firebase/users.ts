import { createHash } from 'node:crypto';

export type RefuelEntry = { id: string; ml: 250; points: number; createdAt: number };
export type StoredUser = {
  telegramId: number | null;
  username: string | null;
  timezone: string;
  points: number;
  streak: number;
  dailyMl: number;
  dailyDate: string;
  dailyTaps: number;
  lastRefuelAt: number | null;
  remindersEnabled: boolean;
  reminderTime: string;
  lastReminderDate: string | null;
  lastPointsSyncAt?: number | null;
  pendingPointSnapshots?: Record<string, { id: string; points: number; createdAt: number }>;
  pendingRefuels?: Record<string, RefuelEntry>;
  referralRewards?: Record<string, boolean>;
};

export function userUid(telegramId: number): string {
  const digest = createHash('sha256').update(String(telegramId)).digest('hex').slice(0, 32);
  return `tg_${digest}`;
}

export function validTimezone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }); return value; }
  catch { return null; }
}

export function dateInTimezone(epochMs: number, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: validTimezone(timezone) ?? 'UTC', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(epochMs));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function previousDate(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
}

export function freshUser(telegramId: number | null, username: string | null, timezone: string, now: number): StoredUser {
  return {
    telegramId, username, timezone, points: 0, streak: 0, dailyMl: 0,
    dailyDate: dateInTimezone(now, timezone), dailyTaps: 0, lastRefuelAt: null,
    remindersEnabled: true, reminderTime: '09:00', lastReminderDate: null,
    lastPointsSyncAt: null, pendingPointSnapshots: {}, pendingRefuels: {},
  };
}

export function publicUser(uid: string, user: StoredUser, now: number) {
  const today = dateInTimezone(now, user.timezone);
  const yesterday = previousDate(today);
  const activeStreak = user.dailyDate === today || user.dailyDate === yesterday ? user.streak : 0;
  const seconds = user.lastRefuelAt === null
    ? 0
    : Math.max(0, Math.ceil((user.lastRefuelAt + 30 * 60_000 - now) / 1000));
  return {
    id: uid,
    username: user.username,
    points: user.points,
    streak: activeStreak,
    daily_ml: user.dailyDate === today ? user.dailyMl : 0,
    daily_taps: user.dailyDate === today ? user.dailyTaps : 0,
    daily_date: today,
    timezone: user.timezone,
    reminders_enabled: user.remindersEnabled,
    reminder_time: user.reminderTime,
    last_refuel_at: user.lastRefuelAt === null ? null : new Date(user.lastRefuelAt).toISOString(),
    cooldown_seconds: seconds,
    points_sync_cooldown_seconds: user.lastPointsSyncAt == null
      ? 0
      : Math.max(0, Math.ceil((user.lastPointsSyncAt + 24 * 60 * 60_000 - now) / 1000)),
  };
}
