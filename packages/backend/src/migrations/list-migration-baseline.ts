import { migrations } from './index';
import {
  buildMigrationBaselineInsertSql,
  buildMigrationBaselineRows,
  buildMigrationBaselineTableSql,
} from './migration-audit.util';

const getAvailableMigrationNames = (): string[] =>
  migrations
    .map(migration => migration.name)
    .filter((name): name is string => typeof name === 'string' && name.length > 0);

const getSchemaNameArg = (): string | undefined => {
  const schemaEqualsArg = process.argv.find(arg => arg.startsWith('--schema='));
  if (schemaEqualsArg) {
    return schemaEqualsArg.slice('--schema='.length);
  }

  const schemaArgIndex = process.argv.indexOf('--schema');
  const schemaArgValue = schemaArgIndex >= 0 ? process.argv[schemaArgIndex + 1] : undefined;
  return schemaArgValue && !schemaArgValue.startsWith('--') ? schemaArgValue : undefined;
};

const main = (): void => {
  const rows = buildMigrationBaselineRows(getAvailableMigrationNames());
  const schemaName = getSchemaNameArg();
  const schemaOptions = schemaName ? { schemaName } : {};
  const format = process.argv.includes('--restore-sql')
    ? 'restore-sql'
    : process.argv.includes('--sql')
      ? 'sql'
      : 'csv';

  console.log(
    `[migration:baseline:list] Review these rows before restoring ${schemaName ?? 'public'}.migrations.`,
  );
  console.log('[migration:baseline:list] Include only migrations already represented in the target schema.');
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
};

main();
