import { DataSource, type QueryRunner } from 'typeorm';

import { dataSourceOptions } from '../../common/config/data-source';
import {
  AddMissingForeignKeyIndexes1778100000000,
  buildForeignKeyIndexVerificationSql,
  foreignKeyIndexes,
} from '../1778100000000-AddMissingForeignKeyIndexes';
import { migrations } from '../index';

const expectedIndexes = [
  ['IDX_3644d4c7b548fc0d794bb6e749', 'meeting_transcripts', 'sessionId'],
  ['IDX_e81c21ea99229f206fdda35d98', 'meeting_sessions', 'canvasId'],
  ['IDX_f298f08fb6ee5b56f9572812d0', 'meeting_sessions', 'hostUserId'],
  ['idx_canvas_permissions_granted_by', 'canvas_permissions', 'grantedBy'],
  ['idx_comments_resolved_by_id', 'comments', 'resolvedById'],
  ['idx_folders_created_by', 'folders', 'createdBy'],
  ['idx_invitations_invited_by', 'invitations', 'invitedBy'],
  ['idx_mentions_mentioned_by_id', 'mentions', 'mentionedById'],
  ['idx_operation_conflicts_local_operation_id', 'operation_conflicts', 'localOperationId'],
  ['idx_operation_conflicts_remote_operation_id', 'operation_conflicts', 'remoteOperationId'],
  ['idx_share_links_created_by', 'share_links', 'createdBy'],
  ['idx_subscriptions_plan_id', 'subscriptions', 'planId'],
  ['idx_team_members_invited_by', 'team_members', 'invitedBy'],
  ['idx_undo_stacks_operation_id', 'undo_stacks', 'operationId'],
  ['idx_undo_stacks_user_id', 'undo_stacks', 'userId'],
  ['idx_workspace_members_invited_by', 'workspace_members', 'invitedBy'],
] as const;

function createQueryRunner() {
  return {
    query: jest.fn().mockResolvedValue(undefined),
  } as unknown as Pick<QueryRunner, 'query'>;
}

describe('AddMissingForeignKeyIndexes1778100000000', () => {
  it('is registered in the active migration list', () => {
    expect(migrations).toContain(AddMissingForeignKeyIndexes1778100000000);
  });

  it('runs outside a TypeORM transaction for concurrent index creation', () => {
    expect(new AddMissingForeignKeyIndexes1778100000000().transaction).toBe(false);
  });

  it('keeps every FK index in sync with TypeORM entity metadata', async () => {
    const dataSource = new DataSource(dataSourceOptions);
    await (
      dataSource as unknown as {
        buildMetadatas: () => Promise<void>;
      }
    ).buildMetadatas();

    for (const index of foreignKeyIndexes) {
      const entityMetadata = dataSource.entityMetadatas.find(metadata => metadata.tableName === index.table);
      const declaredIndex = entityMetadata?.indices.find(
        metadataIndex => metadataIndex.columns.map(column => column.databaseName).join(',') === index.column,
      );

      expect(declaredIndex?.name).toBe(index.indexName);
    }
  });

  it('creates all missing FK indexes concurrently and idempotently', async () => {
    const queryRunner = createQueryRunner();

    await new AddMissingForeignKeyIndexes1778100000000().up(queryRunner as QueryRunner);

    expect(queryRunner.query).toHaveBeenCalledTimes(expectedIndexes.length);
    expectedIndexes.forEach(([indexName, tableName, columnName], index) => {
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        index + 1,
        expect.stringContaining(`CREATE INDEX CONCURRENTLY IF NOT EXISTS "${indexName}"`),
      );
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        index + 1,
        expect.stringContaining(`ON "${tableName}" ("${columnName}")`),
      );
    });
  });

  it('exports the same FK index registry used by the verification SQL checklist', () => {
    expect(foreignKeyIndexes.map(({ indexName, table, column }) => [indexName, table, column])).toEqual(
      expectedIndexes.map(([indexName, table, column]) => [indexName, table, column]),
    );

    const verificationSql = buildForeignKeyIndexVerificationSql();

    for (const [indexName, tableName, columnName] of expectedIndexes) {
      expect(verificationSql).toContain(`'${indexName}'`);
      expect(verificationSql).toContain(`'${tableName}'`);
      expect(verificationSql).toContain(`'${columnName}'`);
    }
    expect(verificationSql).toContain('WITH expected_indexes(tablename, column_name, indexname) AS (');
    expect(verificationSql).toContain('missing_or_mismatched_expected_indexes');
    expect(verificationSql).toContain('LEFT JOIN pg_attribute attr');
    expect(verificationSql).toContain('attr.attname = e.column_name');
    expect(verificationSql).toContain('WHERE idx.oid IS NULL OR tbl.oid IS NULL OR attr.attnum IS NULL');
    expect(verificationSql).toContain('EXPLAIN (ANALYZE, BUFFERS)');
    expect(verificationSql).toContain('FROM "public"."meeting_transcripts"');
    expect(verificationSql).toContain('FROM "public"."meeting_sessions"');
    expect(verificationSql).not.toMatch(/\b(CREATE|DROP|ALTER|DELETE|UPDATE|INSERT)\b/);
  });

  it('renders verification SQL for the schema selected by migration audit', () => {
    const verificationSql = buildForeignKeyIndexVerificationSql({ schemaName: 'canvas' });

    expect(verificationSql).toContain("WHERE schemaname = 'canvas'");
    expect(verificationSql).toContain('JOIN pg_namespace n ON n.oid = c.relnamespace');
    expect(verificationSql).toContain("WHERE n.nspname = 'canvas'");
    expect(verificationSql).toContain('FROM "canvas"."meeting_transcripts"');
    expect(verificationSql).toContain('FROM "canvas"."meeting_sessions"');
  });

  it('drops the same indexes concurrently in reverse order', async () => {
    const queryRunner = createQueryRunner();
    const reversedIndexes = [...expectedIndexes].reverse();

    await new AddMissingForeignKeyIndexes1778100000000().down(queryRunner as QueryRunner);

    expect(queryRunner.query).toHaveBeenCalledTimes(expectedIndexes.length);
    reversedIndexes.forEach(([indexName], index) => {
      expect(queryRunner.query).toHaveBeenNthCalledWith(
        index + 1,
        expect.stringContaining(`DROP INDEX CONCURRENTLY IF EXISTS "${indexName}"`),
      );
    });
  });
});
