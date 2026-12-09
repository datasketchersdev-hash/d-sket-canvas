/**
 * Lighthouse CI Configuration
 *
 * Configuration for automated Lighthouse performance testing
 * in the D-Sket Canvas application.
 */

module.exports = {
  ci: {
    collect: {
      // URLs to test
      url: [
        'http://localhost:3000/',
        'http://localhost:3000/auth/login',
        'http://localhost:3000/dashboard',
        'http://localhost:3000/editor/test',
      ],
      // Number of runs for each URL
      numberOfRuns: 3,
      // Puppeteer script to handle authentication if needed
      puppeteerScript: './lighthouse-auth.js',
      // Chrome flags
      settings: {
        chromeFlags: '--no-sandbox --disable-gpu --headless',
        // Throttling settings (can be adjusted for different scenarios)
        throttling: {
          cpuSlowdownMultiplier: 4,
          downloadThroughputKbps: 1474.5,
          uploadThroughputKbps: 675,
          rttMs: 150,
        },
        // Skip audits that require user interaction
        skipAudits: ['uses-http2', 'is-crawlable'],
      },
      // Start server command (optional, if not already running)
      startServerCommand: 'pnpm --filter @d-sket/canvas-frontend preview',
      startServerReadyPattern: 'Local',
      startServerReadyTimeout: 30000,
    },
    assert: {
      // Assertion settings
      preset: 'lighthouse:recommended',
      assertions: {
        // Performance assertions
        'categories:performance': ['error', { minScore: 0.8 }],
        'categories:accessibility': ['error', { minScore: 0.9 }],
        'categories:best-practices': ['warn', { minScore: 0.85 }],
        'categories:seo': ['warn', { minScore: 0.8 }],

        // Core Web Vitals
        'first-contentful-paint': ['error', { maxNumericValue: 2000 }],
        'largest-contentful-paint': ['error', { maxNumericValue: 4000 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time': ['error', { maxNumericValue: 500 }],
        'speed-index': ['warn', { maxNumericValue: 4000 }],
        'interactive': ['error', { maxNumericValue: 5000 }],

        // Resource optimization
        'uses-text-compression': ['warn', { minScore: 1 }],
        'uses-responsive-images': ['warn', { minScore: 0.9 }],
        'uses-optimized-images': ['warn', { minScore: 0.9 }],
        'render-blocking-resources': ['warn', { maxLength: 3 }],
        'unminified-javascript': ['error', { maxLength: 0 }],
        'unminified-css': ['error', { maxLength: 0 }],
        'unused-javascript': ['warn', { maxNumericValue: 100000 }],
        'unused-css-rules': ['warn', { maxNumericValue: 50000 }],

        // Network
        'uses-long-cache-ttl': ['warn', { minScore: 0.5 }],
        'total-byte-weight': ['warn', { maxNumericValue: 1500000 }],
        'dom-size': ['warn', { maxNumericValue: 1500 }],

        // JavaScript
        'mainthread-work-breakdown': ['warn', { maxNumericValue: 4000 }],
        'bootup-time': ['warn', { maxNumericValue: 2000 }],
        'legacy-javascript': ['warn', { maxLength: 0 }],

        // Accessibility (#40): interactive controls must have stable names.
        'button-name': 'error',
        'image-alt': 'error',
        'link-name': 'error',
        'color-contrast': 'warn',
        'html-has-lang': 'error',
        'meta-viewport': 'error',

        // Best Practices
        'errors-in-console': ['warn', { minScore: 1 }],
        'inspector-issues': 'warn',
      },
    },
    upload: {
      // Upload to temporary public storage (or configure for internal server)
      target: 'temporary-public-storage',
      // Or use a custom LHCI server
      // target: 'lhci',
      // serverBaseUrl: 'https://your-lhci-server.example.com',
      // token: process.env.LHCI_TOKEN,
    },
  },

  // Budgets for performance metrics
  budgets: [
    {
      path: '/*',
      timings: [
        {
          metric: 'interactive',
          budget: 5000,
        },
        {
          metric: 'first-contentful-paint',
          budget: 2000,
        },
        {
          metric: 'speed-index',
          budget: 4000,
        },
      ],
      resourceSizes: [
        {
          resourceType: 'script',
          budget: 500,
        },
        {
          resourceType: 'total',
          budget: 1500,
        },
        {
          resourceType: 'stylesheet',
          budget: 100,
        },
        {
          resourceType: 'image',
          budget: 500,
        },
      ],
      resourceCounts: [
        {
          resourceType: 'script',
          budget: 15,
        },
        {
          resourceType: 'total',
          budget: 50,
        },
      ],
    },
    {
      path: '/editor/*',
      timings: [
        {
          metric: 'interactive',
          budget: 6000,
        },
        {
          metric: 'first-contentful-paint',
          budget: 2500,
        },
      ],
      resourceSizes: [
        {
          resourceType: 'script',
          budget: 600,
        },
        {
          resourceType: 'total',
          budget: 2000,
        },
      ],
    },
  ],
};
