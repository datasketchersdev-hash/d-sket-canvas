import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';

import {
  BACKEND_DIR,
  REPO_ROOT,
  findPnpmPackageNodeModules,
  requirePnpmPackageNodeModules,
} from './_shared.mjs';

describe('migration script shared helpers', () => {
  it('knows repository and backend working directories', () => {
    assert.ok(REPO_ROOT.length > 0);
    assert.ok(BACKEND_DIR.includes(path.join('packages', 'backend')));
  });

  it('resolves known dependencies from pnpm store', () => {
    const tsNodePath = findPnpmPackageNodeModules('ts-node');
    assert.ok(tsNodePath, 'ts-node should be resolvable from pnpm store');
    assert.match(tsNodePath, /node_modules$/);
  });

  it('throws actionable error when dependency is missing', () => {
    assert.throws(
      () => requirePnpmPackageNodeModules('___does_not_exist___', { command: 'migration commands' }),
      {
        message: /Cannot resolve ___does_not_exist___\. Run pnpm install before migration commands\./,
      },
    );
  });
});
