import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';

import { buildTypeormCliRunner, normalizeTypeormCliArgs } from './typeorm-cli.mjs';

describe('typeorm cli wrapper', () => {
  it('normalizes pnpm forwarded separator args', () => {
    assert.deepEqual(normalizeTypeormCliArgs(['--', '--version']), ['--version']);
    assert.deepEqual(normalizeTypeormCliArgs(['--', '--', '--version']), ['--version']);
    assert.deepEqual(normalizeTypeormCliArgs(['migration:show', '-d', 'src/common/config/data-source.ts']), [
      'migration:show',
      '-d',
      'src/common/config/data-source.ts',
    ]);
  });

  it('builds a TypeORM CLI runner from the pnpm virtual store', () => {
    const runner = buildTypeormCliRunner(['--version'], { NODE_PATH: '/existing/node-path' });

    assert.equal(path.basename(runner.command), path.basename(process.execPath));
    assert.equal(runner.args.at(-1), '--version');
    assert.match(runner.args.join(' '), /ts-node\/register\/transpile-only/);
    assert.match(runner.args.join(' '), /tsconfig-paths\/register/);
    assert.match(runner.args.join(' '), /typeorm\/cli\.js/);
    assert.match(runner.options.cwd, /packages\/backend$/);
    assert.equal(runner.options.env.TS_NODE_PROJECT, 'tsconfig.json');
    assert.equal(runner.options.env.TS_NODE_TRANSPILE_ONLY, 'true');
    assert.match(runner.options.env.NODE_PATH, /\/existing\/node-path/);
    assert.match(runner.options.env.NODE_PATH, /typeorm/);
    assert.match(runner.options.env.NODE_PATH, /pg/);
    assert.match(runner.options.env.NODE_PATH, /dotenv/);
  });
});
