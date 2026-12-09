import { getMetadataArgsStorage } from 'typeorm';
import { CreditTransaction } from '../credit-transaction.entity';
import { Folder } from '../folder.entity';
import { UserAiKey } from '../user-ai-key.entity';
import { AddCreditTransactionReferenceType1778200000000 } from '../../migrations/1778200000000-AddCreditTransactionReferenceType';
import { AddCreditTransactionRuntimeEnumValues1778300000000 } from '../../migrations/1778300000000-AddCreditTransactionRuntimeEnumValues';

const columnName = (target: Function, propertyName: string): string | undefined => {
  const column = getMetadataArgsStorage().columns.find(
    candidate => candidate.target === target && candidate.propertyName === propertyName,
  );

  return column?.options.name ?? propertyName;
};

describe('runtime entity column mappings', () => {
  it('maps BYOK UserAiKey properties to the migration-created snake_case columns', () => {
    expect(columnName(UserAiKey, 'userId')).toBe('user_id');
    expect(columnName(UserAiKey, 'encryptedKey')).toBe('encrypted_key');
    expect(columnName(UserAiKey, 'isActive')).toBe('is_active');
    expect(columnName(UserAiKey, 'cooldownSeconds')).toBe('cooldown_seconds');
    expect(columnName(UserAiKey, 'createdAt')).toBe('created_at');
  });

  it('maps Folder runtime properties to the migration-created camelCase columns', () => {
    expect(columnName(Folder, 'iconUrl')).toBe('iconUrl');
    expect(columnName(Folder, 'sortOrder')).toBe('sortOrder');
    expect(columnName(Folder, 'isArchived')).toBe('isArchived');
  });

  it('maps credit DTO-facing fields to the migration-created transaction columns', () => {
    expect(columnName(CreditTransaction, 'reason')).toBe('description');
    expect(columnName(CreditTransaction, 'referenceId')).toBe('relatedEntityId');
    expect(columnName(CreditTransaction, 'referenceType')).toBe('referenceType');
  });

  it('adds the missing referenceType credit transaction column idempotently', async () => {
    const migration = new AddCreditTransactionReferenceType1778200000000();
    const queryRunner = { query: jest.fn().mockResolvedValue(undefined) };

    await migration.up(queryRunner as never);

    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining('ADD COLUMN IF NOT EXISTS "referenceType" varchar(100)'),
    );
  });

  it('adds the credit transaction enum values used by runtime services', async () => {
    const migration = new AddCreditTransactionRuntimeEnumValues1778300000000();
    const queryRunner = { query: jest.fn().mockResolvedValue(undefined) };

    await migration.up(queryRunner as never);

    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining(`ADD VALUE IF NOT EXISTS 'deduction'`),
    );
    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining(`ADD VALUE IF NOT EXISTS 'addition'`),
    );
    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining(`ADD VALUE IF NOT EXISTS 'subscription'`),
    );
    expect(queryRunner.query).toHaveBeenCalledWith(
      expect.stringContaining(`ADD VALUE IF NOT EXISTS 'expired'`),
    );
  });
});
