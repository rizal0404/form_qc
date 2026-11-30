import type { SmartAssistantAuthorizationError } from './authorization.ts';
import type { SmartAssistantError, SmartAssistantErrorCode } from './contracts.ts';
import type { ProviderContractError } from './providers.ts';

const AUTHORIZATION_WIRE_CODES: Readonly<Record<SmartAssistantAuthorizationError, SmartAssistantErrorCode>> = Object.freeze({
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  INVALID_AUTHORIZATION: 'PERMISSION_DENIED',
  UNVERIFIED_AUTHORIZATION: 'STATUS_UNVERIFIED',
  STALE_AUTHORIZATION: 'STATUS_UNVERIFIED',
  MANAGER_ONLY: 'MANAGER_ONLY',
  ACCOUNT_INACTIVE: 'ACCOUNT_INACTIVE',
  INVALID_PERMISSIONS: 'PERMISSION_DENIED',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  MISSING_SCOPE: 'SCOPE_DENIED',
  EMPTY_SCOPE: 'SCOPE_DENIED',
  INVALID_SCOPE: 'SCOPE_DENIED',
  CONFLICTING_SCOPE: 'SCOPE_DENIED',
  SCOPE_DENIED: 'SCOPE_DENIED',
  OWNER_DENIED: 'SCOPE_DENIED',
});

/** Wire errors do not reveal another user's ownership or raw authorization rows. */
export function toPublicAuthorizationError(code: SmartAssistantAuthorizationError): SmartAssistantError {
  const wireCode = Object.prototype.hasOwnProperty.call(AUTHORIZATION_WIRE_CODES, code)
    ? AUTHORIZATION_WIRE_CODES[code] : 'PERMISSION_DENIED';
  return {
    code: wireCode,
    message: wireCode === 'MANAGER_ONLY' ? 'Smart Assistant hanya untuk Manager atau Admin.'
      : wireCode === 'STATUS_UNVERIFIED' ? 'Hak akses perlu diverifikasi kembali.'
        : wireCode === 'ACCOUNT_INACTIVE' ? 'Akun tidak aktif.'
          : wireCode === 'UNAUTHENTICATED' ? 'Sesi perlu diverifikasi kembali.'
            : 'Akses Smart Assistant tidak diizinkan.',
    retryable: code === 'STALE_AUTHORIZATION',
  };
}

export function toPublicProviderContractError(error: Pick<ProviderContractError, 'code'>): SmartAssistantError {
  const code: SmartAssistantErrorCode = error.code === 'UNSUPPORTED_MODEL' ? 'UNSUPPORTED_MODEL'
    : error.code === 'UNSUPPORTED_PROVIDER' ? 'INVALID_QUERY' : 'PROVIDER_NOT_CONFIGURED';
  return {
    code,
    message: code === 'UNSUPPORTED_MODEL' || code === 'INVALID_QUERY'
      ? 'Provider atau model belum tersedia dalam konfigurasi yang disetujui.'
      : 'Provider belum dikonfigurasi untuk Smart Assistant.',
    retryable: false,
  };
}
