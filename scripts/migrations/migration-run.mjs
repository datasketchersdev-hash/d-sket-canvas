#!/usr/bin/env node

import { spawn } from 'node:child_process';

import {
  DEFAULT_ENV_FILES,
  buildDatabaseConfig,
  formatMigrationAuditTarget,
  loadPgModule,
  readEnvFiles,
  runMigrationAudit,
} from './audit.mjs';
import { buildTypeormCliRunner, normalizeTypeormCliArgs } from './typeorm-cli.mjs';

export function parseApprovedPendingNames(value) {
  return String(value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function namesMatchExactly(left, right) {
  if (left.length !== right.length) {
    return false;
  }

  const leftSorted = [...left].sort();
  const rightSorted = [...right].sort();
  return leftSorted.every((name, index) => name === rightSorted[index]);
}

function isEmptyBaselineReplay(report) {
  return (
    report.status === 'pending_migrations' &&
    Number(report.appliedCount) === 0 &&
    Number(report.availableCount) > 0 &&
    (report.pendingNames ?? []).length === Number(report.availableCount)
  );
}

export function shouldBlockMigrationRun(report, approvedPendingNames = [], options = {}) {
  if (report.status === 'missing_table') {
    return true;
  }

  if (report.status === 'unknown_applied_migrations') {
    return true;
  }

  if (report.status === 'duplicate_applied_migrations') {
    return true;
  }

  if (isEmptyBaselineReplay(report) && !options.allowEmptyBaseline) {
    return true;
  }

  if (report.status === 'pending_migrations') {
    return !namesMatchExactly(report.pendingNames ?? [], approvedPendingNames);
  }

  return report.status !== 'ok';
}

export function buildMigrationRunArgs(args) {
  return [
    'migration:run',
    '-d',
    'src/common/config/data-source.ts',
    '--transaction',
    'each',
    ...normalizeTypeormCliArgs(args),
  ];
}

function printUsage() {
  console.log(`Usage: pnpm migration:run

Runs TypeORM migration:run only after a migration tracking preflight confirms
the target migrations table exists and pending migrations exactly match
MIGRATION_RUN_APPROVED_PENDING. TypeORM is invoked with --transaction each so
per-migration transaction=false settings are honored for concurrent index
migrations. If the table is missing, restore the baseline first with the
migration baseline runbook.`);
}

async function auditTarget(env) {
  const config = buildDatabaseConfig(env);
  const pgModule = await loadPgModule();
  const Client = pgModule.Client ?? pgModule.default?.Client;

  if (!Client) {
    throw new Error('Resolved pg module does not export Client');
  }

  const client = new Client(config);
  await client.connect();

  try {
    const result = await runMigrationAudit({
      query: async (sql, params = []) => {
        const queryResult = await client.query(sql, params);
        return queryResult.rows;
      },
    });

    return {
      target: formatMigrationAuditTarget(config),
      ...result,
    };
  } finally {
    await client.end();
  }
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const args = normalizeTypeormCliArgs(rawArgs);

  if (args.includes('--help') || args.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const env = {
    ...readEnvFiles(DEFAULT_ENV_FILES),
    ...process.env,
  };
  const audit = await auditTarget(env);
  const report = audit.report;
  const approvedPendingNames = parseApprovedPendingNames(env.MIGRATION_RUN_APPROVED_PENDING);
  const allowEmptyBaseline = env.MIGRATION_RUN_ALLOW_EMPTY_BASELINE === 'true';

  console.log(`[migration:run] preflight_target=${audit.target}`);
  console.log(
    `[migration:run] preflight_status=${report.status} available=${report.availableCount} applied=${report.appliedCount} pending=${report.pendingNames.length}`,
  );
  console.log(`[migration:run] approved_pending=${approvedPendingNames.length}`);
  console.log(`[migration:run] allow_empty_baseline=${allowEmptyBaseline ? 'true' : 'false'}`);

  if (shouldBlockMigrationRun(report, approvedPendingNames, { allowEmptyBaseline })) {
    console.error(
      '[migration:run] blocked: restore the baseline and set MIGRATION_RUN_APPROVED_PENDING to the exact pending migration names before running migrations. For a confirmed brand-new empty database only, set MIGRATION_RUN_ALLOW_EMPTY_BASELINE=true.',
    );
    process.exit(2);
  }

  const runner = buildTypeormCliRunner(buildMigrationRunArgs(rawArgs), env);
  const child = spawn(runner.command, runner.args, runner.options);

  child.on('error', (error) => {
    console.error(`[migration:run] failed to start: ${error.message}`);
    process.exitCode = 1;
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      console.error(`[migration:run] terminated by ${signal}`);
      process.exitCode = 1;
      return;
    }

    process.exitCode = code ?? 1;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main().catch((error) => {
    console.error(
      `[migration:run] failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    process.exitCode = 1;
  });
}
