import { randomUUID } from 'node:crypto';
import { firebaseDb } from './admin';
import { decideRefuel, RefuelRejected } from '../refuelRules';
import { dateInTimezone, previousDate, publicUser, validTimezone, type StoredUser } from './users';

export async function processRefuel(uid: string) {
  const userRef = firebaseDb.ref(`users/${uid}`);
  const entryId = randomUUID();
  const outcome: { rejection: RefuelRejected | 'user_not_found' | null } = { rejection: null };
  const transaction = await userRef.transaction((current: Partial<StoredUser> | null) => {
    if (!current) { outcome.rejection = 'user_not_found'; return undefined; }
    const now = Date.now();
    const timezone = validTimezone(current.timezone) ?? 'UTC';
    const today = dateInTimezone(now, timezone);
    const storedDate = typeof current.dailyDate === 'string' ? current.dailyDate : today;
    const dailyMl = Number(current.dailyMl ?? 0);
    const streak = Number(current.streak ?? 0);
    const sameDay = storedDate === today;
    const lastRefuelAt = current.lastRefuelAt == null ? null : Number(current.lastRefuelAt);
    const cooldownSeconds = lastRefuelAt == null ? 0 : Math.max(0, Math.ceil((lastRefuelAt + 30 * 60_000 - now) / 1000));

    let decision: ReturnType<typeof decideRefuel>;
    try {
      decision = decideRefuel({
        today,
        yesterday: previousDate(today),
        storedDate,
        dailyMl: sameDay ? dailyMl : 0,
        streak,
        tapsToday: sameDay ? Number(current.dailyTaps ?? 0) : 0,
        cooldownSeconds,
      });
    } catch (error) {
      if (error instanceof RefuelRejected) outcome.rejection = error;
      return undefined;
    }

    const pendingRefuels = {
      ...(current.pendingRefuels ?? {}),
      [entryId]: { id: entryId, ml: 250 as const, points: decision.earned, createdAt: now },
    };

    return {
      ...current,
      points: Number(current.points ?? 0) + decision.earned,
      streak: decision.streak,
      dailyMl: decision.dailyMl,
      dailyDate: today,
      dailyTaps: decision.tapsToday,
      lastRefuelAt: now,
      pendingRefuels,
    };
  }, undefined, false);

  if (!transaction.committed) {
    if (outcome.rejection === 'user_not_found') throw new Error('user_not_found');
    if (outcome.rejection instanceof RefuelRejected) throw outcome.rejection;
    throw new Error('refuel_conflict');
  }

  const saved = transaction.snapshot.val() as StoredUser;
  const event = saved.pendingRefuels?.[entryId];
  if (!event) throw new Error('refuel_event_missing');
  const user = publicUser(uid, saved, Date.now());
  await firebaseDb.ref(`leaderboard/${uid}`).set({
    uid,
    username: saved.username,
    points: saved.points,
    streak: user.streak,
    dailyMl: user.daily_ml,
  }).catch((error: unknown) => console.error('Leaderboard sync deferred after refuel', error));

  await firebaseDb.ref(`refuels/${uid}/${entryId}`).set(event)
    .then(() => firebaseDb.ref(`users/${uid}/pendingRefuels/${entryId}`).remove())
    .catch((error: unknown) => console.error('Refuel history delivery deferred', error));

  return {
    user,
    earned: event.points,
    dailyStreakBonus: Math.max(0, event.points - 10),
    tapsToday: saved.dailyTaps,
    cooldownSeconds: 1800,
    refuel: {
      id: event.id,
      ml: event.ml,
      points: event.points,
      created_at: new Date(event.createdAt).toISOString(),
    },
  };
}
