#!/usr/bin/env node

import { spawn } from 'node:child_process';
import path from 'node:path';
import { BACKEND_DIR, findPnpmPackageNodeModules, requirePnpmPackageNodeModules } from './_shared.mjs';

export { findPnpmPackageNodeModules };

export function buildSchemaLogRunner(env = process.env) {
  const tsNodeNodeModules = requirePnpmPackageNodeModules('ts-node', {
    command: 'migration:schema:log',
  });
  const tsconfigPathsNodeModules = requirePnpmPackageNodeModules('tsconfig-paths', {
    command: 'migration:schema:log',
  });
  const runtimeNodeModules = [
    requirePnpmPackageNodeModules('typeorm', { command: 'migration:schema:log' }),
    requirePnpmPackageNodeModules('pg', { command: 'migration:schema:log' }),
    requirePnpmPackageNodeModules('dotenv', { command: 'migration:schema:log' }),
    tsconfigPathsNodeModules,
    tsNodeNodeModules,
  ];

  return {
    command: process.execPath,
    args: [
      '-r',
      path.join(tsNodeNodeModules, 'ts-node/register/transpile-only'),
      '-r',
      path.join(tsconfigPathsNodeModules, 'tsconfig-paths/register'),
      'src/migrations/log-schema-diff.ts',
    ],
    options: {
      cwd: BACKEND_DIR,
      stdio: 'inherit',
      env: {
        ...env,
        NODE_PATH: [env.NODE_PATH, ...runtimeNodeModules].filter(Boolean).join(path.delimiter),
        TS_NODE_PROJECT: 'tsconfig.json',
        TS_NODE_TRANSPILE_ONLY: 'true',
      },
    },
  };
}

function printUsage() {
  console.log(`Usage: pnpm migration:schema:log

Runs the backend TypeORM schema diff wrapper from a workspace-local pnpm virtual
store, so it can work even when packages/backend/node_modules/ts-node is not
linked.`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const runner = buildSchemaLogRunner();
  const child = spawn(runner.command, runner.args, runner.options);

  child.on('error', (error) => {
    console.error(`[migration:schema:log] failed to start: ${error.message}`);
    process.exitCode = 1;
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      console.error(`[migration:schema:log] terminated by ${signal}`);
      process.exitCode = 1;
      return;
    }

    process.exitCode = code ?? 1;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
