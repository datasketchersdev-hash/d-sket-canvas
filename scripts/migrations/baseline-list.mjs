#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');

export const DEFAULT_SOURCE_PATH = path.join(REPO_ROOT, 'packages/backend/src/migrations/index.ts');

const quoteIdentifier = (identifier) => `"${String(identifier).replace(/"/g, '""')}"`;
const quoteSqlLiteral = (value) => `'${String(value).replace(/'/g, "''")}'`;

export function parseRegisteredMigrationNames(sourceText) {
  const arrayMatch = String(sourceText).match(/export const migrations = \[([\s\S]*?)\];/);
  if (!arrayMatch) {
    throw new Error('Cannot find exported migrations array');
  }

  const names = arrayMatch[1]
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/,$/, ''))
    .filter((line) => line && !line.startsWith('//'));

  if (names.length === 0) {
    throw new Error('No registered migrations found');
  }

  return names;
}

export function buildMigrationBaselineRows(registeredNames) {
  return registeredNames.map((name) => {
    const timestampMatch = name.match(/(\d{13})$/);
    if (!timestampMatch) {
      throw new Error(`Cannot derive migration timestamp from ${name}`);
    }

    return {
      timestamp: Number(timestampMatch[1]),
      name,
    };
  });
}

export function buildMigrationBaselineInsertSql(rows, options = {}) {
  const schemaName = options.schemaName ?? 'public';
  const tableName = options.tableName ?? 'migrations';
  const qualifiedTable = `${quoteIdentifier(schemaName)}.${quoteIdentifier(tableName)}`;

  return [
    '-- Review before executing; uncomment only approved baseline rows.',
    '-- Keep rows for migrations already represented in the target schema.',
    ...rows.map(
      (row) =>
        `-- INSERT INTO ${qualifiedTable} ("timestamp", "name") VALUES (${row.timestamp}, ${quoteSqlLiteral(row.name)});`,
    ),
  ].join('\n');
}

export function buildMigrationBaselineTableSql(options = {}) {
  const schemaName = options.schemaName ?? 'public';
  const tableName = options.tableName ?? 'migrations';
  const qualifiedTable = `${quoteIdentifier(schemaName)}.${quoteIdentifier(tableName)}`;

  return [
    '-- TypeORM migration tracking table shape. Review before executing.',
    `CREATE TABLE IF NOT EXISTS ${qualifiedTable} (`,
    '  "id" SERIAL PRIMARY KEY,',
    '  "timestamp" bigint NOT NULL,',
    '  "name" character varying NOT NULL',
    ');',
  ].join('\n');
}

function formatNoticeLine(message, format) {
  return format === 'sql' || format === 'restore-sql' ? `-- ${message}` : message;
}

function getSchemaNameArg(argv) {
  const schemaEqualsArg = argv.find((arg) => arg.startsWith('--schema='));
  if (schemaEqualsArg) {
    return schemaEqualsArg.slice('--schema='.length);
  }

  const schemaArgIndex = argv.indexOf('--schema');
  const schemaArgValue = schemaArgIndex >= 0 ? argv[schemaArgIndex + 1] : undefined;
  return schemaArgValue && !schemaArgValue.startsWith('--') ? schemaArgValue : undefined;
}

function getSourcePathArg(argv) {
  const sourceArgIndex = argv.indexOf('--source');
  const sourceArgValue = sourceArgIndex >= 0 ? argv[sourceArgIndex + 1] : undefined;
  return sourceArgValue && !sourceArgValue.startsWith('--') ? sourceArgValue : DEFAULT_SOURCE_PATH;
}

function main() {
  const argv = process.argv.slice(2);

  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage: pnpm migration:baseline:list [-- --sql|--restore-sql --schema <schema-from-migration:audit>]');
    process.exit(0);
  }

  const schemaName = getSchemaNameArg(argv);
  const schemaOptions = schemaName ? { schemaName } : {};
  const rows = buildMigrationBaselineRows(
    parseRegisteredMigrationNames(readFileSync(getSourcePathArg(argv), 'utf8')),
  );
  const format = argv.includes('--restore-sql') ? 'restore-sql' : argv.includes('--sql') ? 'sql' : 'csv';

  console.log(
    formatNoticeLine(
      `[migration:baseline:list] Review these rows before restoring ${schemaName ?? 'public'}.migrations.`,
      format,
    ),
  );
  console.log(
    formatNoticeLine(
      '[migration:baseline:list] Include only migrations already represented in the target schema.',
      format,
    ),
  );

  if (format === 'restore-sql') {
    console.log(buildMigrationBaselineTableSql(schemaOptions));
    console.log(buildMigrationBaselineInsertSql(rows, schemaOptions));
    return;
  }

  if (format === 'sql') {
    console.log(buildMigrationBaselineInsertSql(rows, schemaOptions));
    return;
  }

  console.log('timestamp,name');
  for (const row of rows) {
    console.log(`${row.timestamp},${row.name}`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
