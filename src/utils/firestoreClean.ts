/**
 * Clean Firestore payload utilities.
 *
 * Strictly omits keys whose value is `undefined` (Firestore rejects `undefined`
 * with `Unsupported field value: undefined`) without masking `null`, invalid
 * types, `NaN`, `Date`, `Timestamp`, `FieldValue` (`serverTimestamp()`,
 * `deleteField()`, etc.), or custom class instances.
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function omitUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => omitUndefined(item)) as unknown as T;
  }

  if (isPlainObject(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      cleaned[key] = omitUndefined(entry);
    }
    return cleaned as T;
  }

  // Preserves primitives, null, Date, Timestamp, FieldValue, DocumentReference, etc.
  return value;
}

/**
 * Validates an optional finite non-negative number (e.g. prices, deposits, areas).
 * Returns `undefined` if empty/null/undefined so `omitUndefined` omits the field.
 * Throws a clear French validation error on NaN, Infinity, or negative numbers.
 */
export function parseOptionalNonNegativeNumber(
  raw: unknown,
  fieldLabel: string
): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'string' && raw.trim() === '') return undefined;
  const n = typeof raw === 'number' ? raw : Number(typeof raw === 'string' ? raw.trim() : raw);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`La valeur de "${fieldLabel}" doit être un nombre positif valide.`);
  }
  return n;
}
