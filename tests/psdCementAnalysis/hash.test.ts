import assert from 'node:assert/strict';
import test from 'node:test';
import { hashCanonicalRecord, stableJson } from '../../services/domain/psdCementAnalysis';

test('canonical hashing is independent of object key insertion order', async () => {
  const left = { beta: 2, nested: { zeta: 3, alpha: 1 } };
  const right = { nested: { alpha: 1, zeta: 3 }, beta: 2 };

  assert.equal(stableJson(left), stableJson(right));
  assert.equal(await hashCanonicalRecord(left), await hashCanonicalRecord(right));
});
