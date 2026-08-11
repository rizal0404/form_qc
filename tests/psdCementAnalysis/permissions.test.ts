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

test('PSD Data Entry role gate permits only admin and manager', () => {
  const allowedRoles: UserProfile['role'][] = ['admin', 'manager'];

  assert.equal(new PermissionService(profile('admin')).hasAnyRole(allowedRoles), true);
  assert.equal(new PermissionService(profile('manager')).hasAnyRole(allowedRoles), true);
  assert.equal(new PermissionService(profile('operator')).hasAnyRole(allowedRoles), false);
  assert.equal(new PermissionService(profile('analyst')).hasAnyRole(allowedRoles), false);
  assert.equal(new PermissionService(null).hasAnyRole(allowedRoles), false);
});
