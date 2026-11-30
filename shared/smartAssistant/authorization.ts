/**
 * Portable SA-101 authorization contract, not an authentication mechanism.
 * Trusted runtime adapters must verify identity and read fresh database evidence.
 * No JWT/cache role inference or implicit role scope/grant bypass is allowed.
 */

export type SmartAssistantAction = 'use' | 'configure';
export type SmartAssistantGrant = boolean | 'allow' | 'deny';
export type SmartAssistantAccountStatus = 'active' | 'pending' | 'suspended' | 'deactivated';
export type SmartAssistantAuthorizationError =
  | 'UNAUTHENTICATED'
  | 'INVALID_AUTHORIZATION'
  | 'UNVERIFIED_AUTHORIZATION'
  | 'STALE_AUTHORIZATION'
  | 'MANAGER_ONLY'
  | 'ACCOUNT_INACTIVE'
  | 'INVALID_PERMISSIONS'
  | 'PERMISSION_DENIED'
  | 'MISSING_SCOPE'
  | 'EMPTY_SCOPE'
  | 'INVALID_SCOPE'
  | 'CONFLICTING_SCOPE'
  | 'SCOPE_DENIED'
  | 'OWNER_DENIED';

export interface SmartAssistantIdentityEvidence {
  userId: string;
  verified: boolean;
  verifiedAtMs: number;
  expiresAtMs: number;
}

export interface SmartAssistantActiveStatusEvidence {
  authority: 'database';
  subjectId: string;
  status: SmartAssistantAccountStatus;
  verifiedAtMs: number;
}

/** Flat, explicit action grants resolved by a trusted backend, not role defaults. */
export interface SmartAssistantCurrentProfile {
  authority: 'database';
  userId: string;
  role: unknown;
  verifiedAtMs: number;
  permissionVersion: string;
  activeStatus: SmartAssistantActiveStatusEvidence | null;
  effectivePermissions: unknown;
  accessRules: unknown;
}

export interface SmartAssistantAuthorizationInput {
  identity: SmartAssistantIdentityEvidence | null;
  currentProfile: SmartAssistantCurrentProfile | null;
}

/** Explicit policy and clock supplied at every tool/egress/response boundary. */
export interface SmartAssistantAuthorizationFreshness {
  nowMs: number;
  maxAgeMs: number;
}

/** Null means absent dimension, inherited only within an explicit ancestor grant. */
export interface SmartAssistantScope {
  readonly source: 'canonical' | 'legacy';
  readonly plants: readonly string[] | null;
  readonly units: readonly string[] | null;
  readonly subUnits: readonly string[] | null;
  readonly samples: readonly string[] | null;
  readonly categories: readonly string[] | null;
}

/**
 * Full hierarchy must be resolved from a trusted database/catalog, never IDs
 * supplied by the user. Category uses the authority of allowed_categories;
 * adapters must not substitute an unrelated sample/product category.
 */
export interface SmartAssistantResource {
  authority: 'database';
  plantId: string;
  unitId: string;
  subUnitId: string;
  sampleId: string;
  category: string | null;
}

export interface SmartAssistantAuthorization {
  readonly userId: string;
  readonly role: 'manager' | 'admin';
  readonly accountStatus: 'active';
  readonly permissionVersion: string;
  readonly verifiedAtMs: number;
  readonly grants: Readonly<Record<string, SmartAssistantGrant>>;
  readonly scope: SmartAssistantScope;
}

export interface SmartAssistantAuthorizationRequest {
  action: SmartAssistantAction;
  /** Source-specific read capabilities; never inferred from the module grant. */
  requiredSourcePermissions?: readonly string[];
  /** All joined/evidence resources must be checked, not only the selected sample. */
  resources?: readonly SmartAssistantResource[];
  ownerUserId?: string;
}

export type SmartAssistantDenied = { ok: false; code: SmartAssistantAuthorizationError };
export type SmartAssistantScopeResult = SmartAssistantDenied | { ok: true; scope: SmartAssistantScope };
export type SmartAssistantAuthorizationResult =
  | SmartAssistantDenied
  | { ok: true; authorization: SmartAssistantAuthorization };

const own = (value: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value &&
    !/[\u0000-\u001f\u007f]/.test(value) && value !== '*';
}

function deny(code: SmartAssistantAuthorizationError): SmartAssistantDenied {
  return { ok: false, code };
}

type ListResult = SmartAssistantDenied | { ok: true; values: readonly string[] };

function parseList(value: unknown): ListResult {
  if (!Array.isArray(value)) return deny('INVALID_SCOPE');
  if (value.length === 0) return deny('EMPTY_SCOPE');
  if (value.length === 1 && value[0] === '*') return { ok: true, values: Object.freeze(['*']) };
  if (!value.every(identifier)) return deny('INVALID_SCOPE');
  return { ok: true, values: Object.freeze([...new Set(value)].sort()) };
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * A present canonical scope container is authoritative as a whole. An explicit
 * empty/malformed container or dimension cannot fall back to legacy assignments.
 * Legacy aliases are accepted only when both agree, never unioned. Configured
 * dimensions intersect; absent child dimensions inherit the explicit ancestor.
 */
export function normalizeSmartAssistantScope(accessRules: unknown): SmartAssistantScopeResult {
  if (accessRules === null || accessRules === undefined) return deny('MISSING_SCOPE');
  if (!record(accessRules)) return deny('INVALID_SCOPE');
  let canonical: Record<string, unknown> | null = null;
  if (own(accessRules, 'permissions')) {
    if (!record(accessRules.permissions)) return deny('INVALID_SCOPE');
    const module = accessRules.permissions.smart_assistant;
    if (own(accessRules.permissions, 'smart_assistant') && !record(module)) return deny('INVALID_SCOPE');
    if (record(module) && own(module, 'scope')) {
      if (!record(module.scope)) return deny('INVALID_SCOPE');
      canonical = module.scope;
    } else if (own(accessRules.permissions, 'scope')) {
      if (!record(accessRules.permissions.scope)) return deny('INVALID_SCOPE');
      canonical = accessRules.permissions.scope;
    }
  }

  const dimensions = {
    plants: null,
    units: null,
    subUnits: null,
    samples: null,
    categories: null,
  } as { [Key in Exclude<keyof SmartAssistantScope, 'source'>]: readonly string[] | null };
  if (canonical !== null) {
    const names = { plants: 'plants', units: 'units', sub_units: 'subUnits', samples: 'samples', categories: 'categories' } as const;
    if (Object.keys(canonical).some(key => !own(names, key))) return deny('INVALID_SCOPE');
    for (const [jsonKey, key] of Object.entries(names)) {
      if (!own(canonical, jsonKey)) continue;
      const parsed = parseList(canonical[jsonKey]);
      if (!parsed.ok) return parsed;
      dimensions[key] = parsed.values;
    }
  } else {
    let assignedPlants: readonly string[] | null = null;
    for (const key of ['plants', 'allowed_plants']) {
      if (!own(accessRules, key)) continue;
      const parsed = parseList(accessRules[key]);
      if (!parsed.ok) return parsed;
      if (assignedPlants !== null && !sameList(assignedPlants, parsed.values)) return deny('CONFLICTING_SCOPE');
      assignedPlants = parsed.values;
    }
    dimensions.plants = assignedPlants;
  }

  // Legacy categories remain a restriction even when hierarchy is canonical.
  if (own(accessRules, 'allowed_categories')) {
    const parsed = parseList(accessRules.allowed_categories);
    if (!parsed.ok) return parsed;
    if (dimensions.categories !== null && !sameList(dimensions.categories, parsed.values)) return deny('CONFLICTING_SCOPE');
    dimensions.categories = parsed.values;
  }
  if ([dimensions.plants, dimensions.units, dimensions.subUnits, dimensions.samples].every(value => value === null)) {
    return deny(canonical === null ? 'MISSING_SCOPE' : 'EMPTY_SCOPE');
  }
  return { ok: true, scope: Object.freeze({ source: canonical === null ? 'legacy' : 'canonical', ...dimensions }) };
}

function isFresh(verifiedAtMs: unknown, policy: SmartAssistantAuthorizationFreshness): boolean {
  return typeof verifiedAtMs === 'number' && Number.isFinite(verifiedAtMs) &&
    verifiedAtMs <= policy.nowMs && policy.nowMs - verifiedAtMs <= policy.maxAgeMs;
}

/**
 * Normalizes only current, explicitly active database evidence for exact Manager.
 * Both use and configure require a nonempty assigned hierarchy scope in SA-101,
 * matching the approved conservative matrix. Configuration UI is not wired yet.
 */
export function normalizeSmartAssistantAuthorization(
  input: SmartAssistantAuthorizationInput,
  freshness: SmartAssistantAuthorizationFreshness,
): SmartAssistantAuthorizationResult {
  if (!record(freshness) || !Number.isFinite(freshness.nowMs) || !Number.isFinite(freshness.maxAgeMs) || freshness.maxAgeMs < 0) {
    return deny('INVALID_AUTHORIZATION');
  }
  if (!record(input)) return deny('INVALID_AUTHORIZATION');
  const identity = input.identity;
  if (!record(identity) || identity.verified !== true || !identifier(identity.userId) ||
      !Number.isFinite(identity.expiresAtMs) || identity.expiresAtMs <= freshness.nowMs) {
    return deny('UNAUTHENTICATED');
  }
  if (!isFresh(identity.verifiedAtMs, freshness)) return deny('STALE_AUTHORIZATION');
  const profile = input.currentProfile;
  if (!record(profile) || profile.authority !== 'database') return deny('UNVERIFIED_AUTHORIZATION');
  if (profile.userId !== identity.userId || !identifier(profile.permissionVersion)) return deny('INVALID_AUTHORIZATION');
  if (!isFresh(profile.verifiedAtMs, freshness)) return deny('STALE_AUTHORIZATION');
  if (profile.role !== 'manager' && profile.role !== 'admin') return deny('MANAGER_ONLY');
  const activeStatus = profile.activeStatus;
  if (!record(activeStatus) || activeStatus.authority !== 'database' || activeStatus.subjectId !== identity.userId) {
    return deny('UNVERIFIED_AUTHORIZATION');
  }
  if (!isFresh(activeStatus.verifiedAtMs, freshness)) return deny('STALE_AUTHORIZATION');
  if (activeStatus.status !== 'active') return deny('ACCOUNT_INACTIVE');
  if (!record(profile.effectivePermissions)) return deny('INVALID_PERMISSIONS');
  const grants: Record<string, SmartAssistantGrant> = Object.create(null) as Record<string, SmartAssistantGrant>;
  for (const [code, value] of Object.entries(profile.effectivePermissions)) {
    if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(code) ||
        (value !== true && value !== false && value !== 'allow' && value !== 'deny')) {
      return deny('INVALID_PERMISSIONS');
    }
    grants[code] = value;
  }
  const scopeResult = normalizeSmartAssistantScope(profile.accessRules);
  if (!scopeResult.ok) return scopeResult;
  return {
    ok: true,
    authorization: Object.freeze({
      userId: identity.userId,
      role: profile.role,
      accountStatus: 'active',
      permissionVersion: profile.permissionVersion,
      verifiedAtMs: Math.min(identity.verifiedAtMs, profile.verifiedAtMs, activeStatus.verifiedAtMs),
      grants: Object.freeze(grants),
      scope: scopeResult.scope,
    }),
  };
}

function explicitlyGranted(grants: Readonly<Record<string, SmartAssistantGrant>>, code: string): boolean {
  return own(grants, code) && (grants[code] === true || grants[code] === 'allow');
}

function within(values: readonly string[] | null, id: string | null): boolean {
  return values === null || (id !== null && (values.includes('*') || values.includes(id)));
}

export function canAccessSmartAssistantResource(scope: SmartAssistantScope, resource: SmartAssistantResource): boolean {
  // Defensive validation also prevents a handcrafted all-null scope becoming a
  // global grant when a JavaScript/runtime adapter bypasses the normalizer.
  if (!record(scope) || (scope.source !== 'canonical' && scope.source !== 'legacy')) return false;
  const hierarchy = [scope.plants, scope.units, scope.subUnits, scope.samples];
  if (hierarchy.every(value => value === null) ||
      [...hierarchy, scope.categories].some(value => value !== null && !parseList(value).ok)) return false;
  if (!record(resource) || resource.authority !== 'database' ||
      ![resource.plantId, resource.unitId, resource.subUnitId, resource.sampleId].every(identifier) ||
      (resource.category !== null && !identifier(resource.category))) return false;
  return within(scope.plants, resource.plantId) && within(scope.units, resource.unitId) &&
    within(scope.subUnits, resource.subUnitId) && within(scope.samples, resource.sampleId) &&
    within(scope.categories, resource.category);
}

export function filterSmartAssistantResources<Resource extends SmartAssistantResource>(
  scope: SmartAssistantScope,
  resources: readonly Resource[],
): Resource[] {
  if (!Array.isArray(resources)) return [];
  return resources.filter(resource => canAccessSmartAssistantResource(scope, resource));
}

/**
 * Called again with new database evidence at each boundary. This function does
 * not load a profile, authenticate a token, execute SQL, or persist anything.
 */
export function authorizeSmartAssistant(
  input: SmartAssistantAuthorizationInput,
  request: SmartAssistantAuthorizationRequest,
  freshness: SmartAssistantAuthorizationFreshness,
): SmartAssistantAuthorizationResult {
  const normalized = normalizeSmartAssistantAuthorization(input, freshness);
  if (!normalized.ok) return normalized;
  if (!record(request) || (request.action !== 'use' && request.action !== 'configure')) return deny('INVALID_AUTHORIZATION');
  const { authorization } = normalized;
  if (!explicitlyGranted(authorization.grants, `smart_assistant.${request.action}`)) return deny('PERMISSION_DENIED');
  if (own(request, 'ownerUserId') && request.ownerUserId !== authorization.userId) return deny('OWNER_DENIED');
  if (own(request, 'requiredSourcePermissions')) {
    if (!Array.isArray(request.requiredSourcePermissions) || request.requiredSourcePermissions.length === 0 ||
        request.requiredSourcePermissions.some(code => !identifier(code) || code.startsWith('smart_assistant.') || !explicitlyGranted(authorization.grants, code))) {
      return deny('PERMISSION_DENIED');
    }
  }
  if (own(request, 'resources') && (!Array.isArray(request.resources) ||
      request.resources.some(resource => !canAccessSmartAssistantResource(authorization.scope, resource)))) {
    return deny('SCOPE_DENIED');
  }
  return normalized;
}
