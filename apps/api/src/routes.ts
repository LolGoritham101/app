import { Router } from 'express';
import { firebaseAuth, firebaseDb } from './firebase/admin';
import { requireAuth, verifyTelegramInitData } from './auth';
import { processRefuel } from './firebase/refuel';
import { syncReminder } from './firebase/reminders';
import { flushPendingPoints, PointsSyncRejected, syncPointsSnapshot } from './firebase/points';
import { RefuelRejected } from './refuelRules';
import { freshUser, publicUser, userUid, validTimezone, type StoredUser } from './firebase/users';

export const router = Router();
const authed = Router();
authed.use(requireAuth);

router.post('/auth/telegram', async (req, res, next) => {
  let telegramUser;
  try {
    telegramUser = verifyTelegramInitData(req.body?.initData);
  } catch (error) {
    return res.status(401).json({ error: 'invalid_telegram_auth', message: error instanceof Error ? error.message : 'Invalid Telegram sign-in' });
  }

  try {
    const uid = userUid(telegramUser.id);
    const userRef = firebaseDb.ref(`users/${uid}`);
    const requestedTimezone = validTimezone(req.body?.timezone) ?? 'UTC';
    const now = Date.now();
    const result = await userRef.transaction((current: Partial<StoredUser> | null) => {
      if (!current) return freshUser(telegramUser.id, telegramUser.username ?? null, requestedTimezone, now);
      return {
        ...current,
        telegramId: telegramUser.id,
        username: telegramUser.username ?? null,
        timezone: current.lastRefuelAt == null ? requestedTimezone : validTimezone(current.timezone) ?? 'UTC',
      };
    }, undefined, false);
    if (!result.snapshot.exists()) return res.status(500).json({ error: 'user_initialization_failed' });

    await syncReminder(uid, result.snapshot.val() as StoredUser);
    const customToken = await firebaseAuth.createCustomToken(uid, { telegram_id: telegramUser.id });
    res.json({ customToken, uid });
  } catch (error) { next(error); }
});

authed.post('/auth/profile', async (req, res, next) => {
  try {
    const uid = req.userId!;
    const account = await firebaseAuth.getUser(uid);
    const requestedTimezone = validTimezone(req.body?.timezone) ?? 'UTC';
    const displayName = account.displayName?.trim().replace(/^@/, '').slice(0, 32) || null;
    const userRef = firebaseDb.ref(`users/${uid}`);
    const result = await userRef.transaction((current: Partial<StoredUser> | null) => {
      if (current) return current;
      return freshUser(null, displayName, requestedTimezone, Date.now());
    }, undefined, false);
    const user = result.snapshot.val() as StoredUser | null;
    if (!user) return res.status(500).json({ error: 'user_initialization_failed' });
    if (user.telegramId !== null) await syncReminder(uid, user);
    res.json({ user: publicUser(uid, user, Date.now()) });
  } catch (error) { next(error); }
});

authed.get('/me', async (req, res, next) => {
  try {
    const snapshot = await firebaseDb.ref(`users/${req.userId}`).once('value');
    const user = snapshot.val() as StoredUser | null;
    if (!user) return res.status(404).json({ error: 'user_not_found' });
    await flushPendingPoints(req.userId!);
    res.json({ user: publicUser(req.userId!, user, Date.now()) });
  } catch (error) { next(error); }
});

authed.post('/points/sync', async (req, res, next) => {
  try {
    res.json(await syncPointsSnapshot(req.userId!));
  } catch (error) {
    if (error instanceof PointsSyncRejected) {
      return res.status(429).json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds });
    }
    if (error instanceof Error && error.message === 'user_not_found') return res.status(404).json({ error: 'user_not_found' });
    if (error instanceof Error && error.message === 'points_sync_conflict') return res.status(409).json({ error: 'points_sync_conflict' });
    next(error);
  }
});

authed.post('/refuel', async (req, res, next) => {
  try {
    const result = await processRefuel(req.userId!);
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof RefuelRejected && error.code === 'cooldown_active') {
      return res.status(429).json({ error: error.code, retryAfterSeconds: error.retryAfterSeconds });
    }
    if (error instanceof RefuelRejected) return res.status(409).json({ error: error.code });
    if (error instanceof Error && error.message === 'user_not_found') return res.status(404).json({ error: 'user_not_found' });
    if (error instanceof Error && error.message === 'refuel_conflict') return res.status(409).json({ error: 'refuel_conflict' });
    next(error);
  }
});

authed.get('/history', async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit ?? 30);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.floor(rawLimit))) : 30;
    const uid = req.userId!;
    const pending = await firebaseDb.ref(`users/${uid}/pendingRefuels`).once('value');
    const jobs: Promise<unknown>[] = [];
    pending.forEach((child) => {
      if (child.key) {
        jobs.push(firebaseDb.ref(`refuels/${uid}/${child.key}`).set(child.val())
          .then(() => firebaseDb.ref(`users/${uid}/pendingRefuels/${child.key}`).remove()));
      }
      return false;
    });
    await Promise.all(jobs);
    const snapshot = await firebaseDb.ref(`refuels/${uid}`).once('value');
    const history = Object.values((snapshot.val() ?? {}) as Record<string, { id: string; ml: number; points: number; createdAt: number }>)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((item) => ({ id: item.id, ml: item.ml, points: item.points, created_at: new Date(item.createdAt).toISOString() }));
    res.json({ history });
  } catch (error) { next(error); }
});

authed.get('/leaderboard', async (_req, res, next) => {
  try {
    const snapshot = await firebaseDb.ref('leaderboard').orderByChild('points').limitToLast(100).once('value');
    const rows = Object.entries((snapshot.val() ?? {}) as Record<string, { username: string | null; points: number; streak: number; dailyMl: number }>)
      .map(([uid, user]) => ({ uid, ...user }))
      .sort((a, b) => b.points - a.points || b.streak - a.streak)
      .map((user) => ({ uid: user.uid, username: user.username, points: user.points, streak: user.streak, daily_ml: user.dailyMl }));
    res.json({ leaderboard: rows });
  } catch (error) { next(error); }
});

router.use(authed);
