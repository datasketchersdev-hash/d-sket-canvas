import { type QueryRunner } from 'typeorm';

import { CreateCanvasTemplatesTable1773600000000 } from '../1773600000000-CreateCanvasTemplatesTable';
import { migrations } from '../index';

function createQueryRunner() {
  return {
    query: jest.fn().mockResolvedValue(undefined),
  } as unknown as Pick<QueryRunner, 'query'>;
}

describe('CreateCanvasTemplatesTable1773600000000', () => {
  it('is registered in the active migration list', () => {
    expect(migrations).toContain(CreateCanvasTemplatesTable1773600000000);
  });

  it('is idempotent when the export/import schema migration already created canvas_templates', async () => {
    const queryRunner = createQueryRunner();

    await new CreateCanvasTemplatesTable1773600000000().up(queryRunner as QueryRunner);

    const queries = (queryRunner.query as jest.Mock).mock.calls.map(([sql]) => String(sql));
    const migrationSql = queries.join('\n');

    expect(queries[0]).toContain('CREATE TABLE IF NOT EXISTS "canvas_templates"');
    expect(migrationSql).toContain('ADD COLUMN IF NOT EXISTS "isPremium"');

    for (const query of queries.filter(sql => sql.includes('CREATE INDEX'))) {
      expect(query).toContain('CREATE INDEX IF NOT EXISTS');
    }
  });
});
