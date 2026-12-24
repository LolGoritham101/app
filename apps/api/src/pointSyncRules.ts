const DAY_MS = 24 * 60 * 60_000;

export function pointsSyncCooldown(lastSyncAt: number | null | undefined, now = Date.now()): number {
  return lastSyncAt == null ? 0 : Math.max(0, Math.ceil((lastSyncAt + DAY_MS - now) / 1000));
}
