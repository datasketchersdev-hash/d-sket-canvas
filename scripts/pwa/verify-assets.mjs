#!/usr/bin/env node

const DEFAULT_TIMEOUT_MS = 10000;

export const ASSET_CHECKS = [
  {
    path: '/manifest.webmanifest',
    label: 'PWA manifest',
    expected: 'JSON',
    acceptedContentTypes: ['application/manifest+json', 'application/json'],
  },
  {
    path: '/sw.js',
    label: 'service worker',
    expected: 'JavaScript',
    acceptedContentTypes: ['application/javascript', 'text/javascript', 'application/x-javascript'],
  },
  {
    path: '/registerSW.js',
    label: 'service worker registration',
    expected: 'JavaScript',
    acceptedContentTypes: ['application/javascript', 'text/javascript', 'application/x-javascript'],
  },
];

export function normalizeTargetOrigin(input) {
  if (!input || typeof input !== 'string') {
    throw new Error('Target origin is required');
  }

  let parsed;

  try {
    parsed = new URL(input);
  } catch {
    throw new Error(`Invalid target origin: ${input}`);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Target origin must use http or https: ${input}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error('Target origin must not include HTTP userinfo credentials');
  }

  return parsed.origin;
}

export function normalizeContentType(contentType) {
  return String(contentType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
}

export function findViteDevPreviewMarkers(html) {
  const text = String(html ?? '');
  return ['/@vite/client', '/@react-refresh'].filter((marker) => text.includes(marker));
}

function normalizeManifestPurpose(purpose) {
  return String(purpose ?? 'any')
    .split(/\s+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function iconHasSize(icon, size) {
  return String(icon?.sizes ?? '')
    .split(/\s+/)
    .some((entry) => entry.toLowerCase() === size);
}

function parseManifestJson(body) {
  try {
    return JSON.parse(String(body));
  } catch {
    return null;
  }
}

export function validateManifestBody(body) {
  if (body == null) {
    return 'manifest.webmanifest body was not fetched';
  }

  const manifest = parseManifestJson(body);
  if (!manifest) {
    return 'manifest.webmanifest is not valid JSON';
  }

  const failures = [];
  const icons = Array.isArray(manifest.icons) ? manifest.icons : [];

  if (typeof manifest.name !== 'string' && typeof manifest.short_name !== 'string') {
    failures.push('name or short_name');
  }

  if (manifest.display !== 'standalone') {
    failures.push('display=standalone');
  }

  if (!icons.some((icon) => iconHasSize(icon, '192x192'))) {
    failures.push('192x192 icon');
  }

  if (!icons.some((icon) => iconHasSize(icon, '512x512'))) {
    failures.push('512x512 icon');
  }

  if (!icons.some((icon) => normalizeManifestPurpose(icon?.purpose).includes('maskable'))) {
    failures.push('maskable icon');
  }

  return failures.length > 0
    ? `manifest.webmanifest missing installable app semantics: ${failures.join(', ')}`
    : null;
}

function buildManifestIconCheck(icon, origin, label) {
  const url = new URL(icon.src, origin);

  return {
    path: url.origin === origin ? `${url.pathname}${url.search}` : url.href,
    url: url.href,
    label,
    expected: 'Image',
    acceptedContentTypes: ['image/*'],
  };
}

export function selectManifestIconChecks(body, origin) {
  const manifest = parseManifestJson(body);
  const icons = Array.isArray(manifest?.icons) ? manifest.icons : [];
  const selected = [
    ['manifest 192x192 icon', (icon) => iconHasSize(icon, '192x192')],
    ['manifest 512x512 icon', (icon) => iconHasSize(icon, '512x512')],
    [
      'manifest maskable icon',
      (icon) => normalizeManifestPurpose(icon?.purpose).includes('maskable'),
    ],
  ];
  const checks = [];
  const seen = new Set();

  for (const [label, predicate] of selected) {
    const icon = icons.find((candidate) => candidate?.src && predicate(candidate));
    if (!icon) {
      continue;
    }

    const check = buildManifestIconCheck(icon, origin, label);
    if (seen.has(check.url)) {
      continue;
    }
    seen.add(check.url);
    checks.push(check);
  }

  return checks;
}

export function validateJavaScriptAssetBody(path, body) {
  if (body == null) {
    return `${path} body was not fetched`;
  }

  const text = String(body).trimStart();
  const containsHtml = /^<!doctype\s+html/i.test(text) || /^<html[\s>]/i.test(text);
  const devMarkers = findViteDevPreviewMarkers(text);

  return containsHtml || devMarkers.length > 0
    ? `${path} contains HTML or Vite dev preview content`
    : null;
}

export function evaluateAssetResponse(check, response) {
  const contentType = normalizeContentType(response.contentType);
  const accepted = check.acceptedContentTypes.some((acceptedContentType) => {
    if (acceptedContentType.endsWith('/*')) {
      return contentType.startsWith(acceptedContentType.slice(0, -1));
    }

    return acceptedContentType === contentType;
  });
  const isHtmlFallback = contentType === 'text/html';
  const manifestFailure =
    check.path === '/manifest.webmanifest' && accepted ? validateManifestBody(response.body) : null;
  const javascriptFailure =
    check.expected === 'JavaScript' && accepted ? validateJavaScriptAssetBody(check.path, response.body) : null;
  const bodyFailure = manifestFailure ?? javascriptFailure;

  return {
    path: check.path,
    label: check.label,
    ok: response.ok && accepted && bodyFailure == null,
    status: response.status,
    contentType,
    expected: check.expected,
    failure: response.ok
      ? bodyFailure ??
        (accepted
          ? null
        : `${check.path} returned ${contentType || 'no content-type'} instead of ${check.expected}`
        )
      : `${check.path} returned HTTP ${response.status}`,
    isHtmlFallback,
  };
}

export function evaluatePreflight({ assetResults, rootHtml }) {
  const devMarkers = findViteDevPreviewMarkers(rootHtml);
  const failures = assetResults
    .filter((result) => !result.ok)
    .map((result) => result.failure);

  if (devMarkers.length > 0) {
    failures.push(`root HTML contains Vite dev preview markers: ${devMarkers.join(', ')}`);
  }

  return {
    ok: failures.length === 0,
    failures,
    devMarkers,
    assetResults,
  };
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchAsset(origin, check) {
  const url = check.url ?? `${origin}${check.path}`;
  const response = await fetchWithTimeout(url, {
    method: 'GET',
    redirect: 'follow',
  });

  const body =
    check.path === '/manifest.webmanifest' || check.expected === 'JavaScript'
      ? await response.text()
      : undefined;

  return {
    ...evaluateAssetResponse(check, {
      ok: response.ok,
      status: response.status,
      contentType: response.headers.get('content-type'),
      body,
    }),
    body,
  };
}

async function fetchRootHtml(origin) {
  const response = await fetchWithTimeout(`${origin}/`, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Root page returned HTTP ${response.status}`);
  }

  return response.text();
}

export async function runPwaAssetPreflight(targetOrigin) {
  const origin = normalizeTargetOrigin(targetOrigin);
  const [rootHtml, primaryAssetResults] = await Promise.all([
    fetchRootHtml(origin),
    Promise.all(ASSET_CHECKS.map((check) => fetchAsset(origin, check))),
  ]);
  const manifestResult = primaryAssetResults.find((result) => result.path === '/manifest.webmanifest');
  const iconChecks = manifestResult?.ok ? selectManifestIconChecks(manifestResult.body, origin) : [];
  const iconAssetResults = await Promise.all(iconChecks.map((check) => fetchAsset(origin, check)));
  const assetResults = [...primaryAssetResults, ...iconAssetResults];

  return {
    origin,
    ...evaluatePreflight({
      assetResults,
      rootHtml,
    }),
  };
}

function printResult(result) {
  console.log(`[pwa:verify-assets] target=${result.origin}`);

  for (const asset of result.assetResults) {
    const status = asset.ok ? 'ok' : 'fail';
    console.log(
      `[pwa:verify-assets] ${status} ${asset.path} status=${asset.status} content-type=${asset.contentType || 'missing'} expected=${asset.expected}`,
    );
  }

  if (result.devMarkers.length > 0) {
    console.error(`[pwa:verify-assets] fail root markers=${result.devMarkers.join(',')}`);
  }

  for (const failure of result.failures) {
    console.error(`[pwa:verify-assets] ${failure}`);
  }
}

async function main() {
  const [, , targetOrigin] = process.argv;

  if (!targetOrigin || targetOrigin === '--help' || targetOrigin === '-h') {
    console.log('Usage: pnpm pwa:verify-assets https://<target-origin>');
    process.exit(targetOrigin ? 0 : 2);
  }

  try {
    const result = await runPwaAssetPreflight(targetOrigin);
    printResult(result);
    process.exit(result.ok ? 0 : 1);
  } catch (error) {
    console.error(`[pwa:verify-assets] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
