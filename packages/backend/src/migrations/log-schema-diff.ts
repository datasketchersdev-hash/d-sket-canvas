import { DataSource, DataSourceOptions } from 'typeorm';
import { dataSourceOptions } from '../common/config/data-source';
import { formatMigrationAuditTarget, renderMigrationSchemaDiffSql } from './migration-audit.util';

type SchemaLogDataSourceOptions = DataSourceOptions & {
  installExtensions?: boolean;
};

const schemaLogDataSource = new DataSource({
  ...dataSourceOptions,
  installExtensions: false,
  logging: false,
} as SchemaLogDataSourceOptions);

const stringifyError = (error: unknown): string => {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }

  return String(error);
};

const main = async (): Promise<void> => {
  console.log(`[migration:schema:log] target=${formatMigrationAuditTarget(schemaLogDataSource.options)}`);

  await schemaLogDataSource.initialize();

  try {
    const sqlInMemory = await schemaLogDataSource.driver.createSchemaBuilder().log();
    const upQueries = sqlInMemory.upQueries.map(({ query }) => ({ query }));

    console.log(
      `[migration:schema:log] up_queries=${sqlInMemory.upQueries.length} down_queries=${sqlInMemory.downQueries.length}`,
    );
    console.log(renderMigrationSchemaDiffSql(upQueries));
  } finally {
    if (schemaLogDataSource.isInitialized) {
      await schemaLogDataSource.destroy();
    }
  }
};

void main().catch(error => {
  console.error(`[migration:schema:log] failed: ${stringifyError(error)}`);
  process.exitCode = 1;
});
