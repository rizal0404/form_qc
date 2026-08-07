import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserProfile } from '../../types';
import { PermissionService } from '../../services/permissions';

const profile = (
  role: UserProfile['role'],
  psdAnalysis?: boolean,
): UserProfile => ({
  id: `${role}-psd-user`,
  full_name: role,
  role,
  access_rules: psdAnalysis === undefined
    ? {}
    : { permissions: { analysis: { psd_analysis: psdAnalysis } } },
});

test('PSD Analysis is default-off for non-admin and explicit permission remains authoritative', () => {
  assert.equal(new PermissionService(profile('analyst')).canAccessAnalysis('psd_analysis'), false);
  assert.equal(new PermissionService(profile('analyst', true)).canAccessAnalysis('psd_analysis'), true);
  assert.equal(new PermissionService(profile('manager', false)).canAccessAnalysis('psd_analysis'), false);
  assert.equal(new PermissionService(profile('admin')).canAccessAnalysis('psd_analysis'), true);
  assert.equal(new PermissionService(profile('analyst')).canAccessAnalysis('trends'), true);
});
