import { signInWithCustomToken } from 'firebase/auth';
import { firebaseAuth } from './firebase';
const apiUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, '');

export type User = {
  id: string;
  username: string | null;
  points: number;
  streak: number;
  daily_ml: number;
  daily_date: string;
  daily_taps: number;
  timezone: string;
  reminders_enabled: boolean;
  reminder_time: string;
  last_refuel_at: string | null;
  cooldown_seconds: number;
  points_sync_cooldown_seconds: number;
};

export type Refuel = { id: string; ml: number; points: number; created_at: string };
export type Leader = { uid: string; username: string | null; points: number; streak: number; daily_ml: number };

async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  if (!apiUrl) throw new Error('VITE_API_URL is not set. Add it to the root .env file.');
  const currentToken = firebaseAuth.currentUser ? await firebaseAuth.currentUser.getIdToken() : token;
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${currentToken}`, ...init?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message ?? body.error ?? 'Request failed') as Error & { status: number; retryAfterSeconds?: number };
    error.status = response.status;
    error.retryAfterSeconds = body.retryAfterSeconds;
    throw error;
  }
  return body as T;
}

export async function login(initData: string, timezone: string): Promise<{ token: string; uid: string }> {
  if (!apiUrl) throw new Error('VITE_API_URL is not set. Add it to the root .env file.');
  const response = await fetch(`${apiUrl}/auth/telegram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData, timezone }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message ?? 'Telegram sign-in failed');
  const result = body as { customToken: string; uid: string };
  const credential = await signInWithCustomToken(firebaseAuth, result.customToken);
  return { token: await credential.user.getIdToken(), uid: result.uid };
}

export const ensureProfile = (token: string, timezone: string) => request<{ user: User }>('/auth/profile', token, {
  method: 'POST',
  body: JSON.stringify({ timezone }),
});

export const getHistory = (token: string) => request<{ history: Refuel[] }>('/history?limit=20', token);
export const getLeaderboard = (token: string) => request<{ leaderboard: Leader[] }>('/leaderboard', token);
export const refuel = (token: string) => request<{ user: User; earned: number; dailyStreakBonus: number; tapsToday: number; cooldownSeconds: number; refuel: Refuel }>('/refuel', token, { method: 'POST' });
export const syncPoints = (token: string) => request<{ points: number; syncedAt: number; nextSyncAt: number }>('/points/sync', token, { method: 'POST' });
