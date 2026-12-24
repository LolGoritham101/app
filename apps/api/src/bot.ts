import { createHmac, randomUUID } from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';
import { Markup, Telegraf } from 'telegraf';
import { config } from './config';
import { firebaseDb } from './firebase/admin';
import { nextReminderAt, syncReminder } from './firebase/reminders';
import { dateInTimezone, freshUser, publicUser, userUid, validTimezone, type StoredUser } from './firebase/users';

const bot = new Telegraf(config.botToken);
const hookPath = '/telegram/webhook';
const webhookSecret = createHmac('sha256', config.botToken).update('HTOWO webhook secret').digest('hex');

async function syncLeaderboard(uid: string): Promise<void> {
  const snapshot = await firebaseDb.ref(`users/${uid}`).once('value');
  const user = snapshot.val() as StoredUser | null;
  if (!user) return;
  const publicState = publicUser(uid, user, Date.now());
  await firebaseDb.ref(`leaderboard/${uid}`).set({
    uid,
    username: user.username,
    points: user.points,
    streak: publicState.streak,
    dailyMl: publicState.daily_ml,
  });
}

async function creditReferralOnce(uid: string, referralId: string): Promise<boolean> {
  const userRef = firebaseDb.ref(`users/${uid}`);
  const transaction = await userRef.transaction((current: StoredUser | null) => {
    if (!current || current.referralRewards?.[referralId]) return undefined;
    return {
      ...current,
      points: Number(current.points ?? 0) + 100,
      referralRewards: { ...(current.referralRewards ?? {}), [referralId]: true },
    };
  }, undefined, false);
  if (transaction.committed) {
    await syncLeaderboard(uid).catch((error: unknown) => console.error('Referral leaderboard sync failed', error));
    return true;
  }
  const current = (await userRef.once('value')).val() as StoredUser | null;
  return current?.referralRewards?.[referralId] === true;
}

async function settleReferral(referredUid: string, claim: { referrerUid: string; status: string }): Promise<boolean> {
  if (!claim.referrerUid || claim.referrerUid === referredUid) return false;
  const referrer = await firebaseDb.ref(`users/${claim.referrerUid}`).once('value');
  const referred = await firebaseDb.ref(`users/${referredUid}`).once('value');
  if (!referrer.exists() || !referred.exists()) return false;

  const referrerCredited = await creditReferralOnce(claim.referrerUid, referredUid);
  const referredCredited = await creditReferralOnce(referredUid, referredUid);
  if (!referrerCredited || !referredCredited) return false;
  await firebaseDb.ref(`referrals/${referredUid}`).update({ status: 'done', completedAt: Date.now() });
  return true;
}

async function claimReferral(referrerUid: string, referredUid: string): Promise<boolean> {
  if (referrerUid === referredUid) return false;
  const claimRef = firebaseDb.ref(`referrals/${referredUid}`);
  const current = await claimRef.once('value');
  if (current.exists()) {
    const claim = current.val() as { referrerUid: string; status: string };
    return claim.referrerUid === referrerUid && claim.status === 'pending'
      ? settleReferral(referredUid, claim)
      : false;
  }

  const transaction = await claimRef.transaction((value) => value ?? {
    referrerUid, status: 'pending', createdAt: Date.now(),
  }, undefined, false);
  const claim = transaction.snapshot.val() as { referrerUid: string; status: string } | null;
  if (!claim || claim.referrerUid !== referrerUid || claim.status !== 'pending') return false;
  return settleReferral(referredUid, claim);
}

async function repairPendingReferrals(): Promise<void> {
  const snapshot = await firebaseDb.ref('referrals').orderByChild('status').equalTo('pending').limitToFirst(100).once('value');
  const jobs: Promise<unknown>[] = [];
  snapshot.forEach((child) => {
    if (child.key && child.val()?.referrerUid) jobs.push(settleReferral(child.key, child.val()));
    return false;
  });
  await Promise.allSettled(jobs);
}

bot.start(async (ctx) => {
  if (!ctx.from || ctx.chat.type !== 'private') return;
  const uid = userUid(ctx.from.id);
  const userRef = firebaseDb.ref(`users/${uid}`);
  const now = Date.now();
  const result = await userRef.transaction((current: Partial<StoredUser> | null) => current
    ? { ...current, telegramId: ctx.from!.id, username: ctx.from!.username ?? null, remindersEnabled: true }
    : freshUser(ctx.from!.id, ctx.from!.username ?? null, 'UTC', now), undefined, false);
  const user = result.snapshot.val() as StoredUser;
  await syncReminder(uid, user);

  const match = /^ref_(tg_[a-f0-9]{32})$/.exec(ctx.startPayload ?? '');
  const bonusPaid = match ? await claimReferral(match[1], uid).catch((error: unknown) => {
    console.error('Referral processing failed', error);
    return false;
  }) : false;
  const greeting = bonusPaid
    ? 'Welcome to HTOWO! You and your friend each earned 100 points.'
    : 'Welcome to HTOWO. Build a steady water habit and earn points as you go.';
  await ctx.reply(greeting, Markup.inlineKeyboard([Markup.button.webApp('Open HTOWO 💧', config.webappUrl)]));
});

bot.command('stop', async (ctx) => {
  if (!ctx.from || ctx.chat.type !== 'private') return;
  const uid = userUid(ctx.from.id);
  const userRef = firebaseDb.ref(`users/${uid}`);
  const result = await userRef.transaction((current: Partial<StoredUser> | null) => current
    ? { ...current, remindersEnabled: false }
    : undefined, undefined, false);
  if (result.committed) await syncReminder(uid, result.snapshot.val() as StoredUser);
  await ctx.reply('Daily reminders are off. Send /start to turn them back on.');
});

bot.command('invite', async (ctx) => {
  if (!ctx.from || ctx.chat.type !== 'private') return;
  const uid = userUid(ctx.from.id);
  const snapshot = await firebaseDb.ref(`users/${uid}`).once('value');
  if (!snapshot.exists()) return ctx.reply('Open HTOWO first, then use /invite to get your referral link.');
  const me = await bot.telegram.getMe();
  await ctx.reply(`Invite a friend: https://t.me/${me.username}?start=ref_${uid}\nYou both get 100 points when they start the bot.`);
});

export async function attachBot(app: Express): Promise<void> {
  const webhookUrl = `${config.publicApiUrl}${hookPath}`;
  await bot.telegram.setWebhook(webhookUrl, { secret_token: webhookSecret, allowed_updates: ['message'] });
  const webhook = bot.webhookCallback(hookPath);
  app.post(hookPath, (req: Request, res: Response, next: NextFunction) => {
    if (req.header('x-telegram-bot-api-secret-token') !== webhookSecret) {
      return res.status(401).json({ error: 'unauthorized_webhook' });
    }
    return webhook(req, res, next);
  });
}

async function deliverDueReminders(): Promise<void> {
  const now = Date.now();
  const due = await firebaseDb.ref('reminders').orderByChild('nextReminderAt').endAt(now).limitToFirst(100).once('value');
  const jobs: Promise<unknown>[] = [];

  due.forEach((snapshot) => {
    if (!snapshot.key) return false;
    jobs.push((async () => {
      const uid = snapshot.key!;
      const ref = firebaseDb.ref(`reminders/${uid}`);
      const claimId = randomUUID();
      let claimedReminder: { telegramId: number; timezone: string; reminderTime: string } | null = null;
      const claim = await ref.transaction((current) => {
        const claimNow = Date.now();
        if (!current || !current.enabled || Number(current.nextReminderAt) > claimNow || Number(current.claimUntil ?? 0) > claimNow) return undefined;
        const timezone = validTimezone(current.timezone) ?? 'UTC';
        const today = dateInTimezone(claimNow, timezone);
        if (current.lastReminderDate === today) {
          return { ...current, nextReminderAt: nextReminderAt(current.reminderTime, timezone, claimNow + 1_000), claimId: null, claimUntil: null };
        }
        claimedReminder = { telegramId: Number(current.telegramId), timezone, reminderTime: String(current.reminderTime) };
        return { ...current, claimId, claimUntil: claimNow + 120_000, nextReminderAt: claimNow + 120_000 };
      }, undefined, false);

      if (!claim.committed || !claimedReminder) return;
      const scheduled = claimedReminder as { telegramId: number; timezone: string; reminderTime: string };
      const today = dateInTimezone(Date.now(), scheduled.timezone);
      try {
        await bot.telegram.sendMessage(String(scheduled.telegramId), 'A quick water check-in 💧 Open HTOWO to log your next glass.',
          Markup.inlineKeyboard([Markup.button.webApp('Open HTOWO', config.webappUrl)]));
        await ref.transaction((current) => current?.claimId === claimId
          ? { ...current, lastReminderDate: today, claimId: null, claimUntil: null, nextReminderAt: nextReminderAt(scheduled.reminderTime, scheduled.timezone, Date.now()) }
          : undefined, undefined, false);
      } catch (error) {
        console.warn(`Reminder delivery failed for Telegram user ${scheduled.telegramId}`);
        await ref.transaction((current) => current?.claimId === claimId
          ? { ...current, claimId: null, claimUntil: null, nextReminderAt: Date.now() + 5 * 60_000 }
          : undefined, undefined, false).catch(() => undefined);
      }
    })());
    return false;
  });
  await Promise.allSettled(jobs);
}

let reminderTimer: NodeJS.Timeout | undefined;

export function startReminderScheduler(): void {
  const tick = () => {
    void Promise.allSettled([deliverDueReminders(), repairPendingReferrals()])
      .then((results) => results.forEach((result) => {
        if (result.status === 'rejected') console.error('Firebase bot scheduler job failed', result.reason);
      }));
  };
  tick();
  reminderTimer = setInterval(tick, 30_000);
  reminderTimer.unref();
}

export async function stopBot(): Promise<void> {
  if (reminderTimer) clearInterval(reminderTimer);
  await bot.telegram.deleteWebhook({ drop_pending_updates: false }).catch(() => undefined);
}
