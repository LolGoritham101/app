import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { verifyTelegramInitData } from '../telegramInitData';
import { userUid } from '../firebase/users';
import { isValidFirebaseUid } from '../firebaseUid';

const botToken = 'test-bot-token-not-a-real-secret';
const now = 1_800_000_000;

function signedInitData(authDate: number): string {
  const values = new Map([
    ['auth_date', String(authDate)],
    ['query_id', 'AAE-test-query'],
    ['user', JSON.stringify({ id: 123456, username: 'hydro_test' })],
  ]);
  const check = [...values.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(botToken).digest();
  values.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return new URLSearchParams([...values.entries()]).toString();
}

test('Telegram initData signature validates and returns the signed user', () => {
  assert.deepEqual(verifyTelegramInitData(signedInitData(now), botToken, now), { id: 123456, username: 'hydro_test' });
});

test('Telegram initData rejects changed user data', () => {
  const altered = signedInitData(now).replace('hydro_test', 'attacker');
  assert.throws(() => verifyTelegramInitData(altered, botToken, now), /signature/);
});

test('Telegram initData rejects expired and future timestamps', () => {
  assert.throws(() => verifyTelegramInitData(signedInitData(now - 86_401), botToken, now), /expired/);
  assert.throws(() => verifyTelegramInitData(signedInitData(now + 61), botToken, now), /expired/);
});

test('Firebase user IDs are stable and do not expose the Telegram ID', () => {
  assert.equal(userUid(123456), userUid(123456));
  assert.notEqual(userUid(123456), userUid(123457));
  assert.match(userUid(123456), /^tg_[a-f0-9]{32}$/);
  assert.ok(!userUid(123456).includes('123456'));
});

test('Firebase UID policy accepts provider accounts and Telegram IDs only as safe path keys', () => {
  assert.equal(isValidFirebaseUid(userUid(123456)), true);
  assert.equal(isValidFirebaseUid('firebaseUser_123-abc'), true);
  assert.equal(isValidFirebaseUid('bad/path'), false);
  assert.equal(isValidFirebaseUid('user.with.dot'), false);
  assert.equal(isValidFirebaseUid('a'.repeat(129)), false);
});
