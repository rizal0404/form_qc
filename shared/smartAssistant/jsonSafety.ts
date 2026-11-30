/** Bound and snapshot JSON without invoking getters, toJSON, or executable values. */
export function snapshotJson<T>(input: T, maxCharacters = 512_000): T {
  let nodes = 0;
  let textCharacters = 0;
  function visit(value: unknown, depth: number): unknown {
    if (++nodes > 50_000 || depth > 32) throw new Error('Invalid bounded JSON');
    if (typeof value === 'string') {
      textCharacters += value.length;
      if (textCharacters > maxCharacters) throw new Error('JSON exceeds size limit');
      return value;
    }
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value !== 'object') throw new Error('Invalid bounded JSON');
    if (Array.isArray(value)) {
      if (value.length > 50_000 || Reflect.ownKeys(value).length !== value.length + 1) throw new Error('Invalid JSON array');
      return Array.from({ length: value.length }, (_, index) => {
        const field = Object.getOwnPropertyDescriptor(value, String(index));
        if (!field || !('value' in field)) throw new Error('Invalid JSON field');
        return visit(field.value, depth + 1);
      });
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== null && prototype !== Object.prototype) throw new Error('Invalid JSON object');
    return Object.fromEntries(Reflect.ownKeys(value).map(key => {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== 'string' || !field || !('value' in field)) throw new Error('Invalid JSON field');
      return [key, visit(field.value, depth + 1)];
    }));
  }
  const result = visit(input, 0);
  if (JSON.stringify(result).length > maxCharacters) throw new Error('JSON exceeds size limit');
  return result as T;
}

export function canonicalJson(input: unknown): string {
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort);
    if (value !== null && typeof value === 'object') return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, child]) => [key, sort(child)]),
    );
    return value;
  };
  return JSON.stringify(sort(snapshotJson(input)));
}

export function freezeJson<T>(input: T): T {
  if (input !== null && typeof input === 'object') {
    for (const child of Object.values(input)) freezeJson(child);
    Object.freeze(input);
  }
  return input;
}
