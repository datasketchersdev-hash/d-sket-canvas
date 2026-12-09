/**
 * SSRF Protection Utilities
 *
 * Shared helpers that guard outbound HTTP requests against Server-Side Request
 * Forgery (SSRF) attacks.  Previously duplicated in CanvasService; extracted
 * here so every module that makes user-supplied URL fetches can reuse the same
 * protection without copy-paste drift.
 *
 * Usage:
 *   import { assertSafeUrl, safeFetch } from '../../common/utils/ssrf.utils';
 *
 *   await assertSafeUrl(rawUrl);               // throws BusinessException on violation
 *   const res = await safeFetch(rawUrl, 5000); // validates + fetches with timeout
 */

import { lookup as dnsLookup } from 'dns/promises';
import { BadRequestException } from '@nestjs/common';
import { BusinessException, ErrorCode } from '../errors';

// ---------------------------------------------------------------------------
// Private-range constants (module-level — evaluated once)
// ---------------------------------------------------------------------------

const BLOCKED_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'kubernetes.default.svc',
  'metadata.aws.internal',
]);

const PRIVATE_RANGES: RegExp[] = [
  /^10\.\d+\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^127\.\d+\.\d+\.\d+$/,
  /^169\.254\.\d+\.\d+$/, // link-local / AWS IMDS
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i, // IPv6 unique-local
  /^fd[0-9a-f]{2}:/i, // IPv6 unique-local
];

// ---------------------------------------------------------------------------
// assertNotPrivateHost
// ---------------------------------------------------------------------------

/**
 * Resolve `hostname` via DNS and throw `BusinessException` if any resolved
 * address falls inside a private / loopback / link-local range.
 *
 * Also blocks well-known cloud metadata hostnames before DNS resolution to
 * prevent DNS-rebinding attacks (#959).
 */
export async function assertNotPrivateHost(hostname: string): Promise<void> {
  const lowerHost = hostname.toLowerCase();

  if (BLOCKED_HOSTNAMES.has(lowerHost) || lowerHost.endsWith('.internal')) {
    throw new BusinessException(
      ErrorCode.HOST_PRIVATE_NETWORK,
      'Requests to cloud metadata endpoints are not allowed',
    );
  }

  let addresses: string[];
  try {
    const result = await dnsLookup(hostname, { all: true });
    // Guard against unexpected non-array result from dns.lookup (#360 #364)
    if (!Array.isArray(result)) {
      throw new BusinessException(ErrorCode.HOST_UNRESOLVABLE, 'Cannot resolve hostname');
    }
    addresses = result.map((r: { address: string }) => r.address);
  } catch (err) {
    if (err instanceof BusinessException) throw err;
    throw new BusinessException(ErrorCode.HOST_UNRESOLVABLE, 'Cannot resolve hostname');
  }

  for (const addr of addresses) {
    if (PRIVATE_RANGES.some(re => re.test(addr))) {
      throw new BusinessException(
        ErrorCode.HOST_PRIVATE_NETWORK,
        'Requests to private network addresses are not allowed',
      );
    }
  }
}

// ---------------------------------------------------------------------------
// assertSafeUrl
// ---------------------------------------------------------------------------

/**
 * Validate that `rawUrl` is:
 *   1. A syntactically valid URL
 *   2. Using http or https scheme only
 *   3. Resolving to a public (non-private) host
 *
 * Throws `BadRequestException` for scheme/parse errors and `BusinessException`
 * for private-host violations so callers can handle them uniformly.
 */
export async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new BadRequestException('유효하지 않은 URL입니다.');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new BadRequestException('http 또는 https URL만 지원합니다.');
  }

  await assertNotPrivateHost(parsed.hostname);

  return parsed;
}

// ---------------------------------------------------------------------------
// safeFetch
// ---------------------------------------------------------------------------

/**
 * Validate `rawUrl` with `assertSafeUrl` then fetch it with an AbortController
 * timeout.  Returns the raw `Response` on success.
 *
 * @param rawUrl        - User-supplied URL string
 * @param timeoutMs     - Abort timeout in milliseconds (default: 5000)
 * @param fetchOptions  - Additional RequestInit options (merged after safety defaults)
 */
export async function safeFetch(
  rawUrl: string,
  timeoutMs = 5_000,
  fetchOptions: RequestInit = {},
): Promise<Response> {
  const parsed = await assertSafeUrl(rawUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(parsed.toString(), {
      ...fetchOptions,
      signal: controller.signal,
    });
    return res;
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name;
    if (name === 'AbortError') {
      throw new BusinessException(
        ErrorCode.URL_TIMEOUT,
        `URL request timed out (${timeoutMs / 1000}s)`,
      );
    }
    throw new BusinessException(ErrorCode.URL_UNREACHABLE, 'URL is unreachable');
  } finally {
    clearTimeout(timer);
  }
}
