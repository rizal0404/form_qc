import assert from 'node:assert/strict';
import test from 'node:test';
import { SMART_ASSISTANT_ERROR_CODES } from '../../shared/smartAssistant/contracts.ts';
import { toPublicAuthorizationError, toPublicProviderContractError } from '../../shared/smartAssistant/errors.ts';
import type { SmartAssistantAuthorizationError } from '../../shared/smartAssistant/authorization.ts';

test('all internal authorization denials map to allowed public wire codes', () => {
  const codes: SmartAssistantAuthorizationError[] = [
    'UNAUTHENTICATED', 'INVALID_AUTHORIZATION', 'UNVERIFIED_AUTHORIZATION', 'STALE_AUTHORIZATION',
    'MANAGER_ONLY', 'ACCOUNT_INACTIVE', 'INVALID_PERMISSIONS', 'PERMISSION_DENIED',
    'MISSING_SCOPE', 'EMPTY_SCOPE', 'INVALID_SCOPE', 'CONFLICTING_SCOPE', 'SCOPE_DENIED', 'OWNER_DENIED',
  ];
  for (const code of codes) {
    const error = toPublicAuthorizationError(code);
    assert.ok(SMART_ASSISTANT_ERROR_CODES.includes(error.code));
    assert.equal(error.retryable, code === 'STALE_AUTHORIZATION');
  }
  assert.deepEqual(toPublicAuthorizationError('OWNER_DENIED'), toPublicAuthorizationError('SCOPE_DENIED'));
});

test('provider contract errors are normalized without exposing catalog details', () => {
  for (const code of ['UNSUPPORTED_MODEL', 'UNSUPPORTED_PROVIDER', 'INVALID_MODEL_CATALOG', 'PROVIDER_NOT_CONFIGURED'] as const) {
    const error = toPublicProviderContractError({ code });
    assert.ok(SMART_ASSISTANT_ERROR_CODES.includes(error.code));
    assert.equal(error.retryable, false);
  }
});
