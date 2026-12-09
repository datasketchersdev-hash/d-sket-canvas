import { MigrationInterface, QueryRunner } from 'typeorm';

export type ForeignKeyIndex = {
  table: string;
  column: string;
  indexName: string;
};

type VerificationSqlOptions = {
  schemaName?: string;
};

export const foreignKeyIndexes: ForeignKeyIndex[] = [
  {
    table: 'meeting_transcripts',
    column: 'sessionId',
    indexName: 'IDX_3644d4c7b548fc0d794bb6e749',
  },
  {
    table: 'meeting_sessions',
    column: 'canvasId',
    indexName: 'IDX_e81c21ea99229f206fdda35d98',
  },
  {
    table: 'meeting_sessions',
    column: 'hostUserId',
    indexName: 'IDX_f298f08fb6ee5b56f9572812d0',
  },
  {
    table: 'canvas_permissions',
    column: 'grantedBy',
    indexName: 'idx_canvas_permissions_granted_by',
  },
  {
    table: 'comments',
    column: 'resolvedById',
    indexName: 'idx_comments_resolved_by_id',
  },
  {
    table: 'folders',
    column: 'createdBy',
    indexName: 'idx_folders_created_by',
  },
  {
    table: 'invitations',
    column: 'invitedBy',
    indexName: 'idx_invitations_invited_by',
  },
  {
    table: 'mentions',
    column: 'mentionedById',
    indexName: 'idx_mentions_mentioned_by_id',
  },
  {
    table: 'operation_conflicts',
    column: 'localOperationId',
    indexName: 'idx_operation_conflicts_local_operation_id',
  },
  {
    table: 'operation_conflicts',
    column: 'remoteOperationId',
    indexName: 'idx_operation_conflicts_remote_operation_id',
  },
  {
    table: 'share_links',
    column: 'createdBy',
    indexName: 'idx_share_links_created_by',
  },
  {
    table: 'subscriptions',
    column: 'planId',
    indexName: 'idx_subscriptions_plan_id',
  },
  {
    table: 'team_members',
    column: 'invitedBy',
    indexName: 'idx_team_members_invited_by',
  },
  {
    table: 'undo_stacks',
    column: 'operationId',
    indexName: 'idx_undo_stacks_operation_id',
  },
  {
    table: 'undo_stacks',
    column: 'userId',
    indexName: 'idx_undo_stacks_user_id',
  },
  {
    table: 'workspace_members',
    column: 'invitedBy',
    indexName: 'idx_workspace_members_invited_by',
  },
];

const quoteIdentifier = (identifier: string): string => `"${identifier.replace(/"/g, '""')}"`;

const quoteLiteral = (value: string): string => `'${value.replace(/'/g, "''")}'`;

const qualifyTable = (schemaName: string, tableName: string): string =>
  `${quoteIdentifier(schemaName)}.${quoteIdentifier(tableName)}`;

export const buildForeignKeyIndexVerificationSql = (options: VerificationSqlOptions = {}): string => {
  const schemaName = options.schemaName ?? 'public';
  const meetingTranscriptsTable = qualifyTable(schemaName, 'meeting_transcripts');
  const meetingSessionsTable = qualifyTable(schemaName, 'meeting_sessions');
  const indexNames = foreignKeyIndexes.map(({ indexName }) => quoteLiteral(indexName)).join(', ');
  const expectedIndexValues = foreignKeyIndexes
    .map(
      ({ table, column, indexName }) =>
        `  (${quoteLiteral(table)}, ${quoteLiteral(column)}, ${quoteLiteral(indexName)})`,
    )
    .join(',\n');
  const tableNames = [...new Set(foreignKeyIndexes.map(({ table }) => table))]
    .map(quoteLiteral)
    .join(', ');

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
    'WHERE "sessionId" = \'<session-id>\'',
    'ORDER BY "startMs" ASC;',
    '',
    'EXPLAIN (ANALYZE, BUFFERS)',
    'SELECT *',
    `FROM ${meetingSessionsTable}`,
    'WHERE "canvasId" = \'<canvas-id>\'',
    'ORDER BY "createdAt" DESC;',
  ].join('\n');
};

export class AddMissingForeignKeyIndexes1778100000000 implements MigrationInterface {
  name = 'AddMissingForeignKeyIndexes1778100000000';

  transaction = false;

  async up(queryRunner: QueryRunner): Promise<void> {
    for (const { table, column, indexName } of foreignKeyIndexes) {
      await queryRunner.query(`
        CREATE INDEX CONCURRENTLY IF NOT EXISTS ${quoteIdentifier(indexName)}
        ON ${quoteIdentifier(table)} (${quoteIdentifier(column)})
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const { indexName } of [...foreignKeyIndexes].reverse()) {
      await queryRunner.query(`
        DROP INDEX CONCURRENTLY IF EXISTS ${quoteIdentifier(indexName)}
      `);
    }
  }
}
