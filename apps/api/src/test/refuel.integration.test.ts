import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { RefuelRejected } from '../refuelRules';

test('Realtime Database serializes concurrent taps, cooldown, and the daily cap', async (t) => {
  if (!process.env.FIREBASE_DATABASE_EMULATOR_HOST) {
    t.skip('Run Firebase Auth and Realtime Database emulators to test atomic writes.');
    return;
  }

  process.env.NODE_ENV = 'test';
  process.env.BOT_TOKEN = 'htowo-test-token';
  process.env.WEBAPP_URL = 'https://webapp.test';
  process.env.PUBLIC_API_URL = 'https://api.test';
  process.env.FIREBASE_PROJECT_ID = 'demo-htowo';
  process.env.FIREBASE_DATABASE_URL = 'http://127.0.0.1:9000?ns=demo-htowo';
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '';

  const { firebaseDb } = await import('../firebase/admin');
  const { processRefuel } = await import('../firebase/refuel');
  const { dateInTimezone } = await import('../firebase/users');
  const uid = `tg_${randomUUID().replaceAll('-', '')}`;
  const path = `users/${uid}`;
  const today = dateInTimezone(Date.now(), 'UTC');

  async function seed(overrides: Record<string, unknown> = {}) {
    await firebaseDb.ref(path).set({
      telegramId: 1,
      username: 'test_user',
      timezone: 'UTC',
      points: 0,
      streak: 0,
      dailyMl: 0,
      dailyDate: today,
      dailyTaps: 0,
      lastRefuelAt: null,
      remindersEnabled: true,
      reminderTime: '09:00',
      lastReminderDate: null,
      pendingRefuels: {},
      ...overrides,
    });
    await firebaseDb.ref(`refuels/${uid}`).remove();
  }

  try {
    await t.test('concurrent requests commit exactly one refill and point award', async () => {
      await seed();
      const results = await Promise.allSettled([processRefuel(uid), processRefuel(uid)]);
      assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
      const rejected = results.find((result) => result.status === 'rejected');
      assert.ok(rejected?.status === 'rejected' && rejected.reason instanceof RefuelRejected);
      assert.equal((rejected as PromiseRejectedResult).reason.code, 'cooldown_active');
      const user = (await firebaseDb.ref(path).once('value')).val();
      const history = (await firebaseDb.ref(`refuels/${uid}`).once('value')).val();
      assert.equal(user.points, 15);
      assert.equal(user.streak, 1);
      assert.equal(user.dailyTaps, 1);
      assert.equal(Object.keys(history).length, 1);
    });

    await t.test('a server timestamp inside cooldown is rejected', async () => {
      await seed({ lastRefuelAt: Date.now() - 15 * 60_000 });
      await assert.rejects(() => processRefuel(uid), (error: unknown) =>
        error instanceof RefuelRejected && error.code === 'cooldown_active' && error.retryAfterSeconds > 0);
    });

    await t.test('twelfth tap succeeds while thirteenth is rejected even after goal progress is full', async () => {
      await seed({ dailyMl: 2500, dailyTaps: 11, streak: 1 });
      const twelfth = await processRefuel(uid);
      assert.equal(twelfth.tapsToday, 12);
      assert.equal(twelfth.user.daily_ml, 2500);
      await assert.rejects(() => processRefuel(uid), (error: unknown) =>
        error instanceof RefuelRejected && error.code === 'daily_cap_reached');
    });
  } finally {
    await firebaseDb.ref(`users/${uid}`).remove();
    await firebaseDb.ref(`refuels/${uid}`).remove();
    await firebaseDb.ref(`leaderboard/${uid}`).remove();
  }
});
