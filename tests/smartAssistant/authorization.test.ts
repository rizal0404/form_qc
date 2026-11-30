import assert from 'node:assert/strict';
import test from 'node:test';
import {
  authorizeSmartAssistant,
  canAccessSmartAssistantResource,
  filterSmartAssistantResources,
  normalizeSmartAssistantAuthorization,
  normalizeSmartAssistantScope,
  type SmartAssistantAuthorizationInput,
  type SmartAssistantAuthorizationRequest,
  type SmartAssistantResource,
  type SmartAssistantScope,
} from '../../shared/smartAssistant/authorization.ts';

const NOW = 1_800_000_000_000;
const FRESHNESS = { nowMs: NOW, maxAgeMs: 1000 };

function currentInput(): SmartAssistantAuthorizationInput {
  return {
    identity: { userId: 'manager-1', verified: true, verifiedAtMs: NOW, expiresAtMs: NOW + 60_000 },
    currentProfile: {
      authority: 'database',
      userId: 'manager-1',
      role: 'manager',
      verifiedAtMs: NOW,
      permissionVersion: 'v1',
      activeStatus: { authority: 'database', subjectId: 'manager-1', status: 'active', verifiedAtMs: NOW },
      effectivePermissions: { 'smart_assistant.use': true, 'smart_assistant.configure': false, 'qc.read': 'allow' },
      accessRules: { permissions: { scope: { plants: ['plant-1'] } } },
    },
  };
}

function resource(overrides: Partial<SmartAssistantResource> = {}): SmartAssistantResource {
  return {
    authority: 'database', plantId: 'plant-1', unitId: 'unit-1', subUnitId: 'sub-1', sampleId: 'sample-1',
    category: 'Physics', ...overrides,
  };
}

function scope(accessRules: unknown): SmartAssistantScope {
  const normalized = normalizeSmartAssistantScope(accessRules);
  if (!normalized.ok) assert.fail(`Scope fixture rejected: ${normalized.code}`);
  return normalized.scope;
}

function authorization(input = currentInput(), request: SmartAssistantAuthorizationRequest = { action: 'use' }) {
  return authorizeSmartAssistant(input, request, FRESHNESS);
}

test('canonical scope is authoritative and cannot union legacy grants', () => {
  const assigned = scope({ permissions: { scope: { plants: ['plant-1', 'plant-1'] } }, plants: ['plant-2'], allowed_plants: ['*'] });
  assert.equal(assigned.source, 'canonical');
  assert.deepEqual(assigned.plants, ['plant-1']);
  assert.equal(canAccessSmartAssistantResource(assigned, resource()), true);
  assert.equal(canAccessSmartAssistantResource(assigned, resource({ plantId: 'plant-2' })), false);

  const unitOnly = scope({ permissions: { scope: { units: ['unit-1'] } }, plants: ['*'] });
  assert.equal(unitOnly.plants, null);
  assert.equal(canAccessSmartAssistantResource(unitOnly, resource()), true);
  assert.equal(canAccessSmartAssistantResource(unitOnly, resource({ unitId: 'unit-2' })), false);
});
test('explicit assistant scope preserves general scope and never falls back from malformed assignment', () => {
  const general = { plants: ['*'], units: [], sub_units: [] };
  const rules = { permissions: { scope: general, smart_assistant: { use: true, scope: { plants: ['plant-1'] } } } };
  const assigned = scope(rules);
  assert.equal(canAccessSmartAssistantResource(assigned,resource()),true);
  assert.equal(canAccessSmartAssistantResource(assigned,resource({plantId:'plant-2'})),false);
  assert.deepEqual(rules.permissions.scope,general);
  for (const moduleScope of [{}, {plants:[]}, null, []]) {
    assert.equal(normalizeSmartAssistantScope({permissions:{scope:{plants:['*']},smart_assistant:{scope:moduleScope}}}).ok,false);
  }
});

test('legacy aliases normalize only when canonical scope is absent and unambiguous', () => {
  const legacy = scope({ permissions: {}, plants: ['plant-2', 'plant-1'], allowed_plants: ['plant-1', 'plant-2', 'plant-1'] });
  assert.equal(legacy.source, 'legacy');
  assert.deepEqual(legacy.plants, ['plant-1', 'plant-2']);
  assert.equal(canAccessSmartAssistantResource(scope({ allowed_plants: ['plant-1'] }), resource()), true);
  assert.deepEqual(normalizeSmartAssistantScope({ plants: ['plant-1'], allowed_plants: ['plant-2'] }), { ok: false, code: 'CONFLICTING_SCOPE' });
  assert.deepEqual(normalizeSmartAssistantScope({ plants: [], allowed_plants: ['plant-1'] }), { ok: false, code: 'EMPTY_SCOPE' });
  assert.deepEqual(normalizeSmartAssistantScope({ plants: 'plant-1', allowed_plants: ['*'] }), { ok: false, code: 'INVALID_SCOPE' });
});

test('absent, empty, malformed canonical scope never falls back or grants global access', async t => {
  const fixtures: [string, unknown, string][] = [
    ['absent rules', undefined, 'MISSING_SCOPE'],
    ['null rules', null, 'MISSING_SCOPE'],
    ['no assignment', {}, 'MISSING_SCOPE'],
    ['array rules', [], 'INVALID_SCOPE'],
    ['invalid permissions', { permissions: null, plants: ['*'] }, 'INVALID_SCOPE'],
    ['empty scope container', { permissions: { scope: {} }, plants: ['*'] }, 'EMPTY_SCOPE'],
    ['undefined scope key', { permissions: { scope: undefined }, plants: ['*'] }, 'INVALID_SCOPE'],
    ['null scope', { permissions: { scope: null }, plants: ['*'] }, 'INVALID_SCOPE'],
    ['array scope', { permissions: { scope: [] }, plants: ['*'] }, 'INVALID_SCOPE'],
    ['empty canonical plant', { permissions: { scope: { plants: [] } }, allowed_plants: ['*'] }, 'EMPTY_SCOPE'],
    ['empty child', { permissions: { scope: { plants: ['plant-1'], units: [] } } }, 'EMPTY_SCOPE'],
    ['malformed child', { permissions: { scope: { plants: ['plant-1'], sub_units: null } } }, 'INVALID_SCOPE'],
    ['wrong field name', { permissions: { scope: { plantIds: ['plant-1'] } } }, 'INVALID_SCOPE'],
    ['blank id', { plants: [''] }, 'INVALID_SCOPE'],
    ['padded id', { plants: [' plant-1 '] }, 'INVALID_SCOPE'],
    ['mixed id types', { plants: ['plant-1', 1] }, 'INVALID_SCOPE'],
    ['category only does not grant hierarchy', { allowed_categories: ['Physics'] }, 'MISSING_SCOPE'],
  ];
  for (const [name, rules, code] of fixtures) {
    await t.test(name, () => assert.deepEqual(normalizeSmartAssistantScope(rules), { ok: false, code }));
  }
});

test('all configured ancestor and descendant dimensions intersect before filtering', () => {
  const restricted = scope({ permissions: { scope: {
    plants: ['plant-1'], units: ['unit-1'], sub_units: ['sub-1'], samples: ['sample-1'],
  } } });
  const permitted = resource();
  const outside = [
    resource({ plantId: 'plant-2' }), resource({ unitId: 'unit-2' }),
    resource({ subUnitId: 'sub-2' }), resource({ sampleId: 'sample-2' }),
  ];
  assert.deepEqual(filterSmartAssistantResources(restricted, [permitted, ...outside]), [permitted]);

  // A selected child cannot override a mismatched assigned parent by union.
  const conflicting = scope({ permissions: { scope: { plants: ['plant-2'], samples: ['sample-1'] } } });
  assert.equal(canAccessSmartAssistantResource(conflicting, permitted), false);
  assert.equal(canAccessSmartAssistantResource(scope({ permissions: { scope: { sub_units: ['sub-1'] } } }), resource()), true);
  assert.equal(canAccessSmartAssistantResource(scope({ permissions: { scope: { samples: ['sample-1'] } } }), resource({ sampleId: 'sample-2' })), false);
});

test('explicit wildcard grants only its dimension and cannot hide other restrictions', () => {
  const allPlants = scope({ plants: ['*'] });
  assert.equal(canAccessSmartAssistantResource(allPlants, resource({ plantId: 'plant-9', unitId: 'unit-9' })), true);
  const oneUnit = scope({ permissions: { scope: { plants: ['*'], units: ['unit-1'] } } });
  assert.equal(canAccessSmartAssistantResource(oneUnit, resource({ unitId: 'unit-2' })), false);
  assert.deepEqual(normalizeSmartAssistantScope({ plants: ['*', 'plant-1'] }), { ok: false, code: 'INVALID_SCOPE' });
  assert.deepEqual(normalizeSmartAssistantScope({ plants: ['*', '*'] }), { ok: false, code: 'INVALID_SCOPE' });
});

test('resource evaluator cannot treat handcrafted missing or malformed dimensions as global', () => {
  const assigned = scope({ plants: ['plant-1'] });
  for (const unsafeScope of [
    null, {}, { ...assigned, plants: null }, { ...assigned, plants: [] },
    { ...assigned, units: undefined }, { ...assigned, categories: 'Physics' },
  ]) {
    assert.equal(canAccessSmartAssistantResource(unsafeScope as SmartAssistantScope, resource()), false);
  }
});

test('category constraints survive canonical hierarchy and missing category fails closed', () => {
  const physics = scope({ permissions: { scope: { plants: ['plant-1'] } }, allowed_categories: ['Physics'] });
  assert.equal(canAccessSmartAssistantResource(physics, resource()), true);
  assert.equal(canAccessSmartAssistantResource(physics, resource({ category: 'XRF' })), false);
  assert.equal(canAccessSmartAssistantResource(physics, resource({ category: null })), false);
  assert.deepEqual(normalizeSmartAssistantScope({ plants: ['plant-1'], allowed_categories: [] }), { ok: false, code: 'EMPTY_SCOPE' });
  assert.deepEqual(normalizeSmartAssistantScope({ permissions: { scope: { plants: ['plant-1'], categories: ['Physics'] } }, allowed_categories: ['XRF'] }), { ok: false, code: 'CONFLICTING_SCOPE' });
  const wildcard = scope({ permissions: { scope: { plants: ['plant-1'], categories: ['*'] } } });
  assert.equal(canAccessSmartAssistantResource(wildcard, resource({ category: 'XRF' })), true);
  assert.equal(canAccessSmartAssistantResource(wildcard, resource({ category: null })), false);
});

test('only Manager or Admin can use or configure with explicit grants and scope', async t => {
  for (const role of ['operator', 'analyst', 'guest', 'viewer', 'Manager', null, undefined]) {
    await t.test(String(role), () => {
      const input = currentInput();
      input.currentProfile!.role = role;
      input.currentProfile!.effectivePermissions = { 'smart_assistant.use': true, 'smart_assistant.configure': true, 'qc.read': true };
      input.currentProfile!.accessRules = { plants: ['*'] };
      assert.deepEqual(authorization(input), { ok: false, code: 'MANAGER_ONLY' });
      assert.deepEqual(authorization(input, { action: 'configure' }), { ok: false, code: 'MANAGER_ONLY' });
    });
  }
  assert.equal(authorization().ok, true);
  const admin = currentInput(); admin.currentProfile!.role = 'admin';
  assert.equal(authorization(admin).ok,true);
  assert.equal(normalizeSmartAssistantAuthorization(admin,FRESHNESS).ok,true);
  admin.currentProfile!.effectivePermissions = {};
  assert.deepEqual(authorization(admin),{ok:false,code:'PERMISSION_DENIED'});
});

test('verified identity, fresh database profile, and separate explicit active status are required', async t => {
  const cases: [string, (input: SmartAssistantAuthorizationInput) => void, string][] = [
    ['no identity', input => { input.identity = null; }, 'UNAUTHENTICATED'],
    ['unverified identity', input => { input.identity!.verified = false; }, 'UNAUTHENTICATED'],
    ['expired identity', input => { input.identity!.expiresAtMs = NOW; }, 'UNAUTHENTICATED'],
    ['identity/profile mismatch', input => { input.currentProfile!.userId = 'manager-2'; }, 'INVALID_AUTHORIZATION'],
    ['no profile', input => { input.currentProfile = null; }, 'UNVERIFIED_AUTHORIZATION'],
    ['JWT profile', input => { (input.currentProfile as any).authority = 'jwt'; }, 'UNVERIFIED_AUTHORIZATION'],
    ['cached profile', input => { (input.currentProfile as any).authority = 'cache'; }, 'UNVERIFIED_AUTHORIZATION'],
    ['missing status evidence', input => { input.currentProfile!.activeStatus = null; }, 'UNVERIFIED_AUTHORIZATION'],
    ['JWT status', input => { (input.currentProfile!.activeStatus as any).authority = 'jwt'; }, 'UNVERIFIED_AUTHORIZATION'],
    ['status belongs to another actor', input => { input.currentProfile!.activeStatus!.subjectId = 'manager-2'; }, 'UNVERIFIED_AUTHORIZATION'],
    ['missing authorization version', input => { input.currentProfile!.permissionVersion = ''; }, 'INVALID_AUTHORIZATION'],
    ['stale identity verification', input => { input.identity!.verifiedAtMs = NOW - 1001; }, 'STALE_AUTHORIZATION'],
    ['stale role/scope', input => { input.currentProfile!.verifiedAtMs = NOW - 1001; }, 'STALE_AUTHORIZATION'],
    ['stale active status', input => { input.currentProfile!.activeStatus!.verifiedAtMs = NOW - 1001; }, 'STALE_AUTHORIZATION'],
    ['future verification', input => { input.currentProfile!.verifiedAtMs = NOW + 1; }, 'STALE_AUTHORIZATION'],
  ];
  for (const [name, mutate, code] of cases) {
    await t.test(name, () => {
      const input = currentInput();
      mutate(input);
      assert.deepEqual(authorization(input), { ok: false, code });
    });
  }
  for (const status of ['pending', 'suspended', 'deactivated', 'ACTIVE', undefined, null]) {
    const input = currentInput();
    (input.currentProfile!.activeStatus as any).status = status;
    assert.deepEqual(authorization(input), { ok: false, code: 'ACCOUNT_INACTIVE' });
  }
});

test('module action and source read grants are explicit, independent, and default deny', () => {
  assert.deepEqual(authorization(currentInput(), { action: 'configure' }), { ok: false, code: 'PERMISSION_DENIED' });
  const input = currentInput();
  input.currentProfile!.effectivePermissions = {};
  assert.deepEqual(authorization(input), { ok: false, code: 'PERMISSION_DENIED' });
  input.currentProfile!.effectivePermissions = { 'smart_assistant.use': 'deny', 'smart_assistant.configure': 'allow' };
  assert.deepEqual(authorization(input), { ok: false, code: 'PERMISSION_DENIED' });
  assert.equal(authorization(input, { action: 'configure' }).ok, true);
  input.currentProfile!.effectivePermissions = { 'smart_assistant.use': true, 'qc.read': false };
  assert.deepEqual(authorization(input, { action: 'use', requiredSourcePermissions: ['qc.read'] }), { ok: false, code: 'PERMISSION_DENIED' });
  assert.deepEqual(authorization(input, { action: 'use', requiredSourcePermissions: ['reports.read'] }), { ok: false, code: 'PERMISSION_DENIED' });
  assert.equal(authorization(currentInput(), { action: 'use', requiredSourcePermissions: ['qc.read'] }).ok, true);
  assert.deepEqual(authorization(currentInput(), { action: 'use', requiredSourcePermissions: [] }), { ok: false, code: 'PERMISSION_DENIED' });
  assert.deepEqual(authorization(currentInput(), { action: 'use', requiredSourcePermissions: ['smart_assistant.use'] }), { ok: false, code: 'PERMISSION_DENIED' });
  for (const permissions of [[], null, { 'smart_assistant.use': 'full' }, { '*': true }, { 'smart_assistant.use': 1 }]) {
    input.currentProfile!.effectivePermissions = permissions;
    assert.deepEqual(authorization(input), { ok: false, code: 'INVALID_PERMISSIONS' });
  }
});

test('SA-101 configure also requires explicit nonempty scope under the conservative matrix', () => {
  const input = currentInput();
  input.currentProfile!.effectivePermissions = { 'smart_assistant.configure': true };
  input.currentProfile!.accessRules = {};
  assert.deepEqual(authorization(input, { action: 'configure' }), { ok: false, code: 'MISSING_SCOPE' });
  input.currentProfile!.accessRules = { plants: ['plant-1'] };
  assert.equal(authorization(input, { action: 'configure' }).ok, true);
});

test('all joined resources and owner must be authorized, including evidence and history', () => {
  assert.equal(authorization(currentInput(), { action: 'use', ownerUserId: 'manager-1', requiredSourcePermissions: ['qc.read'], resources: [resource()] }).ok, true);
  assert.deepEqual(authorization(currentInput(), { action: 'use', ownerUserId: 'manager-2' }), { ok: false, code: 'OWNER_DENIED' });
  assert.deepEqual(authorization(currentInput(), { action: 'use', resources: [resource(), resource({ sampleId: 'feeder-2', plantId: 'plant-2' })] }), { ok: false, code: 'SCOPE_DENIED' });
  for (const malformed of [resource({ authority: 'client' as any }), resource({ plantId: '' }), resource({ unitId: '' }), resource({ subUnitId: '' }), resource({ sampleId: '' }), resource({ category: '' })]) {
    assert.deepEqual(authorization(currentInput(), { action: 'use', resources: [malformed] }), { ok: false, code: 'SCOPE_DENIED' });
  }
});

test('reauthorization rejects changed role, active status, scope, and stale boundary snapshots', () => {
  const initial = currentInput();
  const request = { action: 'use' as const, resources: [resource()] };
  assert.equal(authorization(initial, request).ok, true);
  const revokedRole = currentInput();
  revokedRole.currentProfile!.role = 'analyst';
  assert.deepEqual(authorization(revokedRole, request), { ok: false, code: 'MANAGER_ONLY' });
  const suspended = currentInput();
  suspended.currentProfile!.activeStatus!.status = 'suspended';
  assert.deepEqual(authorization(suspended, request), { ok: false, code: 'ACCOUNT_INACTIVE' });
  const changedScope = currentInput();
  changedScope.currentProfile!.permissionVersion = 'v2';
  changedScope.currentProfile!.accessRules = { permissions: { scope: { plants: ['plant-2'] } } };
  assert.deepEqual(authorization(changedScope, request), { ok: false, code: 'SCOPE_DENIED' });
  assert.deepEqual(authorizeSmartAssistant(initial, request, { nowMs: NOW + 1001, maxAgeMs: 1000 }), { ok: false, code: 'STALE_AUTHORIZATION' });
  assert.equal(authorization(initial, request).ok, true, 'normalizer has no cross-request cache');
});

test('normalization copies and freezes authorization rather than retaining mutable inputs', () => {
  const input = currentInput();
  const result = normalizeSmartAssistantAuthorization(input, FRESHNESS);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  (input.currentProfile!.accessRules as any).permissions.scope.plants.push('plant-2');
  (input.currentProfile!.effectivePermissions as any)['qc.read'] = false;
  assert.deepEqual(result.authorization.scope.plants, ['plant-1']);
  assert.equal(result.authorization.grants['qc.read'], 'allow');
  assert.equal(Object.isFrozen(result.authorization), true);
  assert.equal(Object.isFrozen(result.authorization.scope), true);
  assert.equal(Object.isFrozen(result.authorization.scope.plants), true);
  assert.equal(Object.isFrozen(result.authorization.grants), true);
});

test('invalid freshness policies fail closed instead of accepting arbitrary cached evidence', () => {
  for (const policy of [{ nowMs: NOW, maxAgeMs: -1 }, { nowMs: NaN, maxAgeMs: 1000 }, { nowMs: NOW, maxAgeMs: Infinity }]) {
    assert.deepEqual(normalizeSmartAssistantAuthorization(currentInput(), policy), { ok: false, code: 'INVALID_AUTHORIZATION' });
  }
  const input = currentInput();
  input.currentProfile!.verifiedAtMs = NOW - 1000;
  assert.equal(authorization(input).ok, true, 'freshness window is inclusive');
});
