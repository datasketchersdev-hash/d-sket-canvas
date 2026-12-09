import { withAdvisoryLock } from '../advisory-lock';

describe('withAdvisoryLock', () => {
  it('acquires advisory lock before executing callback and returns result', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const manager = { query };

    const result = await withAdvisoryLock(manager, 'lock:test-key', async () => ({ ok: true }));

    expect(query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', ['lock:test-key']);
    expect(result).toEqual({ ok: true });
  });

  it('forwards callback exception after lock attempt', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    const manager = { query };

    await expect(
      withAdvisoryLock(manager, 'lock:error-key', async () => {
        throw new Error('callback-failed');
      }),
    ).rejects.toThrow('callback-failed');

    expect(query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', ['lock:error-key']);
  });

  it('propagates advisory lock acquisition errors', async () => {
    const query = jest.fn().mockRejectedValue(new Error('lock-unavailable'));
    const manager = { query };

    await expect(
      withAdvisoryLock(manager, 'lock:acquire-fail', async () => ({ ok: true })),
    ).rejects.toThrow('lock-unavailable');

    expect(query).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', ['lock:acquire-fail']);
  });
});
