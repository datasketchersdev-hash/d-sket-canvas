#!/usr/bin/env node

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { parseRegisteredMigrationNames } from './baseline-list.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');
const DEFAULT_SOURCE_PATH = path.join(REPO_ROOT, 'packages/backend/src/migrations/index.ts');
export const DEFAULT_ENV_FILES = [
  path.join(REPO_ROOT, '.env'),
  path.join(REPO_ROOT, 'packages/backend/.env'),
];

const toNonEmptyString = (value) =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const quoteIdentifier = (identifier) => `"${String(identifier).replace(/"/g, '""')}"`;

export function parseEnvFileText(text) {
  const env = {};

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();

    if (!line || line.startsWith('#')) {
      continue;
    }

    const separatorIndex = line.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    let value = line.slice(separatorIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    env[key] = value;
  }

  return env;
}

export function readEnvFiles(paths) {
  return paths.reduce((merged, envPath) => {
    if (!existsSync(envPath)) {
      return merged;
    }

    return {
      ...merged,
      ...parseEnvFileText(readFileSync(envPath, 'utf8')),
    };
  }, {});
}

export function buildDatabaseConfig(env) {
  if (toNonEmptyString(env.DATABASE_URL)) {
    return {
      connectionString: env.DATABASE_URL,
      ssl:
        env.DATABASE_SSL === 'true'
          ? { rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
          : false,
    };
  }

  return {
    host: env.DATABASE_HOST || 'localhost',
    port: Number.parseInt(env.DATABASE_PORT || '5432', 10),
    database: env.DATABASE_NAME || 'dsket_canvas',
    user: env.DATABASE_USER || 'postgres',
    password: env.DATABASE_PASSWORD || '',
    ssl:
      env.DATABASE_SSL === 'true'
        ? { rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' }
        : false,
  };
}

export function formatMigrationAuditTarget(config) {
  const connectionString = toNonEmptyString(config.connectionString);
  if (connectionString) {
    try {
      const parsed = new URL(connectionString);
      const username = parsed.username ? `${parsed.username}:***@` : '';
      const port = parsed.port ? `:${parsed.port}` : '';
      return `${parsed.protocol}//${username}${parsed.hostname}${port}${parsed.pathname || ''}`;
    } catch {
      return '(unparseable DATABASE_URL)';
    }
  }

  const host = toNonEmptyString(config.host) ?? 'localhost';
  const username = toNonEmptyString(config.user);
  const database = toNonEmptyString(config.database) ?? '(database unset)';
  const port = Number.isFinite(config.port) ? `:${config.port}` : '';
  const auth = username ? `${username}@` : '';

  return `postgresql://${auth}${host}${port}/${database}`;
}

function buildMigrationAuditReport(
  migrationTableName,
  availableNames,
  appliedNames,
  tableExists,
  typeormMetadataTableExists = false,
  migrationTableRowCount = appliedNames.length,
) {
  const invalidAppliedRowCount = Math.max(0, migrationTableRowCount - appliedNames.length);
  const appliedNameSet = new Set(appliedNames);
  const availableNameSet = new Set(availableNames);
  const pendingNames = availableNames.filter((name) => !appliedNameSet.has(name));
  const unknownAppliedNames = [...new Set(appliedNames.filter((name) => !availableNameSet.has(name)))];
  const duplicateAppliedNames = appliedNames.filter(
    (name, index) => appliedNames.indexOf(name) !== index,
  );
  const uniqueDuplicateAppliedNames = [...new Set(duplicateAppliedNames)];
  const emptyBaseline =
    tableExists &&
    appliedNames.length === 0 &&
    availableNames.length > 0 &&
    pendingNames.length === availableNames.length;

  if (!tableExists) {
    return {
      status: 'missing_table',
      migrationTableName,
      typeormMetadataTableName: 'typeorm_metadata',
      typeormMetadataTableExists,
      availableCount: availableNames.length,
      appliedCount: 0,
      migrationTableRowCount: 0,
      invalidAppliedRowCount: 0,
      emptyBaseline: false,
      unknownAppliedNames: [],
      duplicateAppliedNames: [],
      pendingNames: availableNames,
    };
  }

  return {
    status:
      invalidAppliedRowCount > 0
        ? 'invalid_applied_migration_rows'
        : uniqueDuplicateAppliedNames.length > 0
        ? 'duplicate_applied_migrations'
        : unknownAppliedNames.length > 0
        ? 'unknown_applied_migrations'
        : pendingNames.length > 0
          ? 'pending_migrations'
          : 'ok',
    migrationTableName,
    typeormMetadataTableName: 'typeorm_metadata',
    typeormMetadataTableExists,
    availableCount: availableNames.length,
    appliedCount: appliedNames.length,
    migrationTableRowCount,
    invalidAppliedRowCount,
    emptyBaseline,
    unknownAppliedNames,
    duplicateAppliedNames: uniqueDuplicateAppliedNames,
    pendingNames,
  };
}

export async function runMigrationAudit(options) {
  const migrationTableName = options.migrationTableName ?? 'migrations';
  const typeormMetadataTableName = 'typeorm_metadata';
  const availableNames =
    options.availableNames ??
    parseRegisteredMigrationNames(readFileSync(options.sourcePath ?? DEFAULT_SOURCE_PATH, 'utf8'));

  const currentSchemaRows = await options.query('SELECT current_schema() AS schema');
  const schemaName = toNonEmptyString(currentSchemaRows[0]?.schema) ?? 'public';
  const qualifiedName = `${schemaName}.${migrationTableName}`;
  const qualifiedMetadataName = `${schemaName}.${typeormMetadataTableName}`;

  const regclassRows = await options.query('SELECT to_regclass($1) AS regclass', [qualifiedName]);
  const tableExists = regclassRows[0]?.regclass != null;
  const metadataRegclassRows = await options.query('SELECT to_regclass($1) AS regclass', [
    qualifiedMetadataName,
  ]);
  const metadataTableExists = metadataRegclassRows[0]?.regclass != null;

  const appliedRows = tableExists
    ? await options.query(
        `SELECT name FROM ${quoteIdentifier(schemaName)}.${quoteIdentifier(migrationTableName)} ORDER BY timestamp ASC`,
      )
    : [];
  const appliedNames = appliedRows.map((row) => row.name).filter((name) => typeof name === 'string');

  return {
    schemaName,
    report: buildMigrationAuditReport(
      migrationTableName,
      availableNames,
      appliedNames,
      tableExists,
      metadataTableExists,
      appliedRows.length,
    ),
  };
}

function findPnpmPackagePackageJson(packageName) {
  const pnpmStore = path.join(REPO_ROOT, 'node_modules/.pnpm');
  if (!existsSync(pnpmStore)) {
    return undefined;
  }

  const candidates = readdirSync(pnpmStore)
    .filter((entry) => entry === packageName || entry.startsWith(`${packageName}@`))
    .map((entry) => path.join(pnpmStore, entry, 'node_modules', packageName, 'package.json'))
    .filter((packageJsonPath) => existsSync(packageJsonPath))
    .sort();

  return candidates.at(-1);
}

export async function loadPgModule() {
  try {
    return await import('pg');
  } catch {
    // Continue with explicit resolvers below.
  }

  const backendPackageJson = path.join(REPO_ROOT, 'packages/backend/package.json');
  try {
    const backendRequire = createRequire(backendPackageJson);
    return await import(pathToFileURL(backendRequire.resolve('pg')).href);
  } catch {
    // Continue with pnpm virtual store fallback for partially linked workspaces.
  }

  const pnpmPackageJson = findPnpmPackagePackageJson('pg');
  if (pnpmPackageJson) {
    const pnpmRequire = createRequire(pnpmPackageJson);
    return await import(pathToFileURL(pnpmRequire.resolve('pg')).href);
  }

  throw new Error('Cannot resolve pg. Run pnpm install before migration:audit.');
}

function printAuditResult(target, schemaName, report) {
  console.log(`[migration:audit] target=${target}`);
  console.log(`[migration:audit] table=${schemaName}.${report.migrationTableName}`);
  console.log(
    `[migration:audit] metadata_table=${schemaName}.${report.typeormMetadataTableName} exists=${report.typeormMetadataTableExists}`,
  );
  console.log(
    `[migration:audit] status=${report.status} available=${report.availableCount} applied=${report.appliedCount} pending=${report.pendingNames.length}`,
  );
  console.log(`[migration:audit] migration_table_rows=${report.migrationTableRowCount}`);

  if (report.emptyBaseline) {
    console.log('[migration:audit] empty_baseline=true');
  }

  if (report.pendingNames.length > 0) {
    console.log('[migration:audit] pending migrations:');
    for (const name of report.pendingNames) {
      console.log(`- ${name}`);
    }
  }

  if ((report.unknownAppliedNames ?? []).length > 0) {
    console.log('[migration:audit] unknown applied migrations:');
    for (const name of report.unknownAppliedNames) {
      console.log(`- ${name}`);
    }
  }

  if ((report.duplicateAppliedNames ?? []).length > 0) {
    console.log('[migration:audit] duplicate applied migrations:');
    for (const name of report.duplicateAppliedNames) {
      console.log(`- ${name}`);
    }
  }

  if (Number(report.invalidAppliedRowCount) > 0) {
    console.log(`[migration:audit] invalid_applied_rows=${report.invalidAppliedRowCount}`);
  }

  if (report.status === 'missing_table') {
    console.error(
      '[migration:audit] TypeORM migration table is missing. Do not run migration:run until the production/staging baseline is agreed and recorded.',
    );
  }

  if (report.emptyBaseline) {
    console.error(
      '[migration:audit] TypeORM migration table is empty while every active migration is pending. Treat this as an un-restored baseline, not as approval to run all migrations.',
    );
  }

  if ((report.unknownAppliedNames ?? []).length > 0) {
    console.error(
      '[migration:audit] TypeORM migration table contains rows that are not in the active migration registry. Resolve the registry/history mismatch before running migrations.',
    );
  }

  if ((report.duplicateAppliedNames ?? []).length > 0) {
    console.error(
      '[migration:audit] TypeORM migration table contains duplicate migration names. Resolve the tracking table before running migrations.',
    );
  }

  if (Number(report.invalidAppliedRowCount) > 0) {
    console.error(
      '[migration:audit] TypeORM migration table contains rows without a usable migration name. Resolve the tracking table before running migrations.',
    );
  }
}

function printUsage() {
  console.log(`Usage: pnpm migration:audit

Reads .env and packages/backend/.env, then checks the target PostgreSQL
migrations table without requiring ts-node or TypeORM runtime loading.`);
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    printUsage();
    process.exit(0);
  }

  const env = {
    ...readEnvFiles(DEFAULT_ENV_FILES),
    ...process.env,
  };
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

    printAuditResult(formatMigrationAuditTarget(config), result.schemaName, result.report);

    if (result.report.status === 'missing_table') {
      process.exitCode = 2;
      return;
    }

    if (
      result.report.status === 'pending_migrations' ||
      result.report.status === 'unknown_applied_migrations' ||
      result.report.status === 'duplicate_applied_migrations' ||
      result.report.status === 'invalid_applied_migration_rows'
    ) {
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void main().catch((error) => {
    console.error(
      `[migration:audit] failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );
    process.exitCode = 1;
  });
}
