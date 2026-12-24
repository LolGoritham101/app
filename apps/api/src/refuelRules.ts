export type RefuelRuleCode = 'daily_cap_reached' | 'cooldown_active';

export class RefuelRejected extends Error {
  constructor(public readonly code: RefuelRuleCode, public readonly retryAfterSeconds = 0) {
    super(code);
    this.name = 'RefuelRejected';
  }
}

export type RefuelRuleInput = {
  today: string;
  yesterday: string;
  storedDate: string;
  dailyMl: number;
  streak: number;
  tapsToday: number;
  cooldownSeconds: number;
};

export function decideRefuel(input: RefuelRuleInput) {
  if (input.tapsToday >= 12) throw new RefuelRejected('daily_cap_reached');
  if (input.cooldownSeconds > 0) throw new RefuelRejected('cooldown_active', input.cooldownSeconds);

  const isNewDay = input.storedDate !== input.today || (input.streak === 0 && input.dailyMl === 0);
  const streak = isNewDay
    ? (input.storedDate === input.yesterday && input.dailyMl > 0 ? input.streak + 1 : 1)
    : input.streak;
  const dailyStreakBonus = isNewDay ? Math.min(streak * 5, 50) : 0;

  return {
    streak,
    dailyMl: Math.min(2500, (isNewDay ? 0 : input.dailyMl) + 250),
    dailyStreakBonus,
    earned: 10 + dailyStreakBonus,
    tapsToday: input.tapsToday + 1,
  };
}
