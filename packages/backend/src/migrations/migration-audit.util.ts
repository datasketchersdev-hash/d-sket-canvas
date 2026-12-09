export type MigrationAuditStatus = 'ok' | 'missing_table' | 'pending_migrations';

export interface MigrationAuditReport {
  status: MigrationAuditStatus;
  migrationTableName: string;
  typeormMetadataTableName: string;
  typeormMetadataTableExists: boolean;
  availableCount: number;
  appliedCount: number;
  pendingNames: string[];
}

export interface MigrationBaselineRow {
  timestamp: number;
  name: string;
}

export interface MigrationSchemaDiffQuery {
  query: string;
}

interface MigrationBaselineInsertOptions {
  schemaName?: string;
  tableName?: string;
}

interface MigrationAuditTargetOptions {
  url?: unknown;
  host?: unknown;
  port?: unknown;
  database?: unknown;
  username?: unknown;
  password?: unknown;
}

interface MigrationSchemaOptions {
  schema?: unknown;
}

const toNonEmptyString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const quoteIdentifier = (identifier: string): string => `"${identifier.replace(/"/g, '""')}"`;

const quoteSqlLiteral = (value: string): string => `'${value.replace(/'/g, "''")}'`;

export const formatMigrationAuditTarget = (options: MigrationAuditTargetOptions): string => {
  const url = toNonEmptyString(options.url);
  if (url) {
    try {
      const parsed = new URL(url);
      const username = parsed.username ? `${parsed.username}:***@` : '';
      const port = parsed.port ? `:${parsed.port}` : '';
      const pathname = parsed.pathname || '';
      return `${parsed.protocol}//${username}${parsed.hostname}${port}${pathname}`;
    } catch {
      return '(unparseable DATABASE_URL)';
    }
  }

  const host = toNonEmptyString(options.host) ?? 'localhost';
  const username = toNonEmptyString(options.username);
  const database = toNonEmptyString(options.database) ?? '(database unset)';
  const port = typeof options.port === 'number' ? `:${options.port}` : '';
  const auth = username ? `${username}@` : '';

  return `postgresql://${auth}${host}${port}/${database}`;
};

export const resolveMigrationSchemaName = (
  options: MigrationSchemaOptions,
  currentSchema: string | undefined,
): string => toNonEmptyString(options.schema) ?? toNonEmptyString(currentSchema) ?? 'public';

export const buildMigrationBaselineRows = (availableNames: string[]): MigrationBaselineRow[] =>
  availableNames.map((name) => {
    const timestampMatch = name.match(/(\d{13})$/);
    if (!timestampMatch) {
      throw new Error(`Cannot derive migration timestamp from ${name}`);
    }

    return {
      timestamp: Number(timestampMatch[1]),
      name,
    };
  });

export const buildMigrationBaselineInsertSql = (
  rows: MigrationBaselineRow[],
  options: MigrationBaselineInsertOptions = {},
): string => {
  const schemaName = options.schemaName ?? 'public';
  const tableName = options.tableName ?? 'migrations';
  const qualifiedTable = `${quoteIdentifier(schemaName)}.${quoteIdentifier(tableName)}`;

  return [
    '-- Review before executing; uncomment only approved baseline rows.',
    '-- Keep rows for migrations already represented in the target schema.',
    ...rows.map(
      row =>
        `-- INSERT INTO ${qualifiedTable} ("timestamp", "name") VALUES (${row.timestamp}, ${quoteSqlLiteral(row.name)});`,
    ),
  ].join('\n');
};

export const buildMigrationBaselineTableSql = (
  options: MigrationBaselineInsertOptions = {},
): string => {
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
};

export const renderMigrationSchemaDiffSql = (queries: MigrationSchemaDiffQuery[]): string => {
  if (queries.length === 0) {
    return '[migration:schema:log] no schema changes detected.';
  }

  return [
    '-- Review generated schema diff before executing manually.',
    ...queries.map(({ query }) => {
      const trimmed = query.trim();
      return trimmed.endsWith(';') ? trimmed : `${trimmed};`;
    }),
  ].join('\n');
};

export const buildMigrationAuditReport = (
  migrationTableName: string,
  availableNames: string[],
  appliedNames: string[],
  tableExists: boolean,
  typeormMetadataTableExists = false,
): MigrationAuditReport => {
  const appliedNameSet = new Set(appliedNames);
  const pendingNames = availableNames.filter(name => !appliedNameSet.has(name));

  if (!tableExists) {
    return {
      status: 'missing_table',
      migrationTableName,
      typeormMetadataTableName: 'typeorm_metadata',
      typeormMetadataTableExists,
      availableCount: availableNames.length,
      appliedCount: 0,
      pendingNames: availableNames,
    };
  }

  return {
    status: pendingNames.length > 0 ? 'pending_migrations' : 'ok',
    migrationTableName,
    typeormMetadataTableName: 'typeorm_metadata',
    typeormMetadataTableExists,
    availableCount: availableNames.length,
    appliedCount: appliedNames.length,
    pendingNames,
  };
};
