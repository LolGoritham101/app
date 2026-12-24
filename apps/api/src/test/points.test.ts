import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pointsSyncCooldown } from '../pointSyncRules';

test('points snapshot is available initially and reopens exactly after 24 hours', () => {
  const now = 2_000_000_000_000;
  assert.equal(pointsSyncCooldown(null, now), 0);
  assert.equal(pointsSyncCooldown(now - 24 * 60 * 60_000 + 1, now), 1);
  assert.equal(pointsSyncCooldown(now - 24 * 60 * 60_000, now), 0);
});
