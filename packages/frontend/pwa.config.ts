export const pwaRuntimeCaching = [
  // Google Fonts — cache-first
  {
    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: 'google-fonts-cache',
      expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
  {
    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
    handler: 'CacheFirst' as const,
    options: {
      cacheName: 'gstatic-fonts-cache',
      expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 365 },
      cacheableResponse: { statuses: [0, 200] },
    },
  },
];

export const pwaWorkboxConfig = {
  globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//],
  // Meeting, auth, and canvas APIs are live collaboration state.
  // They must never be served from a service-worker runtime cache.
  runtimeCaching: pwaRuntimeCaching,
};
