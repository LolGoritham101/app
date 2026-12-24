import { createHmac, timingSafeEqual } from 'node:crypto';

export type TelegramUser = { id: number; username?: string };

export function verifyTelegramInitData(initData: string, botToken: string, nowSeconds = Math.floor(Date.now() / 1000)): TelegramUser {
  if (!initData || initData.length > 8192) throw new Error('Invalid Telegram initData');
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');
  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) throw new Error('Invalid Telegram signature');

  const entries = [...params.entries()].filter(([key]) => key !== 'hash').sort(([a], [b]) => a.localeCompare(b));
  const checkString = entries.map(([key, value]) => `${key}=${value}`).join('\n');
  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculated = createHmac('sha256', secretKey).update(checkString).digest();
  const supplied = Buffer.from(receivedHash, 'hex');
  if (supplied.length !== calculated.length || !timingSafeEqual(supplied, calculated)) {
    throw new Error('Invalid Telegram signature');
  }

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate > nowSeconds + 60 || nowSeconds - authDate > 86_400) {
    throw new Error('Telegram session expired');
  }

  const rawUser = params.get('user');
  if (!rawUser) throw new Error('Telegram user missing');
  const user = JSON.parse(rawUser) as Partial<TelegramUser>;
  if (!Number.isSafeInteger(user.id) || Number(user.id) <= 0) throw new Error('Invalid Telegram user');
  return { id: Number(user.id), username: typeof user.username === 'string' ? user.username : undefined };
}
