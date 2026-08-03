import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserProfile } from '../../types';
import { PermissionService } from '../../services/permissions';

const profile = (
  role: UserProfile['role'],
  cementEvaluation?: boolean,
): UserProfile => ({
  id: `${role}-user`,
  full_name: role,
  role,
  access_rules: cementEvaluation === undefined
    ? {}
    : {
        permissions: {
          analysis: { cement_evaluation: cementEvaluation },
        },
      },
});

test('cement evaluation is rollout-gated while legacy analysis defaults remain stable', () => {
  assert.equal(
    new PermissionService(profile('analyst')).canAccessAnalysis('cement_evaluation'),
    false,
  );
  assert.equal(
    new PermissionService(profile('analyst', true)).canAccessAnalysis('cement_evaluation'),
    true,
  );
  assert.equal(
    new PermissionService(profile('manager', false)).canAccessAnalysis('cement_evaluation'),
    false,
  );
  assert.equal(
    new PermissionService(profile('admin')).canAccessAnalysis('cement_evaluation'),
    true,
  );
  assert.equal(
    new PermissionService(profile('analyst')).canAccessAnalysis('trends'),
    true,
  );
});
