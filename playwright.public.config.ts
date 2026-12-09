import { defineConfig } from '@playwright/test';

const baseURL = new URL(process.env.PUBLIC_SMOKE_URL ?? 'http://127.0.0.1:1080');
if (
  !['localhost', '127.0.0.1', '[::1]'].includes(baseURL.hostname) ||
  baseURL.protocol !== 'http:' ||
  baseURL.username || baseURL.password ||
  baseURL.href !== baseURL.origin + '/'
) {
  throw new Error('PUBLIC_SMOKE_URL must be a loopback HTTP origin for an isolated self-host instance.');
}

export default defineConfig({
  testDir: './e2e',
  testMatch: 'public-smoke.spec.ts',
  workers: 1,
  use: { baseURL: baseURL.origin, trace: 'off' },
});
