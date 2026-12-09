import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, it } from 'vitest';

const frontendRoot = process.cwd();
const resolve = createRequire(join(frontendRoot, 'package.json')).resolve;
const viteCli = join(dirname(resolve('vite/package.json')), 'bin', 'vite.js');
const run = promisify(execFile);
let testRoot: string;

beforeAll(async () => {
  testRoot = await mkdtemp(join(tmpdir(), 'canvas-site-metadata-'));
  await Promise.all([
    mkdir(join(testRoot, 'public')),
    mkdir(join(testRoot, 'src')),
  ]);
  const files = ['index.html', 'public/robots.txt', 'public/sitemap.xml', 'public/favicon.svg'];
  const plugin = JSON.stringify(join(frontendRoot, 'site-metadata.vite.ts').replaceAll('\\', '/'));
  await Promise.all([
    ...files.map(filename => copyFile(join(frontendRoot, filename), join(testRoot, filename))),
    writeFile(join(testRoot, 'src', 'main.tsx'), 'document.body.dataset.fixture = "canvas";'),
    writeFile(
      join(testRoot, 'vite.config.mjs'),
      `import { canvasSiteMetadata } from ${plugin};\nexport default { plugins: [canvasSiteMetadata()] };\n`,
    ),
  ]);
});

afterAll(async () => {
  if (testRoot) await rm(testRoot, { recursive: true, force: true });
});

it.each([
  ['self-hosted', 'https://canvas.example.net', 'https://canvas.example.net/'],
  ['local', 'http://localhost:3000', ''],
])('builds %s metadata independently of the API path', async (appEnv, origin, siteUrl) => {
  await run(process.execPath, [viteCli, 'build', '--outDir', appEnv], {
    cwd: testRoot,
    env: { ...process.env, VITE_SITE_URL: siteUrl, VITE_API_URL: '/api/v1' },
  });

  const [html, robots, sitemap] = await Promise.all(
    ['index.html', 'robots.txt', 'sitemap.xml'].map(filename =>
      readFile(join(testRoot, appEnv, filename), 'utf8'),
    ),
  );

  expect(html).toContain(`rel="canonical" href="${origin}/"`);
  expect(html.match(/property="og:url"\s+content="([^"]+)"/)?.[1]).toBe(`${origin}/`);
  expect(html.match(/property="og:image"\s+content="([^"]+)"/)?.[1]).toBe(`${origin}/og-image-v2.jpg`);
  expect(html.match(/name="twitter:image"\s+content="([^"]+)"/)?.[1]).toBe(`${origin}/og-image-v2.jpg`);
  expect(html).toContain(`"url": "${origin}/"`);
  expect(html).toContain(`"url": "https://d-sket.dev"`);
  expect(robots.match(/^Sitemap: .*$/gm)).toEqual([
    `Sitemap: ${origin}/sitemap.xml`,
    `Sitemap: ${origin}/api/v1/sitemap.xml`,
  ]);
  expect(sitemap).toContain(`<loc>${origin}/auth/register</loc>`);
  expect(sitemap).toContain(`hreflang="ko" href="${origin}/"`);

  for (const source of [html, robots, sitemap]) {
    expect(source).not.toMatch(/canvas\.d-sket\.(?:dev|io)/);
  }
});
