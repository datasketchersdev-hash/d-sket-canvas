import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';

import { buildSchemaLogRunner, findPnpmPackageNodeModules } from './schema-log.mjs';

describe('migration schema log wrapper', () => {
  it('resolves required packages from the pnpm virtual store', () => {
    for (const packageName of ['ts-node', 'tsconfig-paths', 'typeorm', 'pg', 'dotenv']) {
      const nodeModulesPath = findPnpmPackageNodeModules(packageName);

      assert.ok(nodeModulesPath, `${packageName} should resolve`);
      assert.match(nodeModulesPath, /node_modules\/\.pnpm/);
      assert.match(nodeModulesPath, /node_modules$/);
    }
  });

  it('builds a backend ts-node runner without relying on package-local ts-node', () => {
    const runner = buildSchemaLogRunner({ NODE_PATH: '/existing/node-path' });

    assert.equal(path.basename(runner.command), path.basename(process.execPath));
    assert.deepEqual(runner.args.slice(-1), ['src/migrations/log-schema-diff.ts']);
    assert.match(runner.args.join(' '), /ts-node\/register\/transpile-only/);
    assert.match(runner.args.join(' '), /tsconfig-paths\/register/);
    assert.match(runner.options.cwd, /packages\/backend$/);
    assert.equal(runner.options.env.TS_NODE_PROJECT, 'tsconfig.json');
    assert.equal(runner.options.env.TS_NODE_TRANSPILE_ONLY, 'true');
    assert.match(runner.options.env.NODE_PATH, /\/existing\/node-path/);
    assert.match(runner.options.env.NODE_PATH, /typeorm/);
    assert.match(runner.options.env.NODE_PATH, /pg/);
    assert.match(runner.options.env.NODE_PATH, /dotenv/);
  });
});
