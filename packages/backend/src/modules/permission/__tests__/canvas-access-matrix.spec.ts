import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PermissionService } from '../permission.service';
import { CanvasService } from '../../canvas/canvas.service';
import { ExportService } from '../../export/export.service';
import { SyncService } from '../../../services/sync.service';
import { CanvasPermissionRole as Role } from '../../../entities/canvas-permission.entity';
import { CanvasStatus } from '../../../entities/canvas.entity';

describe('Actual services: private canvas read/update/export authorization', () => {
  let grants: any[];
  let canvas: any;
  let repo: any;
  let cache: any;
  let permission: PermissionService;
  let http: CanvasService;
  let exporter: ExportService;
  let sync: SyncService;

  beforeEach(() => {
    grants = [];
    canvas = { id: 'canvas', ownerId: 'owner', isPublic: false, folderId: null,
      status: CanvasStatus.ACTIVE, name: 'Synthetic ACL test', nodes: [], edges: [],
      version: 1, settings: {}, viewport: {}, createdAt: new Date(), updatedAt: new Date() };
    repo = { findOne: jest.fn(async () => canvas), findDetailById: jest.fn(async () => canvas),
      atomicOptimisticUpdate: jest.fn(async (_id, fields) => { Object.assign(canvas, fields); return 1; }) };
    const grantRepo = { findAll: jest.fn(async () => grants),
      findOne: jest.fn(async ({ where }) => grants.find(g => g.userId === where.userId) ?? null) };
    cache = { getOrSet: jest.fn(async () => Role.OWNER),
      get: jest.fn(async () => ({ id: 'cached-content' })), set: jest.fn(),
      invalidateCanvas: jest.fn() };
    permission = new PermissionService(repo, {} as any, grantRepo as any,
      { findOne: jest.fn(async () => null) } as any,
      { findUserMembershipsInTeams: jest.fn(async () => []) } as any, cache);
    http = new CanvasService(repo, cache, {} as any, {} as any, permission);
    exporter = new ExportService(repo, {} as any, {} as any, {} as any, {} as any, permission);
    sync = new SyncService(repo, {} as any, { getClient: () => ({}) } as any,
      {} as any, permission, {} as any, {} as any);
  });

  const cases = [
    ['owner', null, true, true],
    ['editor', Role.EDITOR, true, true],
    ['viewer', Role.VIEWER, true, false],
    ['unrelated', null, false, false],
    ['expired', Role.EDITOR, false, false],
    ['revoked', null, false, false],
  ] as const;

  it.each(cases)('%s: read/update/export and socket join/write agree',
    async (user, role, canRead, canWrite) => {
      if (role) grants.push({ id: 'grant', userId: user, role,
        expiresAt: user === 'expired' ? new Date(Date.now() - 1) : null });
      expect(await permission.checkCanvasPermission(user, 'canvas', Role.VIEWER)).toBe(canRead);
      expect(await permission.checkCanvasPermission(user, 'canvas', Role.EDITOR)).toBe(canWrite);
      const effective = await permission.getEffectivePermissions(user, 'canvas');
      expect(effective.canView).toBe(canRead);
      expect(effective.canEdit).toBe(canWrite);
      for (const read of [
        () => http.findOne('canvas', user),
        () => (exporter as any).getCanvasForExport('canvas', user),
        () => sync.checkCanvasAccess('canvas', user),
      ]) {
        if (canRead) await expect(read()).resolves.toBeDefined();
        else await expect(read()).rejects.toThrow();
      }
      for (const write of [
        () => http.update('canvas', user, { name: 'Updated' } as any, canvas.version),
        () => sync.checkCanvasWriteAccess('canvas', user),
      ]) {
        if (canWrite) await expect(write()).resolves.toBeDefined();
        else await expect(write()).rejects.toThrow(ForbiddenException);
      }
      expect(cache.getOrSet).not.toHaveBeenCalled();
    });

  it('does not return another user\'s stale cached revision after a shared save', async () => {
    canvas.version = 2; canvas.name = 'Latest shared revision';
    cache.get.mockResolvedValue({ id: 'canvas', version: 1, name: 'Stale shared revision' });
    await expect(http.findOne('canvas', 'owner')).resolves.toMatchObject({ version: 2, name: 'Latest shared revision' });
  });
  it('bulk nodes retain transaction/lock and require a version', async () => {
    const query = jest.fn(async (sql: string) => sql.startsWith('UPDATE') ? [[{ version: 2 }], 1] : []);
    (http as any).txManager = { run: async (fn: any) => fn({ getRepository: () => ({ findOne: async () => canvas }), query }) };
    await expect(http.updateNodes('canvas', 'owner', [])).rejects.toThrow();
    expect(query.mock.calls.filter(args => args[0].startsWith('UPDATE'))).toHaveLength(0);
    await expect(http.updateNodes('canvas', 'owner', [], 1)).resolves.toMatchObject({ version: 2 });
    expect(query.mock.calls.some(args => args[0].includes('pg_advisory_xact_lock'))).toBe(true);
    expect(query.mock.calls.some(args => args[0].includes('AND "version"=$4'))).toBe(true);
  });
  it('bulk edge CAS races roll back instead of overwriting', async () => {
    const query = jest.fn(async () => []);
    (http as any).txManager = { run: async (fn: any) => fn({ getRepository: () => ({ findOne: async () => canvas }), query }) };
    await expect(http.updateEdges('canvas', 'owner', [], 1)).rejects.toThrow('Canvas changed');
    expect(cache.invalidateCanvas).not.toHaveBeenCalled();
  });
  it('requires a baseline version for whole-graph writes', async () => {
    await expect(http.update('canvas', 'owner', { nodes: [] } as any)).rejects.toThrow('Canvas version is required');
    expect(repo.atomicOptimisticUpdate).not.toHaveBeenCalled();
  });
  it('rejects an out-of-date full state without writing', async () => {
    canvas.version = 8;
    await expect(http.update('canvas', 'owner', { nodes: [] } as any, 7)).rejects.toThrow();
    expect(repo.atomicOptimisticUpdate).not.toHaveBeenCalled();
  });
  it('rejects an atomic version race rather than returning success', async () => {
    repo.atomicOptimisticUpdate.mockResolvedValue(0);
    await expect(http.update('canvas', 'owner', { nodes: [] } as any, 1)).rejects.toThrow();
  });
  it('revocation denies a previously allowed user even with warm permission/content caches', async () => {
    grants.push({ id: 'grant', userId: 'editor', role: Role.EDITOR, expiresAt: null });
    await http.findOne('canvas', 'editor');
    await permission.getEffectivePermissions('editor', 'canvas');
    grants = [];
    cache.get.mockClear();
    await expect(http.findOne('canvas', 'editor')).rejects.toThrow(ForbiddenException);
    expect(cache.get).not.toHaveBeenCalled();
    await expect(sync.checkCanvasAccess('canvas', 'editor')).rejects.toThrow(ForbiddenException);
    await expect(sync.checkCanvasWriteAccess('canvas', 'editor')).rejects.toThrow(ForbiddenException);
    await expect((exporter as any).getCanvasForExport('canvas', 'editor')).rejects.toThrow(NotFoundException);
  });

  it('future direct grants work; expiry and malformed expiry deny without cache invalidation', async () => {
    const grant = { id: 'grant', userId: 'editor', role: Role.EDITOR, expiresAt: new Date(Date.now() + 60000) };
    grants.push(grant);
    expect(await permission.checkCanvasPermission('editor', 'canvas', Role.EDITOR)).toBe(true);
    grant.expiresAt = new Date(Date.now() - 1);
    expect(await permission.checkCanvasPermission('editor', 'canvas', Role.VIEWER)).toBe(false);
    grant.expiresAt = new Date('invalid');
    expect((await permission.getEffectivePermissions('editor', 'canvas')).canView).toBe(false);
  });

  it('expired team grant is excluded from both role and effective permission checks', async () => {
    (permission as any).teamMemberRepository.findUserMembershipsInTeams.mockResolvedValue([{ teamId: 'team' }]);
    grants.push({ id: 'team-grant', teamId: 'team', role: Role.EDITOR, expiresAt: new Date(Date.now() - 1) });
    expect(await permission.getUserRoleForCanvas('member', 'canvas')).toBeNull();
    expect((await permission.getEffectivePermissions('member', 'canvas')).canView).toBe(false);
    grants[0].expiresAt = new Date(Date.now() + 60000);
    expect(await permission.getUserRoleForCanvas('member', 'canvas')).toBe(Role.EDITOR);
    expect((await permission.getEffectivePermissions('member', 'canvas')).canEdit).toBe(true);
  });

  it.each(['folderId', 'status', 'isPublic', 'publicSlug'])('editor cannot manage %s via content PATCH', async field => {
    grants.push({ userId: 'editor', role: Role.EDITOR, expiresAt: null });
    await expect(http.update('canvas', 'editor', { [field]: field === 'isPublic' ? true : 'changed' } as any))
      .rejects.toThrow(ForbiddenException);
    expect(repo.atomicOptimisticUpdate).not.toHaveBeenCalled();
  });

  it('public canvas preserves viewer-only access for a logged-in unrelated user', async () => {
    canvas.isPublic = true;
    await expect(http.findOne('canvas', 'unrelated')).resolves.toBeDefined();
    await expect((exporter as any).getCanvasForExport('canvas', 'unrelated')).resolves.toBeDefined();
    await expect(http.update('canvas', 'unrelated', { name: 'Denied' } as any)).rejects.toThrow(ForbiddenException);
  });

  it('deleted private canvas cannot be read by a former editor', async () => {
    grants.push({ userId: 'editor', role: Role.EDITOR, expiresAt: null });
    canvas.status = CanvasStatus.DELETED;
    await expect(http.findOne('canvas', 'editor')).rejects.toThrow();
    await expect((exporter as any).getCanvasForExport('canvas', 'editor')).rejects.toThrow();
    await expect(sync.checkCanvasAccess('canvas', 'editor')).rejects.toThrow();
    await expect(sync.checkCanvasWriteAccess('canvas', 'editor')).rejects.toThrow();
  });
});
