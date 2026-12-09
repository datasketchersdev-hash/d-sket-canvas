#!/usr/bin/env node

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
export const BACKEND_DIR = path.join(REPO_ROOT, 'packages/backend');

export function findPnpmPackageNodeModules(packageName, options = {}) {
  const repoRoot = options.repoRoot ?? REPO_ROOT;
  const pnpmStore = path.join(repoRoot, 'node_modules/.pnpm');
  if (!existsSync(pnpmStore)) {
    return undefined;
  }

  return readdirSync(pnpmStore)
    .filter((entry) => entry === packageName || entry.startsWith(`${packageName}@`))
    .map((entry) => path.join(pnpmStore, entry, 'node_modules'))
    .filter((nodeModulesPath) => existsSync(path.join(nodeModulesPath, packageName, 'package.json')))
    .sort()
    .at(-1);
}

export function requirePnpmPackageNodeModules(packageName, options = {}) {
  const nodeModulesPath = findPnpmPackageNodeModules(packageName, options);
  if (!nodeModulesPath) {
    const context = options.command ?? 'migration commands';
    throw new Error(`Cannot resolve ${packageName}. Run pnpm install before ${context}.`);
  }

  return nodeModulesPath;
}
