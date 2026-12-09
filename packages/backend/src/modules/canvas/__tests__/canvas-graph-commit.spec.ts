import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { CacheService } from '../../../common/cache';
import { TRANSACTION_MANAGER, type ITransactionalManager } from '../../../common/database';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import { Canvas, CanvasStatus, type CanvasNode } from '../../../entities/canvas.entity';
import { PermissionService } from '../../permission/permission.service';
import { PlanLimitService } from '../../subscription/plan-limit.service';
import { CanvasService } from '../canvas.service';
import { buildCanvasCommitDelta } from '../canvas-delta';
import { NodeType } from '../dto/node.dto';
import { UpdateCanvasSchema } from '../dto/update-canvas.dto';
import { CANVAS_REPOSITORY } from '../repositories';

describe('Canvas graph commit', () => {
  const canvasId = 'canvas-1';
  const userId = 'editor-1';
  const node: CanvasNode = {
    id: 'node-1', type: 'text', text: 'Agenda', x: 0, y: 0, width: 200, height: 100,
  };
  const storedCanvas = { id: canvasId, status: CanvasStatus.ACTIVE, version: 7, nodes: [], edges: [] };

  const readCanvas = jest.fn();
  const findOne = jest.fn();
  const optimisticUpdate = jest.fn();
  const readLockedCanvas = jest.fn();
  const checkPermission = jest.fn();
  const invalidateCanvas = jest.fn();
  const emit = jest.fn();
  const query = jest.fn();
  const transaction = {
    getRepository: jest.fn().mockReturnValue({ findOneBy: readLockedCanvas }),
    query,
  } satisfies ITransactionalManager;
  const committed = jest.fn();
  let service: CanvasService;

  beforeEach(async () => {
    jest.clearAllMocks();
    readCanvas.mockResolvedValue(storedCanvas);
    findOne.mockResolvedValue(storedCanvas);
    optimisticUpdate.mockResolvedValue(1);
    readLockedCanvas.mockResolvedValue(storedCanvas);
    checkPermission.mockResolvedValue(true);
    query.mockImplementation(async (sql: string) =>
      sql.startsWith('UPDATE') ? [[{ version: 8 }], 1] : [{ id: canvasId }],
    );
    const module = await Test.createTestingModule({
      providers: [
        CanvasService,
        { provide: CANVAS_REPOSITORY, useValue: { findOneBy: readCanvas, findOne, atomicOptimisticUpdate: optimisticUpdate } },
        { provide: TRANSACTION_MANAGER, useValue: {
          run: async (work: (tx: ITransactionalManager) => Promise<unknown>) => {
            const result = await work(transaction);
            committed();
            return result;
          },
        } },
        { provide: PermissionService, useValue: { checkCanvasPermission: checkPermission } },
        { provide: CacheService, useValue: { invalidateCanvas } },
        { provide: PlanLimitService, useValue: {} },
        { provide: EventEmitter2, useValue: { emit } },
      ],
    }).compile();
    service = module.get(CanvasService);
  });

  it('reads the uncached canvas graph with editor permission', async () => {
    await expect(service.getWritableGraph(canvasId, userId)).resolves.toEqual(storedCanvas);
    expect(readCanvas).toHaveBeenCalledWith({ id: canvasId });
    expect(checkPermission).toHaveBeenCalledWith(userId, canvasId, CanvasPermissionRole.EDITOR);
  });

  it('locks before the fresh read and publishes the graph only after its transaction commits', async () => {
    const graph = { nodes: [node], edges: [] };
    const prepare = jest.fn(async () => ({ value: 'event-1', graph }));
    const meetingLock = 'meeting:agenda:session-1';

    await expect(service.commitGraph(canvasId, userId, prepare, meetingLock))
      .resolves.toEqual({ value: 'event-1', version: 8 });

    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining('pg_advisory_xact_lock'), [meetingLock]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining('FOR UPDATE'), [canvasId]);
    expect(query.mock.invocationCallOrder[1]).toBeLessThan(readLockedCanvas.mock.invocationCallOrder[0]!);
    expect(prepare).toHaveBeenCalledWith({ version: 7, nodes: [], edges: [] }, transaction);
    expect(prepare.mock.invocationCallOrder[0]).toBeLessThan(query.mock.invocationCallOrder[2]!);
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining('AND "version"=$4'), [
      JSON.stringify(graph.nodes), JSON.stringify(graph.edges), canvasId, 7,
    ]);
    expect(committed.mock.invocationCallOrder[0]).toBeLessThan(invalidateCanvas.mock.invocationCallOrder[0]!);
    expect(invalidateCanvas).toHaveBeenCalledWith(canvasId, userId);
    expect(emit).toHaveBeenCalledWith('canvas.committed', {
      canvasId, userId, delta: { canvasId, baseVersion: 7, version: 8, nodes: { upserts: [node], removals: [] } },
    });
  });

  it('publishes the patch for ordinary CAS saves even if a later revision exists by the time the ACK is built', async () => {
    findOne.mockResolvedValueOnce({ ...storedCanvas, name: 'before' }).mockResolvedValueOnce({ ...storedCanvas, version: 9, name: 'later' });

    const result = await service.update(canvasId, userId, { name: 'after' }, 7);

    expect(result.version).toBe(9);
    expect(findOne).toHaveBeenNthCalledWith(1, { where: { id: canvasId } });
    expect(findOne).toHaveBeenNthCalledWith(2, { where: { id: canvasId }, relations: ['owner', 'folder'] });
    expect(optimisticUpdate).toHaveBeenCalledWith(canvasId, { name: 'after', version: 8 }, 7);
    expect(emit).toHaveBeenCalledWith('canvas.committed', {
      canvasId, userId, delta: { canvasId, baseVersion: 7, version: 8, name: 'after' },
    });
  });

  it('uses a snapshot when the write also changes canvas visibility', async () => {
    findOne.mockResolvedValue({ ...storedCanvas, ownerId: userId });

    await service.update(canvasId, userId, { isPublic: true }, 7);

    expect(emit).toHaveBeenCalledWith('canvas.committed', { canvasId, userId });
  });

  it('sends only a changed node and no reorder list for a sparse canvas edit', () => {
    const nodes = Array.from({ length: 200 }, (_, index) => ({ ...node, id: `note-${index}`, text: 'x'.repeat(2048) }));
    const edited = { ...nodes[0]!, text: 'Edited' };
    const after = { version: 8, nodes: [edited, ...nodes.slice(1)], edges: [] };
    const delta = buildCanvasCommitDelta(canvasId, { version: 7, nodes, edges: [] }, after);

    expect(delta?.nodes).toEqual({ upserts: [edited], removals: [] });
    expect(Buffer.byteLength(JSON.stringify(delta))).toBeLessThan(Buffer.byteLength(JSON.stringify(after)) / 100);
    expect(buildCanvasCommitDelta(canvasId, { version: 6, nodes, edges: [] }, after)).toBeUndefined();
  });

  it('keeps the version and skips graph notification when only related records change', async () => {
    await expect(service.commitGraph(canvasId, userId, async () => ({ value: 'event-1' })))
      .resolves.toEqual({ value: 'event-1', version: 7 });
    expect(committed).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(1);
    expect(invalidateCanvas).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects a missing or deleted canvas before preparing a write', async () => {
    readCanvas.mockResolvedValueOnce(null);
    readLockedCanvas.mockResolvedValueOnce({ ...storedCanvas, status: CanvasStatus.DELETED });
    const prepare = jest.fn();

    await expect(service.getWritableGraph(canvasId, userId)).rejects.toThrow(NotFoundException);
    await expect(service.commitGraph(canvasId, userId, prepare)).rejects.toThrow(NotFoundException);
    expect(checkPermission).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(committed).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects unauthorized reads and transaction preparation', async () => {
    checkPermission.mockResolvedValue(false);
    const prepare = jest.fn();

    await expect(service.getWritableGraph(canvasId, userId)).rejects.toThrow(ForbiddenException);
    await expect(service.commitGraph(canvasId, userId, prepare)).rejects.toThrow(ForbiddenException);
    expect(checkPermission).toHaveBeenNthCalledWith(2, userId, canvasId, CanvasPermissionRole.EDITOR);
    expect(prepare).not.toHaveBeenCalled();
    expect(committed).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects invalid graph references before writing or publishing', async () => {
    const graph = { nodes: [node], edges: [{ id: 'edge-1', fromNode: node.id, toNode: 'missing' }] };

    await expect(service.commitGraph(canvasId, userId, async () => ({ value: 'event-1', graph })))
      .rejects.toThrow(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
    expect(committed).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('rejects a failed CAS without publishing a committed graph', async () => {
    query.mockResolvedValueOnce([{ id: canvasId }]).mockResolvedValueOnce([[], 0]);
    const graph = { nodes: [node], edges: [] };

    await expect(service.commitGraph(canvasId, userId, async () => ({ value: 'event-1', graph })))
      .rejects.toThrow(ConflictException);
    expect(committed).not.toHaveBeenCalled();
    expect(invalidateCanvas).not.toHaveBeenCalled();
    expect(emit).not.toHaveBeenCalled();
  });

  it('preserves meeting metadata in a regular canvas save payload', () => {
    const meetingNode = {
      ...node, type: NodeType.TEXT, role: 'action', diagramRole: 'action', status: 'pending', depth: 2, mindmapLevel: 'leaf',
      sourceTranscriptIds: ['transcript-1'], sourceQuote: 'Thursday',
    };
    const meetingEdge = { id: 'edge-1', fromNode: node.id, toNode: 'node-2', relation: 'parent-child', diagramMode: 'decision-tree' };
    const payload = { nodes: [meetingNode], edges: [meetingEdge], expectedVersion: 7 };

    expect(UpdateCanvasSchema.parse(payload)).toEqual(payload);
  });
});
