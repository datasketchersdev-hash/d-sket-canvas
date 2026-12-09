import { Test, TestingModule } from '@nestjs/testing';
import { TRANSACTION_MANAGER } from '../../../common/database';
import { CANVAS_REPOSITORY, CANVAS_HISTORY_REPOSITORY } from '../repositories';
import { NotFoundException, ForbiddenException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { HistoryService } from '../history.service';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { CanvasHistory, CanvasChangeType } from '../../../entities/canvas-history.entity';
import { UndoStackService } from '../../../services/undo-stack.service';

describe('HistoryService (real)', () => {
  let service: HistoryService;

  const mockCanvasRepo = { findOneBy: jest.fn(), findOne: jest.fn(), update: jest.fn() };
  const mockHistoryRepo = {
    findHistoryList: jest.fn(), findOne: jest.fn(), findOneBy: jest.fn(),
    findOldEntriesBefore: jest.fn(), deleteBy: jest.fn(), create: jest.fn(),
  };
  const txCanvas = { update: jest.fn() };
  const txHistory = { create: jest.fn() };
  const txManager = { run: jest.fn() };
  const events = { emit: jest.fn() };
  const mockUndoStack = {
    canUndo: jest.fn(), canRedo: jest.fn(), popUndo: jest.fn(), popRedo: jest.fn(),
    clearCanvasStacks: jest.fn(),
  };

  const OWNER = 'user-owner';
  const OTHER = 'user-other';
  const CANVAS = 'canvas-1';

  const makeCanvas = (o: Partial<Canvas> = {}) => ({
    id: CANVAS,
    ownerId: OWNER,
    isPublic: false,
    status: CanvasStatus.ACTIVE,
    name: 'Test',
    nodes: [],
    edges: [],
    version: 5,
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {},
    ...o,
  });

  const makeHistory = (o: any = {}) => ({
    id: 'h-1',
    canvasId: CANVAS,
    version: 3,
    changeType: CanvasChangeType.UPDATE,
    changedBy: OWNER,
    createdAt: new Date(),
    snapshot: {
      name: 'Old',
      description: null,
      nodes: [],
      edges: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      settings: {},
    },
    changedByUser: { id: OWNER, name: 'Owner', avatar: null },
    changeMetadata: null,
    ...o,
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    txManager.run.mockImplementation(callback => callback({
      getRepository(entity: unknown) {
        if (entity === Canvas) return txCanvas;
        if (entity === CanvasHistory) return txHistory;
        throw new Error('Unexpected transaction repository');
      },
    }));
    txCanvas.update.mockImplementation((_id, fields) => Promise.resolve({ ...makeCanvas(), ...fields }));
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HistoryService,
        { provide: CANVAS_REPOSITORY, useValue: mockCanvasRepo },
        { provide: CANVAS_HISTORY_REPOSITORY, useValue: mockHistoryRepo },
        { provide: UndoStackService, useValue: mockUndoStack },
        { provide: TRANSACTION_MANAGER, useValue: txManager },
        { provide: EventEmitter2, useValue: events },
      ],
    }).compile();
    service = module.get(HistoryService);
  });

  describe('getHistory', () => {
    it('should return paginated history for owner', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findHistoryList.mockResolvedValue([[makeHistory()], 1]);

      const result = await service.getHistory(CANVAS, OWNER, { page: 1, limit: 20 });

      expect(result.total).toBe(1);
      expect(result.entries).toHaveLength(1);
      expect(result.page).toBe(1);
    });

    it('should apply userId filter', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findHistoryList.mockResolvedValue([[], 0]);

      await service.getHistory(CANVAS, OWNER, { page: 1, limit: 20, userId: 'filter-user' });
      expect(mockHistoryRepo.findHistoryList).toHaveBeenCalledWith(expect.objectContaining({ filterUserId: 'filter-user' }));
    });

    it('should apply date range filters', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findHistoryList.mockResolvedValue([[], 0]);

      await service.getHistory(CANVAS, OWNER, { page: 1, limit: 20, startDate: '2026-01-01', endDate: '2026-12-31' });
      expect(mockHistoryRepo.findHistoryList).toHaveBeenCalledWith(expect.objectContaining({ startDate: '2026-01-01', endDate: '2026-12-31' }));
    });

    it('should throw NotFoundException when canvas missing', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(null);
      await expect(service.getHistory(CANVAS, OWNER, { page: 1, limit: 20 })).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException for non-owner on private canvas', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      await expect(service.getHistory(CANVAS, OTHER, { page: 1, limit: 20 })).rejects.toThrow(ForbiddenException);
    });

    it('should allow public canvas access for non-owner', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas({ isPublic: true }));
      mockHistoryRepo.findHistoryList.mockResolvedValue([[], 0]);

      const result = await service.getHistory(CANVAS, OTHER, { page: 1, limit: 20 });
      expect(result.total).toBe(0);
    });
  });

  describe('getSnapshot', () => {
    it('should return snapshot for a version', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOne.mockResolvedValue(makeHistory({ version: 3 }));

      const result = await service.getSnapshot(CANVAS, 3, OWNER);
      expect(result).toBeDefined();
      expect(result.version).toBe(3);
    });

    it('should throw NotFoundException when version not found', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOne.mockResolvedValue(null);

      await expect(service.getSnapshot(CANVAS, 99, OWNER)).rejects.toThrow(NotFoundException);
    });
  });

  describe('restore', () => {
    it('should restore canvas to previous version', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOneBy.mockResolvedValue(
        makeHistory({
          version: 3,
          snapshot: {
            name: 'Restored',
            description: null,
            nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 100, height: 50 }],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
            settings: {},
          },
        }),
      );

      const result = await service.restoreToVersion(CANVAS, 3, OWNER);

      expect(txCanvas.update).toHaveBeenCalledWith(CANVAS, expect.objectContaining({ name: 'Restored', version: 6 }));
      expect(txHistory.create).toHaveBeenCalledWith(expect.objectContaining({ canvasId: CANVAS, changeType: CanvasChangeType.RESTORE }));
      expect(result.version).toBe(6); // canvas.version(5) + 1
    });

    it('should throw ForbiddenException for non-owner', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      await expect(service.restoreToVersion(CANVAS, 3, OTHER)).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when target version missing', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOneBy.mockResolvedValue(null);

      await expect(service.restoreToVersion(CANVAS, 99, OWNER)).rejects.toThrow(NotFoundException);
    });

    it('#1006: canvas save and history save run inside a single transaction', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOneBy.mockResolvedValue(
        makeHistory({
          snapshot: {
            name: 'Old',
            description: null,
            nodes: [],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
            settings: {},
          },
        }),
      );

      await service.restoreToVersion(CANVAS, 3, OWNER);

      // One transaction wraps both saves
      expect(txManager.run).toHaveBeenCalledTimes(1);
      // Both repos were touched inside that transaction
      expect(txCanvas.update).toHaveBeenCalledTimes(1);
      expect(txHistory.create).toHaveBeenCalledTimes(1);
    });

    it('#1006: rejected transaction does not clear undo state or announce a restore', async () => {
      mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
      mockHistoryRepo.findOneBy.mockResolvedValue(
        makeHistory({
          snapshot: {
            name: 'Old',
            description: null,
            nodes: [],
            edges: [],
            viewport: { x: 0, y: 0, zoom: 1 },
            settings: {},
          },
        }),
      );

      // Simulate history save failure mid-transaction
      txHistory.create.mockRejectedValueOnce(new Error('DB constraint violation'));

      await expect(service.restoreToVersion(CANVAS, 3, OWNER)).rejects.toThrow(
        'DB constraint violation',
      );
      expect(mockUndoStack.clearCanvasStacks).not.toHaveBeenCalled();
      expect(events.emit).not.toHaveBeenCalled();
    });
  });

  it.each(['undo', 'redo'] as const)('%s on an empty stack returns the current version', async direction => {
    mockCanvasRepo.findOneBy.mockResolvedValue(makeCanvas());
    mockCanvasRepo.findOne.mockResolvedValue({ version: 5 });
    mockUndoStack.canUndo.mockResolvedValue(false);
    mockUndoStack.canRedo.mockResolvedValue(false);
    await expect(service[direction](CANVAS, OWNER)).resolves.toMatchObject({
      success: false, newVersion: 5, canUndo: false, canRedo: false,
    });
    expect(mockCanvasRepo.update).not.toHaveBeenCalled();
  });

  it.each(['undo', 'redo'] as const)('%s applies the corresponding move and records the new version', async direction => {
    const move = { id: 'move', target: 'n1', type: 'node:move', data: { x: 9, y: 7 }, timestamp: 1 };
    const reverse = { ...move, data: { x: 2, y: 1 } };
    const entry = { operation: move, inverseOperation: reverse, newVersion: 3, timestamp: 1 };
    const from = direction === 'undo' ? move.data : reverse.data;
    const to = direction === 'undo' ? reverse.data : move.data;
    mockCanvasRepo.findOneBy.mockResolvedValue({ ...makeCanvas(), nodes: [{ id: 'n1', ...from }] });
    mockUndoStack.canUndo.mockResolvedValue(direction === 'undo');
    mockUndoStack.canRedo.mockResolvedValue(direction === 'redo');
    const pop = direction === 'undo' ? mockUndoStack.popUndo : mockUndoStack.popRedo;
    pop.mockResolvedValue(entry);

    await expect(service[direction](CANVAS, OWNER)).resolves.toMatchObject({ success: true, newVersion: 6 });
    expect(pop).toHaveBeenCalledWith(CANVAS, OWNER);
    expect(mockCanvasRepo.update).toHaveBeenCalledWith(CANVAS, {
      nodes: [{ id: 'n1', ...to }], edges: [], version: 6,
    });
    expect(mockHistoryRepo.create).toHaveBeenCalledWith(expect.objectContaining({ canvasId: CANVAS, version: 6 }));
  });

  it('keeps restore entries, periodic snapshots and the newest old entry during compression', async () => {
    mockHistoryRepo.findOldEntriesBefore.mockResolvedValue([
      { id: 'drop', version: 8, changeType: CanvasChangeType.UPDATE },
      { id: 'restore', version: 9, changeType: CanvasChangeType.RESTORE },
      { id: 'checkpoint', version: 10, changeType: CanvasChangeType.UPDATE },
      { id: 'last', version: 11, changeType: CanvasChangeType.UPDATE },
    ]);
    await expect(service.compressHistory(CANVAS)).resolves.toBe(1);
    expect(mockHistoryRepo.deleteBy).toHaveBeenCalledWith({ id: expect.objectContaining({ value: ['drop'] }) });
  });
});
