#!/usr/bin/env node

import { spawn } from 'node:child_process';
import path from 'node:path';
import { BACKEND_DIR, requirePnpmPackageNodeModules } from './_shared.mjs';

export function normalizeTypeormCliArgs(args) {
  let index = 0;
  while (args[index] === '--') {
    index += 1;
  }

  return args.slice(index);
}

export function buildTypeormCliRunner(args, env = process.env) {
  const tsNodeNodeModules = requirePnpmPackageNodeModules('ts-node', {
    command: 'TypeORM CLI commands',
  });
  const tsconfigPathsNodeModules = requirePnpmPackageNodeModules('tsconfig-paths', {
    command: 'TypeORM CLI commands',
  });
  const typeormNodeModules = requirePnpmPackageNodeModules('typeorm', {
    command: 'TypeORM CLI commands',
  });
  const runtimeNodeModules = [
    typeormNodeModules,
    requirePnpmPackageNodeModules('pg', { command: 'TypeORM CLI commands' }),
    requirePnpmPackageNodeModules('dotenv', { command: 'TypeORM CLI commands' }),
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
      path.join(typeormNodeModules, 'typeorm/cli.js'),
      ...normalizeTypeormCliArgs(args),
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
  console.log(`Usage: pnpm --filter @d-sket/canvas-backend typeorm -- <typeorm args>

Runs TypeORM CLI with workspace-local pnpm virtual-store dependencies, avoiding
broken package-local ts-node links in partially linked workspaces.`);
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const args = normalizeTypeormCliArgs(rawArgs);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
  }

  const runner = buildTypeormCliRunner(rawArgs);
  const child = spawn(runner.command, runner.args, runner.options);

  child.on('error', (error) => {
    console.error(`[typeorm-cli] failed to start: ${error.message}`);
    process.exitCode = 1;
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      console.error(`[typeorm-cli] terminated by ${signal}`);
      process.exitCode = 1;
      return;
    }

    process.exitCode = code ?? 1;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
