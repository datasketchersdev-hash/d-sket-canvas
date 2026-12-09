#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '../..');

export const DEFAULT_SOURCE_PATH = path.join(
  REPO_ROOT,
  'packages/backend/src/migrations/1778100000000-AddMissingForeignKeyIndexes.ts',
);

const quoteIdentifier = (identifier) => `"${String(identifier).replace(/"/g, '""')}"`;
const quoteLiteral = (value) => `'${String(value).replace(/'/g, "''")}'`;
const qualifyTable = (schemaName, tableName) => `${quoteIdentifier(schemaName)}.${quoteIdentifier(tableName)}`;

export function parseForeignKeyIndexes(sourceText) {
  const objectPattern = /{\s*table:\s*'([^']+)'\s*,\s*column:\s*'([^']+)'\s*,\s*indexName:\s*'([^']+)'\s*,?\s*}/g;
  const indexes = [];

  for (const match of sourceText.matchAll(objectPattern)) {
    indexes.push({
      table: match[1],
      column: match[2],
      indexName: match[3],
    });
  }

  if (indexes.length === 0) {
    throw new Error('No FK index definitions found in migration source');
  }

  return indexes;
}

export function buildForeignKeyIndexVerificationSql(indexes, options = {}) {
  const schemaName = options.schemaName ?? 'public';
  const sessionId = options.sessionId ?? '<session-id>';
  const canvasId = options.canvasId ?? '<canvas-id>';
  const meetingTranscriptsTable = qualifyTable(schemaName, 'meeting_transcripts');
  const meetingSessionsTable = qualifyTable(schemaName, 'meeting_sessions');
  const indexNames = indexes.map(({ indexName }) => quoteLiteral(indexName)).join(', ');
  const expectedIndexValues = indexes
    .map(
      ({ table, column, indexName }) =>
        `  (${quoteLiteral(table)}, ${quoteLiteral(column)}, ${quoteLiteral(indexName)})`,
    )
    .join(',\n');
  const tableNames = [...new Set(indexes.map(({ table }) => table))].map(quoteLiteral).join(', ');

  return [
    '-- Verify all FK indexes created by AddMissingForeignKeyIndexes1778100000000.',
    'SELECT tablename, indexname',
    'FROM pg_indexes',
    `WHERE schemaname = ${quoteLiteral(schemaName)}`,
    `  AND indexname IN (${indexNames})`,
    'ORDER BY tablename, indexname;',
    '',
    '-- This should return zero rows after the migration is applied.',
    'WITH expected_indexes(tablename, column_name, indexname) AS (',
    '  VALUES',
    expectedIndexValues,
    ')',
    "SELECT 'missing_or_mismatched_expected_indexes' AS check_name, e.tablename, e.column_name, e.indexname",
    'FROM expected_indexes e',
    'LEFT JOIN pg_namespace ns',
    `  ON ns.nspname = ${quoteLiteral(schemaName)}`,
    'LEFT JOIN pg_class idx',
    '  ON idx.relnamespace = ns.oid',
    ' AND idx.relname = e.indexname',
    " AND idx.relkind = 'i'",
    'LEFT JOIN pg_index i',
    '  ON i.indexrelid = idx.oid',
    'LEFT JOIN pg_class tbl',
    '  ON tbl.oid = i.indrelid',
    ' AND tbl.relnamespace = ns.oid',
    ' AND tbl.relname = e.tablename',
    'LEFT JOIN pg_attribute attr',
    '  ON attr.attrelid = tbl.oid',
    ' AND attr.attname = e.column_name',
    ' AND attr.attnum = ANY(i.indkey)',
    'WHERE idx.oid IS NULL OR tbl.oid IS NULL OR attr.attnum IS NULL',
    'ORDER BY e.tablename, e.indexname;',
    '',
    '-- Capture approximate table sizes with before/after EXPLAIN output.',
    'SELECT c.relname AS table_name, c.reltuples::bigint AS estimated_rows',
    'FROM pg_class c',
    'JOIN pg_namespace n ON n.oid = c.relnamespace',
    `WHERE n.nspname = ${quoteLiteral(schemaName)}`,
    `  AND c.relname IN (${tableNames})`,
    'ORDER BY c.relname;',
    '',
    'EXPLAIN (ANALYZE, BUFFERS)',
    'SELECT *',
    `FROM ${meetingTranscriptsTable}`,
    `WHERE "sessionId" = ${quoteLiteral(sessionId)}`,
    'ORDER BY "startMs" ASC;',
    '',
    'EXPLAIN (ANALYZE, BUFFERS)',
    'SELECT *',
    `FROM ${meetingSessionsTable}`,
    `WHERE "canvasId" = ${quoteLiteral(canvasId)}`,
    'ORDER BY "createdAt" DESC;',
  ].join('\n');
}

function getStringArg(argv, name) {
  const prefix = `${name}=`;
  const equalsArg = argv.find((arg) => arg.startsWith(prefix));
  if (equalsArg) {
    return equalsArg.slice(prefix.length);
  }

  const argIndex = argv.indexOf(name);
  const argValue = argIndex >= 0 ? argv[argIndex + 1] : undefined;
  return argValue && !argValue.startsWith('--') ? argValue : undefined;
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
  return getStringArg(argv, '--source') ?? DEFAULT_SOURCE_PATH;
}

function main() {
  const argv = process.argv.slice(2);

  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(
      'Usage: pnpm migration:fk-index:verify-sql -- --schema <schema-from-migration:audit> [--session-id <sample-session-id>] [--canvas-id <sample-canvas-id>]',
    );
    process.exit(0);
  }

  const sourcePath = getSourcePathArg(argv);
  const schemaName = getSchemaNameArg(argv);
  const indexes = parseForeignKeyIndexes(readFileSync(sourcePath, 'utf8'));
  console.log(
    buildForeignKeyIndexVerificationSql(indexes, {
      ...(schemaName ? { schemaName } : {}),
      ...(getStringArg(argv, '--session-id') ? { sessionId: getStringArg(argv, '--session-id') } : {}),
      ...(getStringArg(argv, '--canvas-id') ? { canvasId: getStringArg(argv, '--canvas-id') } : {}),
    }),
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
