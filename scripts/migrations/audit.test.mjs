import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildDatabaseConfig,
  formatMigrationAuditTarget,
  runMigrationAudit,
} from './audit.mjs';

describe('migration audit script', () => {
  it('builds a redacted DATABASE_URL target without leaking credentials or query params', () => {
    const config = buildDatabaseConfig({
      DATABASE_URL: 'postgresql://canvas:secret@example.com:5432/canvas_dev?sslmode=require',
    });

    assert.equal(config.connectionString, 'postgresql://canvas:secret@example.com:5432/canvas_dev?sslmode=require');
    assert.equal(formatMigrationAuditTarget(config), 'postgresql://canvas:***@example.com:5432/canvas_dev');
  });

  it('builds split database config with safe defaults', () => {
    const config = buildDatabaseConfig({
      DATABASE_HOST: 'db.local',
      DATABASE_PORT: '6543',
      DATABASE_NAME: 'canvas_dev',
      DATABASE_USER: 'canvas',
      DATABASE_PASSWORD: 'secret',
      DATABASE_SSL: 'false',
    });

    assert.deepEqual(config, {
      host: 'db.local',
      port: 6543,
      database: 'canvas_dev',
      user: 'canvas',
      password: 'secret',
      ssl: false,
    });
    assert.equal(formatMigrationAuditTarget(config), 'postgresql://canvas@db.local:6543/canvas_dev');
  });

  it('reports a missing migrations table without requiring ts-node or TypeORM', async () => {
    const queries = [];
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000', 'AddMissingForeignKeyIndexes1778100000000'],
      query: async (sql, params) => {
        queries.push({ sql, params });

        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'canvas' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: null }];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.schemaName, 'canvas');
    assert.equal(result.report.status, 'missing_table');
    assert.equal(result.report.availableCount, 2);
    assert.equal(result.report.appliedCount, 0);
    assert.deepEqual(result.report.pendingNames, [
      'InitialSchema1706500000000',
      'AddMissingForeignKeyIndexes1778100000000',
    ]);
    assert.deepEqual(
      queries.filter((entry) => entry.sql === 'SELECT to_regclass($1) AS regclass').map((entry) => entry.params),
      [['canvas.migrations'], ['canvas.typeorm_metadata']],
    );
  });

  it('uses a schema-qualified migrations query when the table exists', async () => {
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000', 'AddMissingForeignKeyIndexes1778100000000'],
      query: async (sql, params) => {
        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'tenant"schema' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: params[0].endsWith('.migrations') ? params[0] : null }];
        }

        if (sql === 'SELECT name FROM "tenant""schema"."migrations" ORDER BY timestamp ASC') {
          return [{ name: 'InitialSchema1706500000000' }];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.schemaName, 'tenant"schema');
    assert.equal(result.report.status, 'pending_migrations');
    assert.equal(result.report.emptyBaseline, false);
    assert.deepEqual(result.report.pendingNames, ['AddMissingForeignKeyIndexes1778100000000']);
  });

  it('flags an empty tracking table as an unsafe empty baseline', async () => {
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000', 'AddMissingForeignKeyIndexes1778100000000'],
      query: async (sql, params) => {
        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'canvas' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: params[0].endsWith('.migrations') ? params[0] : null }];
        }

        if (sql === 'SELECT name FROM "canvas"."migrations" ORDER BY timestamp ASC') {
          return [];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.report.status, 'pending_migrations');
    assert.equal(result.report.availableCount, 2);
    assert.equal(result.report.appliedCount, 0);
    assert.equal(result.report.migrationTableRowCount, 0);
    assert.equal(result.report.emptyBaseline, true);
    assert.deepEqual(result.report.pendingNames, [
      'InitialSchema1706500000000',
      'AddMissingForeignKeyIndexes1778100000000',
    ]);
  });

  it('reports applied migration rows that are not in the active registry', async () => {
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000'],
      query: async (sql, params) => {
        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'canvas' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: params[0].endsWith('.migrations') ? params[0] : null }];
        }

        if (sql === 'SELECT name FROM "canvas"."migrations" ORDER BY timestamp ASC') {
          return [
            { name: 'InitialSchema1706500000000' },
            { name: 'RemovedLegacyMigration1706400000000' },
          ];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.report.status, 'unknown_applied_migrations');
    assert.equal(result.report.appliedCount, 2);
    assert.equal(result.report.migrationTableRowCount, 2);
    assert.deepEqual(result.report.pendingNames, []);
    assert.deepEqual(result.report.unknownAppliedNames, ['RemovedLegacyMigration1706400000000']);
  });

  it('reports duplicate applied migration rows as a malformed tracking table', async () => {
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000'],
      query: async (sql, params) => {
        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'canvas' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: params[0].endsWith('.migrations') ? params[0] : null }];
        }

        if (sql === 'SELECT name FROM "canvas"."migrations" ORDER BY timestamp ASC') {
          return [
            { name: 'InitialSchema1706500000000' },
            { name: 'InitialSchema1706500000000' },
          ];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.report.status, 'duplicate_applied_migrations');
    assert.equal(result.report.appliedCount, 2);
    assert.equal(result.report.migrationTableRowCount, 2);
    assert.deepEqual(result.report.pendingNames, []);
    assert.deepEqual(result.report.duplicateAppliedNames, ['InitialSchema1706500000000']);
  });

  it('reports malformed applied migration rows that do not have a usable name', async () => {
    const result = await runMigrationAudit({
      availableNames: ['InitialSchema1706500000000'],
      query: async (sql, params) => {
        if (sql === 'SELECT current_schema() AS schema') {
          return [{ schema: 'canvas' }];
        }

        if (sql === 'SELECT to_regclass($1) AS regclass') {
          return [{ regclass: params[0].endsWith('.migrations') ? params[0] : null }];
        }

        if (sql === 'SELECT name FROM "canvas"."migrations" ORDER BY timestamp ASC') {
          return [{ name: null }];
        }

        throw new Error(`Unexpected query: ${sql}`);
      },
    });

    assert.equal(result.report.status, 'invalid_applied_migration_rows');
    assert.equal(result.report.appliedCount, 0);
    assert.equal(result.report.migrationTableRowCount, 1);
    assert.equal(result.report.invalidAppliedRowCount, 1);
    assert.deepEqual(result.report.pendingNames, ['InitialSchema1706500000000']);
  });
});
