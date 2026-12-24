import { randomUUID } from 'node:crypto';
import { firebaseDb } from './admin';
import type { StoredUser } from './users';
import { pointsSyncCooldown } from '../pointSyncRules';

export class PointsSyncRejected extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super('points_sync_cooldown');
    this.name = 'PointsSyncRejected';
  }
}

export async function syncPointsSnapshot(uid: string) {
  const userRef = firebaseDb.ref(`users/${uid}`);
  const snapshotId = randomUUID();
  const outcome: { rejection: PointsSyncRejected | 'user_not_found' | null } = { rejection: null };
  const result = await userRef.transaction((current: Partial<StoredUser> | null) => {
    if (!current) { outcome.rejection = 'user_not_found'; return undefined; }
    const now = Date.now();
    const remaining = pointsSyncCooldown(current.lastPointsSyncAt, now);
    if (remaining > 0) { outcome.rejection = new PointsSyncRejected(remaining); return undefined; }
    const snapshot = { id: snapshotId, points: Number(current.points ?? 0), createdAt: now };
    return {
      ...current,
      lastPointsSyncAt: now,
      pendingPointSnapshots: { ...(current.pendingPointSnapshots ?? {}), [snapshotId]: snapshot },
    };
  }, undefined, false);

  if (!result.committed) {
    if (outcome.rejection === 'user_not_found') throw new Error('user_not_found');
    if (outcome.rejection instanceof PointsSyncRejected) throw outcome.rejection;
    throw new Error('points_sync_conflict');
  }

  const saved = result.snapshot.val() as StoredUser;
  const snapshot = saved.pendingPointSnapshots?.[snapshotId];
  if (!snapshot) throw new Error('points_snapshot_missing');
  await persistPendingPoints(uid, snapshotId, snapshot);
  return { points: snapshot.points, syncedAt: snapshot.createdAt, nextSyncAt: snapshot.createdAt + 24 * 60 * 60_000 };
}

export async function persistPendingPoints(
  uid: string,
  snapshotId: string,
  snapshot: { id: string; points: number; createdAt: number },
): Promise<void> {
  await firebaseDb.ref(`pointSnapshots/${uid}/${snapshotId}`).set(snapshot);
  await firebaseDb.ref(`users/${uid}/pendingPointSnapshots/${snapshotId}`).remove();
}

export async function flushPendingPoints(uid: string): Promise<void> {
  const pending = await firebaseDb.ref(`users/${uid}/pendingPointSnapshots`).once('value');
  const writes: Promise<unknown>[] = [];
  pending.forEach((child) => {
    const value = child.val() as { id: string; points: number; createdAt: number } | null;
    if (child.key && value) writes.push(persistPendingPoints(uid, child.key, value));
    return false;
  });
  await Promise.all(writes);
}
