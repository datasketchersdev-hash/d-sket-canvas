import {
  buildMigrationAuditReport,
  buildMigrationBaselineTableSql,
  buildMigrationBaselineRows,
  buildMigrationBaselineInsertSql,
  formatMigrationAuditTarget,
  renderMigrationSchemaDiffSql,
  resolveMigrationSchemaName,
} from '../migration-audit.util';
import { migrations } from '../index';

describe('buildMigrationAuditReport', () => {
  it('marks the audit as missing_table when TypeORM migration tracking is absent', () => {
    const report = buildMigrationAuditReport(
      'migrations',
      ['InitialSchema1706500000000', 'AddAuthTables1706600000000'],
      [],
      false,
    );

    expect(report).toEqual({
      status: 'missing_table',
      migrationTableName: 'migrations',
      typeormMetadataTableName: 'typeorm_metadata',
      typeormMetadataTableExists: false,
      availableCount: 2,
      appliedCount: 0,
      pendingNames: ['InitialSchema1706500000000', 'AddAuthTables1706600000000'],
    });
  });

  it('lists only migrations not recorded in the migration table and records metadata table presence', () => {
    const report = buildMigrationAuditReport(
      'migrations',
      ['InitialSchema1706500000000', 'AddAuthTables1706600000000'],
      ['InitialSchema1706500000000'],
      true,
      true,
    );

    expect(report.status).toBe('pending_migrations');
    expect(report.pendingNames).toEqual(['AddAuthTables1706600000000']);
    expect(report.typeormMetadataTableName).toBe('typeorm_metadata');
    expect(report.typeormMetadataTableExists).toBe(true);
  });

  it('marks the audit as ok when all active migrations are recorded', () => {
    const report = buildMigrationAuditReport(
      'migrations',
      ['InitialSchema1706500000000'],
      ['InitialSchema1706500000000'],
      true,
    );

    expect(report.status).toBe('ok');
    expect(report.pendingNames).toEqual([]);
  });
});

describe('formatMigrationAuditTarget', () => {
  it('redacts credentials when formatting a DATABASE_URL target', () => {
    const target = formatMigrationAuditTarget({
      url: 'postgresql://audit_user:super-secret@db.example.com:5432/dsket?sslmode=require',
    });

    expect(target).toBe('postgresql://audit_user:***@db.example.com:5432/dsket');
    expect(target).not.toContain('super-secret');
    expect(target).not.toContain('sslmode=require');
  });

  it('formats split database environment variables without exposing a password', () => {
    const target = formatMigrationAuditTarget({
      host: '127.0.0.1',
      port: 5433,
      database: 'dsket_local',
      username: 'postgres',
      password: 'postgres-password',
    });

    expect(target).toBe('postgresql://postgres@127.0.0.1:5433/dsket_local');
    expect(target).not.toContain('postgres-password');
  });
});

describe('resolveMigrationSchemaName', () => {
  it('uses an explicitly configured TypeORM schema before the connection current schema', () => {
    expect(resolveMigrationSchemaName({ schema: 'configured_schema' }, 'connection_schema')).toBe(
      'configured_schema',
    );
  });

  it('falls back to the connection current schema before public', () => {
    expect(resolveMigrationSchemaName({}, 'canvas')).toBe('canvas');
    expect(resolveMigrationSchemaName({}, '')).toBe('public');
  });
});

describe('buildMigrationBaselineRows', () => {
  it('extracts TypeORM migration table timestamp/name rows from active migration names', () => {
    const rows = buildMigrationBaselineRows([
      'InitialSchema1706500000000',
      'AddMissingForeignKeyIndexes1778100000000',
    ]);

    expect(rows).toEqual([
      { timestamp: 1706500000000, name: 'InitialSchema1706500000000' },
      { timestamp: 1778100000000, name: 'AddMissingForeignKeyIndexes1778100000000' },
    ]);
  });

  it('rejects migration names without a trailing timestamp', () => {
    expect(() => buildMigrationBaselineRows(['MissingTimestamp'])).toThrow(
      'Cannot derive migration timestamp from MissingTimestamp',
    );
  });

  it('renders reviewed baseline rows as commented INSERT candidates', () => {
    const sql = buildMigrationBaselineInsertSql(
      [
        { timestamp: 1706500000000, name: 'InitialSchema1706500000000' },
        { timestamp: 1778100000000, name: "AddO'Hare1778100000000" },
      ],
      { schemaName: 'public', tableName: 'migrations' },
    );

    expect(sql).toContain('-- Review before executing; uncomment only approved baseline rows.');
    expect(sql).toContain(
      '-- INSERT INTO "public"."migrations" ("timestamp", "name") VALUES (1706500000000, \'InitialSchema1706500000000\');',
    );
    expect(sql).toContain("AddO''Hare1778100000000");
    expect(sql).not.toMatch(/^INSERT INTO/m);
  });

  it('renders the TypeORM-compatible migrations table DDL for baseline restore', () => {
    const sql = buildMigrationBaselineTableSql({ schemaName: 'public', tableName: 'migrations' });

    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "public"."migrations"');
    expect(sql).toContain('"id" SERIAL PRIMARY KEY');
    expect(sql).toContain('"timestamp" bigint NOT NULL');
    expect(sql).toContain('"name" character varying NOT NULL');
    expect(sql).not.toContain('DROP TABLE');
  });
});

describe('renderMigrationSchemaDiffSql', () => {
  it('prints an explicit no-change message when TypeORM reports no schema diff', () => {
    expect(renderMigrationSchemaDiffSql([])).toBe('[migration:schema:log] no schema changes detected.');
  });

  it('renders schema diff queries as executable semicolon-terminated SQL', () => {
    const sql = renderMigrationSchemaDiffSql([
      { query: 'CREATE INDEX "idx_example" ON "examples" ("ownerId")' },
      { query: 'ALTER TABLE "examples" ADD "archivedAt" TIMESTAMP;' },
    ]);

    expect(sql).toBe(
      [
        '-- Review generated schema diff before executing manually.',
        'CREATE INDEX "idx_example" ON "examples" ("ownerId");',
        'ALTER TABLE "examples" ADD "archivedAt" TIMESTAMP;',
      ].join('\n'),
    );
  });
});

describe('migration registry metadata', () => {
  it('gives every registered migration an explicit TypeORM table name', () => {
    const missingNames = migrations
      .map(Migration => new Migration())
      .filter(migration => (migration as { name?: string }).name !== migration.constructor.name)
      .map(migration => migration.constructor.name);

    expect(missingNames).toEqual([]);
  });
});
