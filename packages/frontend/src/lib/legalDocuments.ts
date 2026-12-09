export type LegalDocumentKind = 'terms' | 'privacy';

export function getLegalDocumentUrl(kind: LegalDocumentKind): string | undefined {
  const configuredUrl = kind === 'terms'
    ? import.meta.env.VITE_CANVAS_TERMS_URL
    : import.meta.env.VITE_CANVAS_PRIVACY_URL;
  if (!configuredUrl?.trim()) return undefined;

  try {
    const url = new URL(configuredUrl.trim());
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {
    // A misconfigured URL must not appear as a legal document link.
  }
  return undefined;
}
