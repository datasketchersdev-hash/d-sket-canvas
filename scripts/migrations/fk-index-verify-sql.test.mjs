import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  DEFAULT_SOURCE_PATH,
  buildForeignKeyIndexVerificationSql,
  parseForeignKeyIndexes,
} from './fk-index-verify-sql.mjs';

const source = readFileSync(
  'packages/backend/src/migrations/1778100000000-AddMissingForeignKeyIndexes.ts',
  'utf8',
);

describe('FK index verification SQL script', () => {
  it('uses a repo-root absolute default source path', () => {
    assert.ok(
      DEFAULT_SOURCE_PATH.endsWith(
        'packages/backend/src/migrations/1778100000000-AddMissingForeignKeyIndexes.ts',
      ),
    );
    assert.ok(DEFAULT_SOURCE_PATH.startsWith('/'));
  });

  it('extracts all FK index definitions from the migration source', () => {
    const indexes = parseForeignKeyIndexes(source);

    assert.equal(indexes.length, 16);
    assert.deepEqual(indexes[0], {
      table: 'meeting_transcripts',
      column: 'sessionId',
      indexName: 'IDX_3644d4c7b548fc0d794bb6e749',
    });
    assert.deepEqual(indexes[1], {
      table: 'meeting_sessions',
      column: 'canvasId',
      indexName: 'IDX_e81c21ea99229f206fdda35d98',
    });
  });

  it('prints schema-qualified read-only verification SQL', () => {
    const sql = buildForeignKeyIndexVerificationSql(parseForeignKeyIndexes(source), {
      schemaName: 'canvas',
    });

    assert.match(sql, /WHERE schemaname = 'canvas'/);
    assert.match(sql, /missing_or_mismatched_expected_indexes/);
    assert.match(sql, /expected_indexes\(tablename, column_name, indexname\)/);
    assert.match(sql, /attr\.attname = e\.column_name/);
    assert.match(sql, /FROM "canvas"\."meeting_transcripts"/);
    assert.match(sql, /FROM "canvas"\."meeting_sessions"/);
    assert.match(sql, /EXPLAIN \(ANALYZE, BUFFERS\)/);
    assert.doesNotMatch(sql, /^\s*(CREATE|DROP|ALTER|DELETE|UPDATE|INSERT)\b/im);
  });

  it('can render executable EXPLAIN probes with operator-provided sample ids', () => {
    const sql = buildForeignKeyIndexVerificationSql(parseForeignKeyIndexes(source), {
      schemaName: 'canvas',
      sessionId: "session-'sample'",
      canvasId: 'canvas-sample',
    });

    assert.match(sql, /WHERE "sessionId" = 'session-''sample'''/);
    assert.match(sql, /WHERE "canvasId" = 'canvas-sample'/);
    assert.doesNotMatch(sql, /<session-id>|<canvas-id>/);
    assert.doesNotMatch(sql, /^\s*(CREATE|DROP|ALTER|DELETE|UPDATE|INSERT)\b/im);
  });
});
