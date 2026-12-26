import { DateTime } from 'luxon';
import { firebaseDb } from './admin';
import { validTimezone, type StoredUser } from './users';

export function nextReminderAt(reminderTime: string, timezone: string, after = Date.now()): number {
  const [hourText, minuteText] = reminderTime.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const zone = validTimezone(timezone) ?? 'UTC';
  let candidate = DateTime.fromMillis(after, { zone }).set({ hour, minute, second: 0, millisecond: 0 });
  if (!candidate.isValid) throw new Error('Invalid reminder time or timezone');
  if (candidate.toMillis() <= after) candidate = candidate.plus({ days: 1 });
  return candidate.toMillis();
}

export async function syncReminder(uid: string, user: Pick<StoredUser, 'telegramId' | 'timezone' | 'remindersEnabled' | 'reminderTime'>): Promise<void> {
  if (user.telegramId === null) {
    await firebaseDb.ref(`reminders/${uid}`).remove();
    return;
  }
  await firebaseDb.ref(`reminders/${uid}`).set({
    uid,
    telegramId: user.telegramId,
    timezone: validTimezone(user.timezone) ?? 'UTC',
    reminderTime: user.reminderTime,
    enabled: user.remindersEnabled,
    nextReminderAt: user.remindersEnabled
      ? nextReminderAt(user.reminderTime, user.timezone)
      : Number.MAX_SAFE_INTEGER,
  });
}
