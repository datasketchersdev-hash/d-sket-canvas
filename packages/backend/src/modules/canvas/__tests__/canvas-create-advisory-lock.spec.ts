/**
 * CanvasService.create — advisory lock hotfix (#1179)
 *
 * Root cause: setLock('pessimistic_write') + getCount() caused PG error
 *   "FOR UPDATE is not allowed with aggregate functions"
 *
 * Fix: replace pessimistic_write with pg_advisory_xact_lock(hashtext(userId))
 *      before a plain getCount() inside the same transaction.
 *
 * Tests:
 *   1. advisory lock query is called with userId when plan limit applies
 *   2. setLock / pessimistic_write is NOT used on the query builder
 *   3. count < limit → canvas saved successfully
 *   4. count >= limit → BusinessException 403 thrown
 *   5. maxCanvasesPerWorkspace=-1 → advisory lock NOT called (unlimited plan)
 *   6. advisory lock argument is the exact userId string
 */

import 'reflect-metadata';
import { CanvasService } from '../canvas.service';
import { CanvasStatus } from '../../../entities/canvas.entity';
import { BusinessException } from '../../../common/errors';

// ─── Minimal stubs ────────────────────────────────────────────────────────────

function makeQb(countReturn: number) {
  return {
    where: jest.fn().mockReturnThis(),
    getCount: jest.fn().mockResolvedValue(countReturn),
    setLock: jest.fn().mockReturnThis(), // should NOT be called
  };
}

function makeRepo(qb: ReturnType<typeof makeQb>) {
  const savedCanvas = {
    id: 'canvas-001',
    name: 'test',
    ownerId: 'u-001',
    status: CanvasStatus.ACTIVE,
    version: 1,
    nodes: [],
    edges: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  return {
    createQueryBuilder: jest.fn().mockReturnValue(qb),
    count: qb.getCount,
    create: jest.fn().mockReturnValue(savedCanvas),
    save: jest.fn().mockResolvedValue(savedCanvas),
    findOne: jest.fn().mockResolvedValue(null),
  };
}

function makeManager(repo: ReturnType<typeof makeRepo>, queryFn: jest.Mock) {
  return {
    getRepository: jest.fn().mockReturnValue(repo),
    query: queryFn,
  };
}

function makeService(dataSource: { transaction: jest.Mock }, planLimit: number): CanvasService {
  const planLimitService = {
    getFeatures: jest.fn().mockResolvedValue({
      maxCanvasesPerWorkspace: planLimit,
      maxTeamMembers: -1,
      maxWorkspaces: -1,
      maxStorageMb: -1,
    }),
  };

  const cacheService = {
    getOrSet: jest.fn().mockResolvedValue(null),
    del: jest.fn().mockResolvedValue(undefined),
    set: jest.fn().mockResolvedValue(undefined),
  };

  // CanvasService(canvasRepository, cacheService, planLimitService, dataSource)
  const svc = new CanvasService(
    {} as any, // canvasRepository (not used in create path inside transaction)
    cacheService as any,
    planLimitService as any,
    { run: (callback: Function) => dataSource.transaction(callback) } as any,
    {} as any, // permissionService is not used in owner create path
  );

  // Silence logger
  (svc as any).logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };

  return svc;
}

const USER_ID = 'u-hotfix-001';
const DTO = { name: 'Hotfix Test Canvas' } as any;

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CanvasService.create — advisory lock hotfix (#1179)', () => {
  it('1. calls pg_advisory_xact_lock with userId when plan limit applies', async () => {
    const qb = makeQb(0);
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, 5);

    await svc.create(USER_ID, DTO);

    expect(queryFn).toHaveBeenCalledWith('SELECT pg_advisory_xact_lock(hashtext($1))', [USER_ID]);
  });

  it('2. does NOT call setLock() on the query builder', async () => {
    const qb = makeQb(0);
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, 5);

    await svc.create(USER_ID, DTO);

    expect(qb.setLock).not.toHaveBeenCalled();
  });

  it('3. saves canvas when current count is below limit', async () => {
    const qb = makeQb(3); // 3 of 5 used
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, 5);

    const result = await svc.create(USER_ID, DTO);

    expect(repo.create).toHaveBeenCalled();
    expect(result).toHaveProperty('id');
  });

  it('4. throws BusinessException when count >= limit', async () => {
    const qb = makeQb(5); // exactly at limit=5
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, 5);

    await expect(svc.create(USER_ID, DTO)).rejects.toThrow(BusinessException);
  });

  it('5. skips advisory lock entirely when plan is unlimited (limit=-1)', async () => {
    const qb = makeQb(999);
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, -1);

    await svc.create(USER_ID, DTO);

    expect(queryFn).not.toHaveBeenCalled();
  });

  it('6. advisory lock argument is the exact userId string', async () => {
    const specificUserId = 'user-xact-lock-test';
    const qb = makeQb(0);
    const repo = makeRepo(qb);
    const queryFn = jest.fn().mockResolvedValue([]);
    const manager = makeManager(repo, queryFn);
    const dataSource = {
      transaction: jest.fn().mockImplementation((cb: Function) => cb(manager)),
    };
    const svc = makeService(dataSource, 10);

    await svc.create(specificUserId, DTO);

    const callArgs = queryFn.mock.calls[0];
    expect(callArgs[1][0]).toBe(specificUserId);
  });
});
