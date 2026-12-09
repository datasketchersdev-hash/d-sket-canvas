import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

import {
  DEFAULT_SOURCE_PATH,
  buildMigrationBaselineInsertSql,
  buildMigrationBaselineRows,
  buildMigrationBaselineTableSql,
  parseRegisteredMigrationNames,
} from './baseline-list.mjs';

const source = readFileSync('packages/backend/src/migrations/index.ts', 'utf8');

describe('migration baseline list script', () => {
  it('uses a repo-root absolute default source path', () => {
    assert.ok(DEFAULT_SOURCE_PATH.endsWith('packages/backend/src/migrations/index.ts'));
    assert.ok(DEFAULT_SOURCE_PATH.startsWith('/'));
  });

  it('extracts registered migration names from the active migration array', () => {
    const names = parseRegisteredMigrationNames(source);

    assert.equal(names.length, 43);
    assert.equal(names[0], 'InitialSchema1706500000000');
    assert.equal(names.at(-1), 'AddCanvasBetaAccess1778700000000');
  });

  it('derives TypeORM timestamp/name rows from migration class names', () => {
    const rows = buildMigrationBaselineRows([
      'InitialSchema1706500000000',
      'AddMissingForeignKeyIndexes1778100000000',
    ]);

    assert.deepEqual(rows, [
      { timestamp: 1706500000000, name: 'InitialSchema1706500000000' },
      { timestamp: 1778100000000, name: 'AddMissingForeignKeyIndexes1778100000000' },
    ]);
  });

  it('prints commented INSERT candidates and safe restore DDL', () => {
    const rows = [{ timestamp: 1706500000000, name: "InitialSchemaO'Hare1706500000000" }];
    const ddl = buildMigrationBaselineTableSql({ schemaName: 'canvas' });
    const inserts = buildMigrationBaselineInsertSql(rows, { schemaName: 'canvas' });

    assert.match(ddl, /CREATE TABLE IF NOT EXISTS "canvas"\."migrations"/);
    assert.match(ddl, /"id" SERIAL PRIMARY KEY/);
    assert.match(inserts, /^-- INSERT INTO "canvas"\."migrations"/m);
    assert.match(inserts, /O''Hare/);
    assert.doesNotMatch(inserts, /^INSERT INTO/m);
  });

  it('prints SQL modes with comment-only notices so captured files stay reviewable as SQL', () => {
    const restoreResult = spawnSync(
      process.execPath,
      ['scripts/migrations/baseline-list.mjs', '--restore-sql', '--schema', 'canvas'],
      { encoding: 'utf8' },
    );
    const sqlResult = spawnSync(
      process.execPath,
      ['scripts/migrations/baseline-list.mjs', '--sql', '--schema', 'canvas'],
      { encoding: 'utf8' },
    );

    assert.equal(restoreResult.status, 0, restoreResult.stderr);
    assert.equal(sqlResult.status, 0, sqlResult.stderr);
    assert.match(restoreResult.stdout, /^-- \[migration:baseline:list\] Review these rows/m);
    assert.match(sqlResult.stdout, /^-- \[migration:baseline:list\] Review these rows/m);
    assert.doesNotMatch(restoreResult.stdout, /^\[migration:baseline:list\]/m);
    assert.doesNotMatch(sqlResult.stdout, /^\[migration:baseline:list\]/m);
    assert.match(restoreResult.stdout, /CREATE TABLE IF NOT EXISTS "canvas"\."migrations"/);
    assert.doesNotMatch(sqlResult.stdout, /CREATE TABLE IF NOT EXISTS/);
    assert.match(sqlResult.stdout, /^-- INSERT INTO "canvas"\."migrations"/m);
  });
});
