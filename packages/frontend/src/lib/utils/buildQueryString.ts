/**
 * Build a URL query string from a params object.
 * Omits undefined, null, and empty-string values.
 * Returns an empty string (not '?') when no params have values.
 *
 * @example
 * buildQueryString({ page: 1, limit: 20, search: undefined })
 * // → '?page=1&limit=20'
 */
export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  }
  const result = qs.toString();
  return result ? `?${result}` : '';
}
