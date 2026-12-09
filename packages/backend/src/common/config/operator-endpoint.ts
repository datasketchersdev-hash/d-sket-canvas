/** Read an explicitly configured endpoint without relying on SDK defaults. */
export function operatorEndpoint(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password || url.search || url.hash) {
      return undefined;
    }
    return value.replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

/** Do not forward user material or credentials to a redirected endpoint. */
export const operatorFetch: typeof fetch = (input, init) =>
  fetch(input, { ...init, redirect: 'error' });
