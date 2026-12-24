import { onValue, ref } from 'firebase/database';
import { firebaseDb } from './firebase';
import type { User } from './api';

type StoredUser = {
  username: string | null;
  points: number;
  streak: number;
  dailyMl: number;
  dailyTaps: number;
  dailyDate: string;
  timezone: string;
  remindersEnabled: boolean;
  reminderTime: string;
  lastRefuelAt: number | null;
  lastPointsSyncAt?: number | null;
};

function todayIn(timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function watchUser(uid: string, onUser: (user: User) => void, onError: (error: Error) => void): () => void {
  return onValue(ref(firebaseDb, `users/${uid}`), (snapshot) => {
    const stored = snapshot.val() as StoredUser | null;
    if (!stored) return;
    const now = Date.now();
    const today = todayIn(stored.timezone || 'UTC');
    const previous = new Date(`${today}T00:00:00.000Z`);
    previous.setUTCDate(previous.getUTCDate() - 1);
    const yesterday = previous.toISOString().slice(0, 10);
    const activeStreak = stored.dailyDate === today || stored.dailyDate === yesterday ? stored.streak : 0;
    const cooldown = stored.lastRefuelAt == null ? 0 : Math.max(0, Math.ceil((stored.lastRefuelAt + 1_800_000 - now) / 1000));
    const syncCooldown = stored.lastPointsSyncAt == null ? 0 : Math.max(0, Math.ceil((stored.lastPointsSyncAt + 86_400_000 - now) / 1000));
    onUser({
      id: uid,
      username: stored.username,
      points: stored.points,
      streak: activeStreak,
      daily_ml: stored.dailyDate === today ? stored.dailyMl : 0,
      daily_taps: stored.dailyDate === today ? stored.dailyTaps : 0,
      daily_date: today,
      timezone: stored.timezone,
      reminders_enabled: stored.remindersEnabled,
      reminder_time: stored.reminderTime,
      last_refuel_at: stored.lastRefuelAt == null ? null : new Date(stored.lastRefuelAt).toISOString(),
      cooldown_seconds: cooldown,
      points_sync_cooldown_seconds: syncCooldown,
    });
  }, (error) => onError(error));
}
