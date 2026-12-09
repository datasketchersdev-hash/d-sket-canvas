import { DataSource, DataSourceOptions } from 'typeorm';
import { dataSourceOptions } from '../common/config/data-source';
import {
  buildMigrationAuditReport,
  formatMigrationAuditTarget,
  resolveMigrationSchemaName,
} from './migration-audit.util';

type MigrationTableRow = {
  name: string;
};

type RegclassRow = {
  regclass: string | null;
};

type CurrentSchemaRow = {
  schema: string | null;
};

type AuditDataSourceOptions = DataSourceOptions & {
  installExtensions?: boolean;
};

const auditDataSource = new DataSource({
  ...dataSourceOptions,
  installExtensions: false,
  logging: false,
} as AuditDataSourceOptions);

const quoteIdentifier = (identifier: string): string => `"${identifier.replace(/"/g, '""')}"`;

const getMigrationTableName = (): string => {
  const tableName = auditDataSource.options.migrationsTableName;
  return typeof tableName === 'string' && tableName.length > 0 ? tableName : 'migrations';
};

const getAvailableMigrationNames = (): string[] =>
  auditDataSource.migrations
    .map(migration => migration.name)
    .filter((name): name is string => typeof name === 'string' && name.length > 0);

const main = async (): Promise<void> => {
  await auditDataSource.initialize();

  try {
    const migrationTableName = getMigrationTableName();
    const currentSchemaRows = (await auditDataSource.query(
      'SELECT current_schema() AS schema',
    )) as CurrentSchemaRow[];
    const schemaName = resolveMigrationSchemaName(
      auditDataSource.options as { schema?: unknown },
      currentSchemaRows[0]?.schema ?? undefined,
    );
    const qualifiedName = `${schemaName}.${migrationTableName}`;
    const typeormMetadataTableName = 'typeorm_metadata';
    const qualifiedMetadataName = `${schemaName}.${typeormMetadataTableName}`;
    const availableNames = getAvailableMigrationNames();

    console.log(`[migration:audit] target=${formatMigrationAuditTarget(auditDataSource.options)}`);

    const regclassRows = (await auditDataSource.query('SELECT to_regclass($1) AS regclass', [
      qualifiedName,
    ])) as RegclassRow[];
    const tableExists = regclassRows[0]?.regclass != null;
    const metadataRegclassRows = (await auditDataSource.query('SELECT to_regclass($1) AS regclass', [
      qualifiedMetadataName,
    ])) as RegclassRow[];
    const metadataTableExists = metadataRegclassRows[0]?.regclass != null;

    const appliedRows = tableExists
      ? ((await auditDataSource.query(
          `SELECT name FROM ${quoteIdentifier(schemaName)}.${quoteIdentifier(migrationTableName)} ORDER BY timestamp ASC`,
        )) as MigrationTableRow[])
      : [];
    const appliedNames = appliedRows.map(row => row.name);

    const report = buildMigrationAuditReport(
      migrationTableName,
      availableNames,
      appliedNames,
      tableExists,
      metadataTableExists,
    );

    console.log(`[migration:audit] table=${schemaName}.${report.migrationTableName}`);
    console.log(
      `[migration:audit] metadata_table=${schemaName}.${report.typeormMetadataTableName} exists=${report.typeormMetadataTableExists}`,
    );
    console.log(
      `[migration:audit] status=${report.status} available=${report.availableCount} applied=${report.appliedCount} pending=${report.pendingNames.length}`,
    );

    if (report.pendingNames.length > 0) {
      console.log('[migration:audit] pending migrations:');
      for (const name of report.pendingNames) {
        console.log(`- ${name}`);
      }
    }

    if (report.status === 'missing_table') {
      console.error(
        '[migration:audit] TypeORM migration table is missing. Do not run migration:run until the production/staging baseline is agreed and recorded.',
      );
      process.exitCode = 2;
      return;
    }

    if (report.status === 'pending_migrations') {
      process.exitCode = 1;
    }
  } finally {
    if (auditDataSource.isInitialized) {
      await auditDataSource.destroy();
    }
  }
};

void main().catch(error => {
  console.error(
    `[migration:audit] failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
  );
  process.exitCode = 1;
});
