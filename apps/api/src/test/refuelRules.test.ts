import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideRefuel, RefuelRejected } from '../refuelRules';

const today = '2026-12-24';
const yesterday = '2026-12-23';
const defaults = { today, yesterday, storedDate: today, dailyMl: 0, streak: 0, tapsToday: 0, cooldownSeconds: 0 };

test('first refill starts a streak and earns the first daily bonus', () => {
  assert.deepEqual(decideRefuel(defaults), {
    streak: 1, dailyMl: 250, dailyStreakBonus: 5, earned: 15, tapsToday: 1,
  });
});

test('consecutive local day increments the streak and adds five points per day', () => {
  const result = decideRefuel({ ...defaults, storedDate: yesterday, dailyMl: 250, streak: 4 });
  assert.equal(result.streak, 5);
  assert.equal(result.dailyStreakBonus, 25);
  assert.equal(result.earned, 35);
});

test('a missed day breaks the previous streak and restarts at one', () => {
  const result = decideRefuel({ ...defaults, storedDate: '2026-12-22', dailyMl: 2500, streak: 12 });
  assert.equal(result.streak, 1);
  assert.equal(result.dailyStreakBonus, 5);
  assert.equal(result.dailyMl, 250);
});

test('streak bonus is capped at 50 points', () => {
  const result = decideRefuel({ ...defaults, storedDate: yesterday, dailyMl: 2500, streak: 12 });
  assert.equal(result.streak, 13);
  assert.equal(result.dailyStreakBonus, 50);
  assert.equal(result.earned, 60);
});

test('same-day refills add only base points and water progress stops at 2500 ml', () => {
  const result = decideRefuel({ ...defaults, dailyMl: 2500, streak: 3, tapsToday: 10 });
  assert.equal(result.streak, 3);
  assert.equal(result.dailyStreakBonus, 0);
  assert.equal(result.dailyMl, 2500);
  assert.equal(result.tapsToday, 11);
  assert.equal(result.earned, 10);
});

test('the twelfth tap is allowed and the thirteenth is rejected', () => {
  assert.equal(decideRefuel({ ...defaults, dailyMl: 2500, streak: 1, tapsToday: 11 }).tapsToday, 12);
  assert.throws(() => decideRefuel({ ...defaults, tapsToday: 12 }), (error: unknown) =>
    error instanceof RefuelRejected && error.code === 'daily_cap_reached');
});

test('cooldown is rejected with a server-calculated retry duration', () => {
  assert.throws(() => decideRefuel({ ...defaults, cooldownSeconds: 723 }), (error: unknown) =>
    error instanceof RefuelRejected && error.code === 'cooldown_active' && error.retryAfterSeconds === 723);
});
