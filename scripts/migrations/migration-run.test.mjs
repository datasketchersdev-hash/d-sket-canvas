import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  buildMigrationRunArgs,
  parseApprovedPendingNames,
  shouldBlockMigrationRun,
} from './migration-run.mjs';

describe('safe migration run wrapper', () => {
  it('blocks migration:run when tracking is missing or pending names are unapproved', () => {
    assert.equal(shouldBlockMigrationRun({ status: 'missing_table', pendingNames: [] }), true);
    assert.equal(
      shouldBlockMigrationRun({
        status: 'unknown_applied_migrations',
        pendingNames: [],
        unknownAppliedNames: ['RemovedLegacyMigration1706400000000'],
      }),
      true,
    );
    assert.equal(
      shouldBlockMigrationRun({
        status: 'duplicate_applied_migrations',
        pendingNames: [],
        duplicateAppliedNames: ['InitialSchema1706500000000'],
      }),
      true,
    );
    assert.equal(
      shouldBlockMigrationRun({
        status: 'invalid_applied_migration_rows',
        pendingNames: ['InitialSchema1706500000000'],
        invalidAppliedRowCount: 1,
      }),
      true,
    );
    assert.equal(
      shouldBlockMigrationRun({
        status: 'pending_migrations',
        pendingNames: ['InitialSchema1706500000000'],
      }),
      true,
    );
    assert.equal(
      shouldBlockMigrationRun({
        status: 'unexpected_audit_failure',
        pendingNames: [],
      }),
      true,
    );
    assert.equal(shouldBlockMigrationRun({ status: 'ok', pendingNames: [] }), false);
  });

  it('allows migration:run only when approved pending names exactly match audit pending names', () => {
    const report = {
      status: 'pending_migrations',
      availableCount: 38,
      appliedCount: 37,
      pendingNames: ['AddMissingForeignKeyIndexes1778100000000'],
    };

    assert.equal(shouldBlockMigrationRun(report, ['AddMissingForeignKeyIndexes1778100000000']), false);
    assert.equal(
      shouldBlockMigrationRun(report, [
        'AddMissingForeignKeyIndexes1778100000000',
        'Unexpected1778200000000',
      ]),
      true,
    );
    assert.equal(shouldBlockMigrationRun(report, ['InitialSchema1706500000000']), true);
  });

  it('blocks empty-baseline replay unless explicitly allowed', () => {
    const report = {
      status: 'pending_migrations',
      availableCount: 2,
      appliedCount: 0,
      pendingNames: ['InitialSchema1706500000000', 'AddMissingForeignKeyIndexes1778100000000'],
    };
    const approved = ['InitialSchema1706500000000', 'AddMissingForeignKeyIndexes1778100000000'];

    assert.equal(shouldBlockMigrationRun(report, approved), true);
    assert.equal(shouldBlockMigrationRun(report, approved, { allowEmptyBaseline: true }), false);
  });

  it('parses comma-separated approved pending migration names', () => {
    assert.deepEqual(
      parseApprovedPendingNames(' AddMissingForeignKeyIndexes1778100000000,CreateRegressionCorpus1778000000000 '),
      ['AddMissingForeignKeyIndexes1778100000000', 'CreateRegressionCorpus1778000000000'],
    );
    assert.deepEqual(parseApprovedPendingNames(''), []);
    assert.deepEqual(parseApprovedPendingNames(undefined), []);
  });

  it('builds TypeORM migration:run args without forwarded separator noise', () => {
    assert.deepEqual(buildMigrationRunArgs(['--', '--fake']), [
      'migration:run',
      '-d',
      'src/common/config/data-source.ts',
      '--transaction',
      'each',
      '--fake',
    ]);
    assert.deepEqual(buildMigrationRunArgs(['--', '--', '--fake']), [
      'migration:run',
      '-d',
      'src/common/config/data-source.ts',
      '--transaction',
      'each',
      '--fake',
    ]);
  });

  it('uses per-migration transactions so transaction=false migrations can run concurrent indexes', () => {
    assert.deepEqual(buildMigrationRunArgs([]), [
      'migration:run',
      '-d',
      'src/common/config/data-source.ts',
      '--transaction',
      'each',
    ]);
  });
});
