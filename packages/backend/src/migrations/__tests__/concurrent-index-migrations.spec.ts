import { AddMeetingSessionsCompositeIndex1775520000000 } from '../1775520000000-AddMeetingSessionsCompositeIndex';
import { AddNotificationExpiresAtPartialIndex1775950000000 } from '../1775950000000-AddNotificationExpiresAtPartialIndex';

describe('concurrent index migrations', () => {
  it('runs meeting_sessions composite index outside a TypeORM transaction', () => {
    expect(new AddMeetingSessionsCompositeIndex1775520000000().transaction).toBe(false);
  });

  it('runs notifications expiry partial index outside a TypeORM transaction', () => {
    expect(new AddNotificationExpiresAtPartialIndex1775950000000().transaction).toBe(false);
  });

  it('targets the existing notifications expiresAt column name', async () => {
    const queryRunner = {
      query: jest.fn().mockResolvedValue(undefined),
    };

    await new AddNotificationExpiresAtPartialIndex1775950000000().up(queryRunner as never);

    const sql = String(queryRunner.query.mock.calls[0][0]);
    expect(sql).toContain('ON "notifications" ("expiresAt")');
    expect(sql).toContain('WHERE "expiresAt" IS NOT NULL');
  });
});
