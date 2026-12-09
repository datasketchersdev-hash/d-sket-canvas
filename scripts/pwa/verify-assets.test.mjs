import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ASSET_CHECKS,
  evaluateAssetResponse,
  evaluatePreflight,
  findViteDevPreviewMarkers,
  normalizeContentType,
  normalizeTargetOrigin,
  selectManifestIconChecks,
} from './verify-assets.mjs';

const byPath = new Map(ASSET_CHECKS.map((check) => [check.path, check]));

describe('PWA asset preflight helpers', () => {
  it('normalizes a target URL to its origin', () => {
    assert.equal(normalizeTargetOrigin('https://example.com/path?x=1'), 'https://example.com');
    assert.equal(normalizeTargetOrigin('http://localhost:3000/canvas'), 'http://localhost:3000');
  });

  it('rejects invalid or non-http target origins', () => {
    assert.throws(() => normalizeTargetOrigin('not a url'), /Invalid target origin/);
    assert.throws(() => normalizeTargetOrigin('file:///tmp/index.html'), /must use http or https/);
  });

  it('rejects target origins that contain HTTP userinfo credentials', () => {
    assert.throws(
      () => normalizeTargetOrigin('https://operator:raw-secret@staging.example.com'),
      /must not include HTTP userinfo credentials/,
    );
  });

  it('normalizes content types without parameters', () => {
    assert.equal(normalizeContentType('Application/Manifest+JSON; charset=utf-8'), 'application/manifest+json');
    assert.equal(normalizeContentType(' text/javascript '), 'text/javascript');
  });

  it('accepts production manifest and service worker content types', () => {
    const manifest = evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
      ok: true,
      status: 200,
      contentType: 'application/manifest+json; charset=utf-8',
      body: JSON.stringify({
        name: 'D-SKET Canvas',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
    });
    const serviceWorker = evaluateAssetResponse(byPath.get('/sw.js'), {
      ok: true,
      status: 200,
      contentType: 'text/javascript',
      body: 'self.addEventListener("install", () => undefined);',
    });

    assert.equal(manifest.ok, true);
    assert.equal(serviceWorker.ok, true);
  });

  it('rejects a manifest response when the body was not fetched', () => {
    const manifest = evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
      ok: true,
      status: 200,
      contentType: 'application/manifest+json',
    });

    assert.equal(manifest.ok, false);
    assert.match(manifest.failure, /body was not fetched/);
  });

  it('rejects manifest JSON that lacks installable app semantics', () => {
    const manifest = evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
      ok: true,
      status: 200,
      contentType: 'application/manifest+json',
      body: JSON.stringify({
        name: 'D-SKET Canvas',
        display: 'browser',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
      }),
    });

    assert.equal(manifest.ok, false);
    assert.match(manifest.failure, /display=standalone/);
    assert.match(manifest.failure, /512x512/);
    assert.match(manifest.failure, /maskable/);
  });

  it('accepts manifest JSON with standalone display and required icons', () => {
    const manifest = evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
      ok: true,
      status: 200,
      contentType: 'application/manifest+json',
      body: JSON.stringify({
        name: 'D-SKET Canvas',
        short_name: 'D-SKET',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }),
    });

    assert.equal(manifest.ok, true);
  });

  it('selects declared installability icons for target asset verification', () => {
    const iconChecks = selectManifestIconChecks(
      JSON.stringify({
        name: 'D-SKET Canvas',
        display: 'standalone',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      }),
      'https://canvas.example.com',
    );

    assert.deepEqual(iconChecks.map((check) => check.path), [
      '/icon-192.png',
      '/icon-512.png',
      '/icon-maskable-512.png',
    ]);
    assert.equal(iconChecks.every((check) => check.expected === 'Image'), true);
  });

  it('accepts declared icon assets only when they are served as images', () => {
    const imageIcon = evaluateAssetResponse(
      { path: '/icon-192.png', label: 'manifest icon', expected: 'Image', acceptedContentTypes: ['image/*'] },
      {
        ok: true,
        status: 200,
        contentType: 'image/png',
      },
    );
    const htmlIcon = evaluateAssetResponse(
      { path: '/icon-512.png', label: 'manifest icon', expected: 'Image', acceptedContentTypes: ['image/*'] },
      {
        ok: true,
        status: 200,
        contentType: 'text/html',
      },
    );

    assert.equal(imageIcon.ok, true);
    assert.equal(htmlIcon.ok, false);
    assert.match(htmlIcon.failure, /instead of Image/);
  });

  it('rejects service worker JavaScript responses that contain HTML or Vite dev markers', () => {
    const htmlServiceWorker = evaluateAssetResponse(byPath.get('/sw.js'), {
      ok: true,
      status: 200,
      contentType: 'text/javascript',
      body: '<!doctype html><script type="module" src="/@vite/client"></script>',
    });

    assert.equal(htmlServiceWorker.ok, false);
    assert.match(htmlServiceWorker.failure, /HTML or Vite dev preview content/);
  });

  it('flags SPA fallback HTML for PWA asset paths', () => {
    const manifest = evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
      ok: true,
      status: 200,
      contentType: 'text/html',
    });

    assert.equal(manifest.ok, false);
    assert.equal(manifest.isHtmlFallback, true);
    assert.match(manifest.failure, /instead of JSON/);
  });

  it('detects Vite dev preview markers in root HTML', () => {
    assert.deepEqual(
      findViteDevPreviewMarkers('<script src="/@vite/client"></script><script src="/@react-refresh"></script>'),
      ['/@vite/client', '/@react-refresh'],
    );
  });

  it('fails the preflight when any asset is invalid or root HTML is a Vite dev preview', () => {
    const result = evaluatePreflight({
      assetResults: [
        evaluateAssetResponse(byPath.get('/manifest.webmanifest'), {
          ok: true,
          status: 200,
          contentType: 'text/html',
        }),
        evaluateAssetResponse(byPath.get('/sw.js'), {
          ok: true,
          status: 200,
          contentType: 'application/javascript',
          body: 'self.addEventListener("install", () => undefined);',
        }),
        evaluateAssetResponse(byPath.get('/registerSW.js'), {
          ok: true,
          status: 200,
          contentType: 'application/javascript',
          body: 'navigator.serviceWorker.register("/sw.js");',
        }),
      ],
      rootHtml: '<script type="module" src="/@vite/client"></script>',
    });

    assert.equal(result.ok, false);
    assert.equal(result.failures.length, 2);
    assert.match(result.failures[0], /manifest\.webmanifest/);
    assert.match(result.failures[1], /Vite dev preview markers/);
  });
});
