/**
 * Shared client IP extraction utilities (#848)
 *
 * Used by RateLimitGuard and CustomThrottlerGuard so that proxy header
 * parsing and IPv6 normalisation are consistent across all rate-limiting paths.
 */

/**
 * Minimal request shape required for IP extraction.
 * Accepts both Express Request and the raw Record NestJS throttler passes.
 */
export interface IpExtractable {
  headers: Record<string, string | string[] | undefined>;
  ip?: string | undefined;
  socket?: { remoteAddress?: string | undefined } | undefined;
}

/**
 * Normalize an IP address string (#330)
 *
 * - Strips IPv4-mapped IPv6 prefix (::ffff:1.2.3.4 → 1.2.3.4)
 * - Maps IPv6 loopback (::1) to 127.0.0.1 for consistent treatment
 */
export function normalizeIp(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('::ffff:')) return trimmed.slice(7);
  if (trimmed === '::1') return '127.0.0.1';
  return trimmed;
}

/**
 * Extract the real client IP from an incoming request (#848)
 *
 * Priority: x-forwarded-for (leftmost) → x-real-ip → socket remote address.
 * All values are normalised to strip IPv4-mapped IPv6 prefixes.
 */
export function getClientIp(req: IpExtractable): string {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    const raw = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    return normalizeIp((raw ?? '').split(',')[0] ?? 'unknown');
  }

  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    const raw = Array.isArray(realIp) ? realIp[0] : realIp;
    if (!raw) return 'unknown';
    return normalizeIp(raw);
  }

  const fallback = req.ip ?? req.socket?.remoteAddress ?? 'unknown';
  return normalizeIp(fallback);
}
