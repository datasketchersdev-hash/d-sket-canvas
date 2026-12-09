import { buildForeignKeyIndexVerificationSql } from './1778100000000-AddMissingForeignKeyIndexes';

const getSchemaNameArg = (): string | undefined => {
  const schemaEqualsArg = process.argv.find(arg => arg.startsWith('--schema='));
  if (schemaEqualsArg) {
    return schemaEqualsArg.slice('--schema='.length);
  }

  const schemaArgIndex = process.argv.indexOf('--schema');
  const schemaArgValue = schemaArgIndex >= 0 ? process.argv[schemaArgIndex + 1] : undefined;
  return schemaArgValue && !schemaArgValue.startsWith('--') ? schemaArgValue : undefined;
};

const schemaName = getSchemaNameArg();
console.log(buildForeignKeyIndexVerificationSql(schemaName ? { schemaName } : {}));
