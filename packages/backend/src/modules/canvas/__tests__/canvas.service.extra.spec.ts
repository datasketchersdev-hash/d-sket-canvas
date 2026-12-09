import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { ForbiddenException, BadRequestException, ConflictException } from '@nestjs/common';

import { CanvasService } from '../canvas.service';
import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { CacheService } from '../../../common/cache';
import { PlanLimitService } from '../../subscription/plan-limit.service';

/**
 * CanvasService Extra Unit Tests
 *
 * Covers methods and branches NOT well-covered in the primary spec:
 * - update: optimistic locking (ConflictException), cache invalidation
 * - duplicate: copy suffix, private default, no folder for non-owner
 * - updateNodes: orphan edge removal, version increment
 * - updateEdges: invalid node refs, version increment
 * - exportAsJsonCanvas: JSON Canvas format output
 * - moveToFolder: null folderId (root), forbidden non-owner
 * - validateJsonCanvas: valid/invalid cases
 * - remove: soft delete status, cache invalidation, forbidden non-owner
 */
describe('CanvasService (extra)', () => {
  let service: CanvasService;
  let canvasRepository: jest.Mocked<Partial<Repository<Canvas>>>;

  const mockUserId = 'user-owner';
  const mockOtherUserId = 'user-other';

  const baseNode: CanvasNode = {
    id: 'node-1',
    type: 'text',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    text: 'Hello',
  };

  const baseNode2: CanvasNode = {
    id: 'node-2',
    type: 'text',
    x: 300,
    y: 0,
    width: 200,
    height: 100,
    text: 'World',
  };

  const baseEdge: CanvasEdge = {
    id: 'edge-1',
    fromNode: 'node-1',
    toNode: 'node-2',
    fromSide: 'right',
    toSide: 'left',
    toEnd: 'arrow',
  };

  const makeCanvas = (overrides: Partial<Canvas> = {}): Partial<Canvas> => ({
    id: 'canvas-1',
    name: 'My Canvas',
    description: 'desc',
    ownerId: mockUserId,
    folderId: null,
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    settings: {
      gridEnabled: true,
      gridSize: 20,
      snapToGrid: false,
      showMinimap: true,
      defaultNodeWidth: 250,
      defaultNodeHeight: 120,
      theme: 'auto',
    },
    status: CanvasStatus.ACTIVE,
    isPublic: false,
    publicSlug: null,
    thumbnailUrl: null,
    version: 1,
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
    owner: { id: mockUserId, name: 'Owner', avatar: null } as any,
    folder: null,
    ...overrides,
  });

  const mockCanvasRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((data: any) => ({ id: 'new-canvas', version: 1, ...data })),
    save: jest.fn(async (entity: any) => entity),
    update: jest.fn(async () => ({ affected: 1 })),
    createQueryBuilder: jest.fn(),
  };

  const mockCacheService = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    getOrSet: jest.fn((_key: string, fn: () => any) => fn()),
    invalidateCanvas: jest.fn().mockResolvedValue(undefined),
    invalidateCanvasList: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CanvasService,
        { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepo },
        { provide: CacheService, useValue: mockCacheService },
        {
          provide: PlanLimitService,
          useValue: {
            getFeatures: jest.fn().mockResolvedValue({
              maxCanvasesPerWorkspace: -1,
              maxTeamMembers: -1,
              maxWorkspaces: -1,
              maxStorageMb: -1,
            }),
          },
        },
        {
          provide: DataSource,
          useValue: { transaction: jest.fn((cb: (m: unknown) => unknown) => cb({})) },
        },
      ],
    }).compile();

    service = module.get<CanvasService>(CanvasService);
    canvasRepository = module.get(getRepositoryToken(Canvas));
  });

  // =========================================================================
  // update — optimistic locking & cache invalidation
  // =========================================================================
  describe('update — optimistic locking', () => {
    it('should throw ConflictException when expectedVersion mismatches current version', async () => {
      const canvas = makeCanvas({ version: 5 });
      mockCanvasRepo.findOne.mockResolvedValue(canvas);

      await expect(
        service.update('canvas-1', mockUserId, { name: 'New Name', expectedVersion: 3 } as any, 3),
      ).rejects.toThrow(ConflictException);
    });

    it('should succeed when expectedVersion matches current version', async () => {
      const canvas = makeCanvas({ version: 5 });
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      mockCanvasRepo.createQueryBuilder.mockReturnValue(qb);
      mockCanvasRepo.findOne
        .mockResolvedValueOnce({ ...canvas })
        .mockResolvedValueOnce({ ...canvas, name: 'Updated', version: 6 });

      const result = await service.update(
        'canvas-1',
        mockUserId,
        { name: 'Updated', expectedVersion: 5 } as any,
        5,
      );

      expect(result.name).toBe('Updated');
      expect(result.version).toBe(6);
    });

    it('should invalidate cache after successful update', async () => {
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      mockCanvasRepo.createQueryBuilder.mockReturnValue(qb);
      mockCanvasRepo.findOne
        .mockResolvedValueOnce({ ...makeCanvas() })
        .mockResolvedValueOnce({ ...makeCanvas(), name: 'X', version: 2 });

      await service.update('canvas-1', mockUserId, { name: 'X', expectedVersion: 1 } as any, 1);

      expect(mockCacheService.invalidateCanvas).toHaveBeenCalledWith('canvas-1', mockUserId);
    });
  });

  // =========================================================================
  // duplicate — copy suffix, private, no folder for non-owner
  // =========================================================================
  describe('duplicate — copy properties', () => {
    it('should append " (Copy)" suffix to name', async () => {
      const original = makeCanvas({ name: 'Original', isPublic: true, ownerId: mockOtherUserId });
      mockCanvasRepo.findOne.mockResolvedValue(original);
      mockCanvasRepo.create.mockImplementation((data: any) => ({ id: 'dup-1', ...data }));
      mockCanvasRepo.save.mockImplementation(async (e: any) => e);

      const result = await service.duplicate('canvas-1', mockUserId);

      expect(result.name).toBe('Original (Copy)');
    });

    it('should set duplicated canvas as private', async () => {
      const original = makeCanvas({ isPublic: true, ownerId: mockOtherUserId });
      mockCanvasRepo.findOne.mockResolvedValue(original);
      mockCanvasRepo.create.mockImplementation((data: any) => ({ id: 'dup-1', ...data }));
      mockCanvasRepo.save.mockImplementation(async (e: any) => e);

      const result = await service.duplicate('canvas-1', mockUserId);

      expect(result.isPublic).toBe(false);
    });

    it('should set folderId to null when duplicated by non-owner', async () => {
      const original = makeCanvas({
        folderId: 'folder-99',
        isPublic: true,
        ownerId: mockOtherUserId,
      });
      mockCanvasRepo.findOne.mockResolvedValue(original);
      mockCanvasRepo.create.mockImplementation((data: any) => ({ id: 'dup-1', ...data }));
      mockCanvasRepo.save.mockImplementation(async (e: any) => e);

      const result = await service.duplicate('canvas-1', mockUserId);

      expect(result.folderId).toBeNull();
    });
  });

  // =========================================================================
  // updateNodes — orphaned edges, version increment
  // =========================================================================
  describe('updateNodes — edge cleanup & versioning', () => {
    it('should remove orphaned edges when a referenced node is deleted', async () => {
      const canvas = makeCanvas({
        nodes: [baseNode, baseNode2],
        edges: [baseEdge],
        version: 3,
      });
      mockCanvasRepo.findOne.mockResolvedValue({ ...canvas, edges: [...canvas.edges!] });
      mockCanvasRepo.save.mockImplementation(async (c: any) => ({ ...c }));

      // Keep only node-1, so edge referencing node-2 should be removed
      const result = await service.updateNodes('canvas-1', mockUserId, [baseNode]);

      expect(result.nodes).toHaveLength(1);
      expect(result.edges).toHaveLength(0);
    });

    it('should increment version after updating nodes', async () => {
      const canvas = makeCanvas({ version: 7, nodes: [baseNode], edges: [] });
      mockCanvasRepo.findOne.mockResolvedValue({ ...canvas });
      mockCanvasRepo.save.mockImplementation(async (c: any) => ({ ...c }));

      const result = await service.updateNodes('canvas-1', mockUserId, [baseNode, baseNode2]);

      expect(result.version).toBe(8);
    });
  });

  // =========================================================================
  // updateEdges — invalid refs, version increment
  // =========================================================================
  describe('updateEdges — validation & versioning', () => {
    it('should throw BadRequestException for edge referencing non-existent fromNode', async () => {
      const canvas = makeCanvas({ nodes: [baseNode2], edges: [] });
      mockCanvasRepo.findOne.mockResolvedValue(canvas);

      const badEdge: CanvasEdge = { id: 'e1', fromNode: 'ghost', toNode: 'node-2' };

      await expect(service.updateEdges('canvas-1', mockUserId, [badEdge])).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for edge referencing non-existent toNode', async () => {
      const canvas = makeCanvas({ nodes: [baseNode], edges: [] });
      mockCanvasRepo.findOne.mockResolvedValue(canvas);

      const badEdge: CanvasEdge = { id: 'e1', fromNode: 'node-1', toNode: 'ghost' };

      await expect(service.updateEdges('canvas-1', mockUserId, [badEdge])).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should increment version after updating edges', async () => {
      const canvas = makeCanvas({
        nodes: [baseNode, baseNode2],
        edges: [],
        version: 4,
      });
      mockCanvasRepo.findOne.mockResolvedValue({ ...canvas });
      mockCanvasRepo.save.mockImplementation(async (c: any) => ({ ...c }));

      const result = await service.updateEdges('canvas-1', mockUserId, [baseEdge]);

      expect(result.version).toBe(5);
      expect(result.edges).toHaveLength(1);
    });
  });

  // =========================================================================
  // exportAsJsonCanvas
  // =========================================================================
  describe('exportAsJsonCanvas', () => {
    it('should return { nodes, edges } in JSON Canvas format', async () => {
      const canvas = makeCanvas({ nodes: [baseNode], edges: [baseEdge] });
      mockCanvasRepo.findOne.mockResolvedValue(canvas);

      const result = await service.exportAsJsonCanvas('canvas-1', mockUserId);

      expect(result).toHaveProperty('nodes');
      expect(result).toHaveProperty('edges');
      expect(result.nodes).toEqual([baseNode]);
      expect(result.edges).toEqual([baseEdge]);
    });

    it('should return empty arrays for canvas with no content', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(makeCanvas());

      const result = await service.exportAsJsonCanvas('canvas-1', mockUserId);

      expect(result.nodes).toEqual([]);
      expect(result.edges).toEqual([]);
    });
  });

  // =========================================================================
  // moveToFolder — null folderId (root), forbidden non-owner
  // =========================================================================
  describe('moveToFolder — extra cases', () => {
    it('should move canvas to root when folderId is null', async () => {
      const canvasInFolder = makeCanvas({ folderId: 'folder-abc', version: 2 });
      const freshCanvas = makeCanvas({ folderId: null, version: 3 });

      mockCanvasRepo.findOne
        .mockResolvedValueOnce(canvasInFolder)
        .mockResolvedValueOnce(freshCanvas);
      mockCanvasRepo.update.mockResolvedValue({ affected: 1 });

      const result = await service.moveToFolder('canvas-1', null, mockUserId);

      expect(mockCanvasRepo.update).toHaveBeenCalledWith('canvas-1', {
        folderId: null,
        version: 3,
      });
      expect(result.folderId).toBeNull();
    });

    it('should throw ForbiddenException when non-owner tries to move', async () => {
      mockCanvasRepo.findOne.mockResolvedValue(makeCanvas());

      await expect(service.moveToFolder('canvas-1', 'folder-x', mockOtherUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // =========================================================================
  // validateJsonCanvas
  // =========================================================================
  describe('validateJsonCanvas — extra cases', () => {
    it('should return { valid: true } for valid canvas data', () => {
      const result = service.validateJsonCanvas({
        nodes: [baseNode, baseNode2],
        edges: [baseEdge],
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should return errors for nodes missing required fields', () => {
      const result = service.validateJsonCanvas({
        nodes: [{ id: 'n', type: 'text' } as any],
        edges: [],
      });

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should return errors for edges referencing non-existent nodes', () => {
      const result = service.validateJsonCanvas({
        nodes: [baseNode],
        edges: [{ id: 'e1', fromNode: 'node-1', toNode: 'missing' } as any],
      });

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // remove — soft delete, cache invalidation, forbidden
  // =========================================================================
  describe('remove — soft delete & cache', () => {
    it('should set status to DELETED (not physically delete)', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...makeCanvas() });
      mockCanvasRepo.update.mockResolvedValue({ affected: 1 });

      await service.remove('canvas-1', mockUserId);

      expect(mockCanvasRepo.update).toHaveBeenCalledWith(
        'canvas-1',
        expect.objectContaining({ status: CanvasStatus.DELETED }),
      );
    });

    it('should invalidate cache after soft delete', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...makeCanvas() });
      mockCanvasRepo.update.mockResolvedValue({ affected: 1 });

      await service.remove('canvas-1', mockUserId);

      expect(mockCacheService.invalidateCanvas).toHaveBeenCalledWith('canvas-1', mockUserId);
    });

    it('should throw ForbiddenException when non-owner tries to delete', async () => {
      mockCanvasRepo.findOne.mockResolvedValue({ ...makeCanvas() });

      await expect(service.remove('canvas-1', mockOtherUserId)).rejects.toThrow(ForbiddenException);
    });
  });
});
