import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const scriptPath = resolve(process.cwd(), 'scripts/analyze-bundle.js');

function createDistFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsket-bundle-'));
  mkdirSync(join(dir, 'assets/js'), { recursive: true });
  mkdirSync(join(dir, 'assets/css'), { recursive: true });

  writeFileSync(
    join(dir, 'index.html'),
    [
      '<script type="module" crossorigin src="/assets/js/app.js"></script>',
      '<link rel="modulepreload" crossorigin href="/assets/js/vendor.js">',
      '<link rel="stylesheet" crossorigin href="/assets/css/app.css">',
    ].join('\n'),
  );
  writeFileSync(join(dir, 'assets/js/app.js'), 'console.log("app");'.repeat(100));
  writeFileSync(join(dir, 'assets/js/vendor.js'), 'console.log("vendor");'.repeat(80));
  writeFileSync(join(dir, 'assets/js/async-editor.js'), 'console.log("async");'.repeat(120));
  writeFileSync(join(dir, 'assets/css/app.css'), '.app{display:block}'.repeat(50));

  return dir;
}

describe('analyze-bundle.js', () => {
  it('writes a JSON report and budgets only initial assets from index.html', () => {
    const dist = createDistFixture();
    const reportPath = join(dist, 'bundle-report.json');

    try {
      const result = spawnSync(
        process.execPath,
        [
          scriptPath,
          '--dist',
          dist,
          '--json',
          reportPath,
          '--strict',
          '--max-initial-js-gzip',
          '120000',
          '--max-total-initial-gzip',
          '140000',
        ],
        { encoding: 'utf8' },
      );

      expect(result.status).toBe(0);
      const report = JSON.parse(readFileSync(reportPath, 'utf8')) as {
        initialAssets: string[];
        asyncAssets: string[];
        budgets: Array<{ name: string; passed: boolean }>;
      };

      expect(report.initialAssets).toEqual(
        expect.arrayContaining(['assets/js/app.js', 'assets/js/vendor.js', 'assets/css/app.css']),
      );
      expect(report.asyncAssets).toContain('assets/js/async-editor.js');
      expect(report.budgets.every((budget) => budget.passed)).toBe(true);
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });

  it('exits non-zero in strict mode when a budget fails', () => {
    const dist = createDistFixture();

    try {
      const result = spawnSync(
        process.execPath,
        [scriptPath, '--dist', dist, '--strict', '--max-initial-js-gzip', '1'],
        { encoding: 'utf8' },
      );

      expect(result.status).toBe(1);
      expect(result.stdout).toContain('Initial JS (gzip)');
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
