const textEncoder = new TextEncoder();

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, nested]) => [key, canonicalize(nested)]),
    );
  }

  return value;
};

export const stableJson = (value: unknown): string =>
  JSON.stringify(canonicalize(value));

export const sha256Hex = async (
  value: ArrayBuffer | Uint8Array | string,
): Promise<string> => {
  const bytes = typeof value === 'string'
    ? textEncoder.encode(value)
    : value instanceof Uint8Array
      ? value
      : new Uint8Array(value);

  if (!globalThis.crypto?.subtle) {
    throw new Error('SHA-256 is unavailable in this runtime');
  }

  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
};

export const hashCanonicalRecord = async (value: unknown): Promise<string> =>
  sha256Hex(stableJson(value));
