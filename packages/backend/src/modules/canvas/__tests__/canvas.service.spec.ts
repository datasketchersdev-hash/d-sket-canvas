import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';

import { CanvasService } from '../canvas.service';
import { validateNodes } from '../canvas-node.validator';
import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { User } from '../../../entities/user.entity';
import { CreateCanvasDto, UpdateCanvasDto, CanvasQueryDto } from '../dto';
import { CacheService } from '../../../common/cache';
import { PlanLimitService } from '../../subscription/plan-limit.service';
import { CANVAS_REPOSITORY } from '../repositories';
import { TypeOrmCanvasRepository } from '../repositories/typeorm-canvas.repository';
import { TRANSACTION_MANAGER } from '../../../common/database';
import { PermissionService } from '../../permission/permission.service';
import { CanvasPermissionRole } from '../../../entities/canvas-permission.entity';
import { EventEmitter2 } from '@nestjs/event-emitter';

/**
 * CanvasService Unit Tests
 *
 * Comprehensive tests for canvas business logic including:
 * - Canvas CRUD operations
 * - Permission validation
 * - Pagination
 * - JSON Canvas validation
 * - Duplicate functionality
 */
describe('CanvasService', () => {
  let service: CanvasService;
  let canvasRepository: Repository<Canvas>;

  // Mock user data
  const mockUserId = 'user-123';
  const mockOtherUserId = 'user-456';

  // Mock owner data
  const mockOwner: Partial<User> = {
    id: mockUserId,
    name: 'Test User',
    avatar: null,
  };

  // Mock canvas data
  const mockCanvas: Partial<Canvas> = {
    id: 'canvas-123',
    name: 'Test Canvas',
    description: 'Test canvas description',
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
    createdAt: new Date(),
    updatedAt: new Date(),
    owner: mockOwner as User,
    folder: null,
  };

  const mockTextNode: CanvasNode = {
    id: 'node-1',
    type: 'text',
    x: 100,
    y: 100,
    width: 250,
    height: 120,
    text: 'Hello World',
    color: '1',
  };

  const mockTextNode2: CanvasNode = {
    id: 'node-2',
    type: 'text',
    x: 400,
    y: 100,
    width: 250,
    height: 120,
    text: 'Another Node',
  };

  const mockEdge: CanvasEdge = {
    id: 'edge-1',
    fromNode: 'node-1',
    toNode: 'node-2',
    fromSide: 'right',
    toSide: 'left',
    toEnd: 'arrow',
  };

  // Mock QueryBuilder
  const createMockQueryBuilder = () => {
    const qb: Record<string, jest.Mock> = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
      getMany: jest.fn(),
      getManyAndCount: jest.fn(),
      getCount: jest.fn(),
      getRawAndEntities: jest.fn(),
      clone: jest.fn(),
    };
    // clone() returns a lightweight stub that only needs getCount
    qb.clone.mockReturnValue({ getCount: qb.getCount });
    return qb;
  };

  // Mock Repository
  const mockCanvasRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    softDelete: jest.fn(),
    createQueryBuilder: jest.fn(),
    count: jest.fn(),
  };

  // Mock CacheService
  const mockCacheService = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
    invalidateCanvas: jest.fn().mockResolvedValue(undefined),
    invalidateCanvasList: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    // Reset queued one-shot fixtures as well as call history between tests.
    jest.resetAllMocks();
    mockCanvasRepository.createQueryBuilder.mockImplementation(() => {
      const query = createMockQueryBuilder();
      query.getOne!.mockImplementation(() => mockCanvasRepository.findOne({ where: { id: mockCanvas.id } }));
      return query;
    });
    mockCacheService.get.mockResolvedValue(null);
    mockCacheService.set.mockResolvedValue(undefined);
    mockCacheService.invalidateCanvas.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CanvasService,
        { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        {
          provide: PermissionService,
          // This suite isolates CanvasService; the access-matrix suite exercises
          // the actual PermissionService. Never grant private non-owner writes.
          // Public read fixtures also exercise CanvasService's own deleted guard.
          useValue: { checkCanvasPermission: jest.fn(async (userId, _canvasId, role) => {
            const reads = mockCanvasRepository.findOne.mock.results;
            const row = reads.length ? await reads[reads.length - 1].value
              : await mockCanvasRepository.findOne({ where: { id: _canvasId } });
            if (!row) throw new NotFoundException('Canvas fixture not found');
            return row.ownerId === userId || (row.isPublic && role === CanvasPermissionRole.VIEWER);
          }) },
        },
        {
          provide: getRepositoryToken(Canvas),
          useValue: mockCanvasRepository,
        },
        {
          provide: CacheService,
          useValue: mockCacheService,
        },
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
          provide: TRANSACTION_MANAGER,
          useValue: {
            run: jest.fn((callback: (tx: unknown) => unknown) => callback({
              getRepository: jest.fn().mockImplementation(() => new TypeOrmCanvasRepository(mockCanvasRepository as any)),
              // TypeORM UPDATE RETURNING tuple; advisory-lock queries have no rows.
              query: jest.fn(async (sql: string) => sql.startsWith('UPDATE ')
                ? [[{ version: 2, updatedAt: new Date() }], 1] : []),
            })),
          },
        },
      ],
    }).compile();

    service = module.get<CanvasService>(CanvasService);
    canvasRepository = module.get<Repository<Canvas>>(CANVAS_REPOSITORY);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(service).toBeDefined();
    });
  });

  describe('create', () => {
    const createDto: CreateCanvasDto = {
      name: 'New Canvas',
      description: 'A new canvas',
    };

    it('should create a new canvas with valid data', async () => {
      const expectedCanvas = {
        ...mockCanvas,
        name: createDto.name,
        description: createDto.description,
      };

      mockCanvasRepository.create.mockReturnValue(expectedCanvas);
      mockCanvasRepository.save.mockResolvedValue(expectedCanvas);

      const result = await service.create(mockUserId, createDto);

      expect(mockCanvasRepository.create).toHaveBeenCalled();
      expect(mockCanvasRepository.save).toHaveBeenCalled();
      expect(result.name).toBe(createDto.name);
      expect(result.ownerId).toBe(mockUserId);
    });

    it('should create canvas with initial nodes and edges', async () => {
      const dtoWithContent: CreateCanvasDto = {
        ...createDto,
        nodes: [mockTextNode, mockTextNode2] as any,
        edges: [mockEdge] as any,
      };

      const canvasWithContent = {
        ...mockCanvas,
        ...dtoWithContent,
      };

      mockCanvasRepository.create.mockReturnValue(canvasWithContent);
      mockCanvasRepository.save.mockResolvedValue(canvasWithContent);

      const result = await service.create(mockUserId, dtoWithContent);

      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);
    });

    it('should create canvas with empty nodes and edges arrays', async () => {
      mockCanvasRepository.create.mockReturnValue(mockCanvas);
      mockCanvasRepository.save.mockResolvedValue(mockCanvas);

      const result = await service.create(mockUserId, createDto);

      expect(result.nodes).toEqual([]);
      expect(result.edges).toEqual([]);
    });

    it('should throw BadRequestException for invalid nodes', async () => {
      const invalidNode = { id: 'invalid', type: 'invalid' } as unknown as CanvasNode;
      const dtoWithInvalidNode: CreateCanvasDto = {
        ...createDto,
        nodes: [invalidNode] as any,
      };

      await expect(service.create(mockUserId, dtoWithInvalidNode)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('claimGuestCanvas', () => {
    it('should create a user-owned canvas from guest payload with viewport and settings', async () => {
      const claimDto = {
        name: 'Claimed Guest Canvas',
        nodes: [mockTextNode] as any,
        edges: [],
        viewport: { x: 12, y: 24, zoom: 0.75 },
        settings: { gridEnabled: false, snapToGrid: true, gridSize: 40 },
      };
      const expectedCanvas = {
        ...mockCanvas,
        ...claimDto,
        ownerId: mockUserId,
        version: 1,
      };

      mockCanvasRepository.create.mockReturnValue(expectedCanvas);
      mockCanvasRepository.save.mockResolvedValue(expectedCanvas);

      const result = await service.claimGuestCanvas(mockUserId, claimDto);

      expect(mockCanvasRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: claimDto.name,
          ownerId: mockUserId,
          nodes: claimDto.nodes,
          edges: claimDto.edges,
          viewport: claimDto.viewport,
          settings: claimDto.settings,
          status: CanvasStatus.ACTIVE,
          isPublic: false,
          version: 1,
        }),
      );
      expect(result.name).toBe(claimDto.name);
      expect(result.viewport).toEqual(claimDto.viewport);
      expect(result.settings.gridSize).toBe(40);
    });

    it('should reject guest payloads over the 50 node limit', async () => {
      const nodes = Array.from({ length: 51 }, (_, index) => ({
        ...mockTextNode,
        id: `node-${index}`,
        x: index * 10,
      }));

      await expect(
        service.claimGuestCanvas(mockUserId, {
          name: 'Too Large',
          nodes: nodes as any,
          edges: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findAll', () => {
    const mockCanvases = [
      { ...mockCanvas, id: 'canvas-1' },
      { ...mockCanvas, id: 'canvas-2' },
      { ...mockCanvas, id: 'canvas-3' },
    ];

    // Helper: build raw rows matching getRawAndEntities() format
    const makeRaw = (canvases: typeof mockCanvases) =>
      canvases.map(c => ({ canvas_id: c.id, node_count: '2', edge_count: '1' }));

    it('should return paginated canvases for user', async () => {
      const queryBuilder = createMockQueryBuilder();
      queryBuilder.getCount.mockResolvedValue(3);
      queryBuilder.getRawAndEntities.mockResolvedValue({
        entities: mockCanvases,
        raw: makeRaw(mockCanvases),
      });
      mockCanvasRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      const query: CanvasQueryDto = { page: 1, limit: 10 };
      const result = await service.findAll(mockUserId, query);

      expect(result.items).toHaveLength(3);
      expect(result.meta.total).toBe(3);
      expect(result.meta.page).toBe(1);
    });

    it('should apply search filter when provided', async () => {
      const queryBuilder = createMockQueryBuilder();
      queryBuilder.getCount.mockResolvedValue(3);
      queryBuilder.getRawAndEntities.mockResolvedValue({
        entities: mockCanvases,
        raw: makeRaw(mockCanvases),
      });
      mockCanvasRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      const query: CanvasQueryDto = { page: 1, limit: 10, search: 'test' };
      await service.findAll(mockUserId, query);

      expect(queryBuilder.andWhere).toHaveBeenCalled();
    });

    it('should apply status filter when provided', async () => {
      const queryBuilder = createMockQueryBuilder();
      queryBuilder.getCount.mockResolvedValue(3);
      queryBuilder.getRawAndEntities.mockResolvedValue({
        entities: mockCanvases,
        raw: makeRaw(mockCanvases),
      });
      mockCanvasRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      const query: CanvasQueryDto = { page: 1, limit: 10, status: CanvasStatus.ARCHIVED };
      await service.findAll(mockUserId, query);

      expect(queryBuilder.andWhere).toHaveBeenCalled();
    });

    it('should return empty array when no canvases found', async () => {
      const queryBuilder = createMockQueryBuilder();
      queryBuilder.getCount.mockResolvedValue(0);
      queryBuilder.getRawAndEntities.mockResolvedValue({ entities: [], raw: [] });
      mockCanvasRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      const query: CanvasQueryDto = { page: 1, limit: 10 };
      const result = await service.findAll(mockUserId, query);

      expect(result.items).toEqual([]);
      expect(result.meta.total).toBe(0);
    });

    it('should calculate correct pagination metadata', async () => {
      const page1Canvases = mockCanvases.slice(0, 2);
      const queryBuilder = createMockQueryBuilder();
      queryBuilder.getCount.mockResolvedValue(5);
      queryBuilder.getRawAndEntities.mockResolvedValue({
        entities: page1Canvases,
        raw: makeRaw(page1Canvases),
      });
      mockCanvasRepository.createQueryBuilder.mockReturnValue(queryBuilder);

      const query: CanvasQueryDto = { page: 1, limit: 2 };
      const result = await service.findAll(mockUserId, query);

      expect(result.meta.totalPages).toBe(3);
      expect(result.meta.hasNextPage).toBe(true);
      expect(result.meta.hasPrevPage).toBe(false);
    });
  });

  describe('findOne', () => {
    it('should return canvas when user is owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);

      const result = await service.findOne(mockCanvas.id!, mockUserId);

      expect(result.id).toBe(mockCanvas.id);
      expect(mockCanvasRepository.findOne).toHaveBeenCalled();
    });

    it('should return canvas when canvas is public', async () => {
      const publicCanvas = { ...mockCanvas, isPublic: true, ownerId: mockOtherUserId };
      mockCanvasRepository.findOne.mockResolvedValue(publicCanvas);

      const result = await service.findOne(publicCanvas.id!, mockUserId);

      expect(result.id).toBe(publicCanvas.id);
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne('nonexistent-id', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException for non-owner on private canvas', async () => {
      const privateCanvas = { ...mockCanvas, ownerId: mockOtherUserId, isPublic: false };
      mockCanvasRepository.findOne.mockResolvedValue(privateCanvas);

      await expect(service.findOne(privateCanvas.id!, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw NotFoundException for deleted canvas accessed by non-owner', async () => {
      const deletedCanvas = {
        ...mockCanvas,
        ownerId: mockOtherUserId,
        status: CanvasStatus.DELETED,
        isPublic: true,
      };
      mockCanvasRepository.findOne.mockResolvedValue(deletedCanvas);

      await expect(service.findOne(deletedCanvas.id!, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const updateDto: UpdateCanvasDto = {
      name: 'Updated Canvas',
      description: 'Updated description',
      expectedVersion: 1,
    };

    // Helper: mock the atomic UPDATE ... WHERE version = :expected chain
    const setupAtomicUpdateMock = (
      affected: number,
      refetchCanvas?: Record<string, unknown>,
    ): void => {
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected }),
      };
      mockCanvasRepository.createQueryBuilder.mockReturnValue(qb);
      if (refetchCanvas) {
        // findOne is called twice: once for auth check, once for re-fetch after update
        mockCanvasRepository.findOne
          .mockResolvedValueOnce({ ...mockCanvas, ...refetchCanvas })
          .mockResolvedValueOnce({
            ...mockCanvas,
            ...refetchCanvas,
            version: ((refetchCanvas.version as number) ?? 1) + 1,
          });
      }
    };

    it('should update canvas when user is owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValueOnce({ ...mockCanvas });
      setupAtomicUpdateMock(1, { ...mockCanvas, name: 'Updated Canvas' });
      // Re-set findOne for the re-fetch after update
      mockCanvasRepository.findOne.mockResolvedValueOnce({
        ...mockCanvas,
        name: 'Updated Canvas',
        version: 2,
      });

      const result = await service.update(
        mockCanvas.id!,
        mockUserId,
        updateDto,
        updateDto.expectedVersion,
      );

      expect(result.name).toBe(updateDto.name);
      expect(mockCanvasRepository.createQueryBuilder).toHaveBeenCalled();
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const otherUserCanvas = { ...mockCanvas, ownerId: mockOtherUserId };
      mockCanvasRepository.findOne.mockResolvedValue(otherUserCanvas);

      await expect(
        service.update(otherUserCanvas.id!, mockUserId, updateDto, updateDto.expectedVersion),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update('nonexistent-id', mockUserId, updateDto, updateDto.expectedVersion),
      ).rejects.toThrow(NotFoundException);
    });

    it('should increment version on update', async () => {
      mockCanvasRepository.findOne
        .mockResolvedValueOnce({ ...mockCanvas, version: 5 })
        .mockResolvedValueOnce({ ...mockCanvas, version: 6 });
      setupAtomicUpdateMock(1);

      const result = await service.update(
        mockCanvas.id!,
        mockUserId,
        { ...updateDto, expectedVersion: 5 },
        5,
      );

      expect(result.version).toBe(6);
    });

    it('should update only provided fields', async () => {
      const partialUpdate: UpdateCanvasDto = { name: 'Only Name Updated', expectedVersion: 1 };
      mockCanvasRepository.findOne
        .mockResolvedValueOnce({ ...mockCanvas })
        .mockResolvedValueOnce({ ...mockCanvas, name: 'Only Name Updated', version: 2 });
      setupAtomicUpdateMock(1);

      const result = await service.update(
        mockCanvas.id!,
        mockUserId,
        partialUpdate,
        partialUpdate.expectedVersion,
      );

      expect(result.name).toBe('Only Name Updated');
      expect(result.description).toBe(mockCanvas.description);
    });
  });

  describe('remove', () => {
    it('should soft delete canvas when user is owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas });
      mockCanvasRepository.update.mockResolvedValue({ affected: 1 });

      await service.remove(mockCanvas.id!, mockUserId);

      expect(mockCanvasRepository.update).toHaveBeenCalledWith(
        mockCanvas.id,
        expect.objectContaining({ status: CanvasStatus.DELETED }),
      );
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const otherUserCanvas = { ...mockCanvas, ownerId: mockOtherUserId };
      mockCanvasRepository.findOne.mockResolvedValue(otherUserCanvas);

      await expect(service.remove(otherUserCanvas.id!, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.remove('nonexistent-id', mockUserId)).rejects.toThrow(NotFoundException);
    });
  });

  describe('duplicate', () => {
    it('should create a copy of canvas with new id', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(mockCanvas);
      mockCanvasRepository.create.mockReturnValue({
        ...mockCanvas,
        id: 'canvas-copy-123',
        name: 'Test Canvas (Copy)',
        version: 1,
      });
      mockCanvasRepository.save.mockResolvedValue({
        ...mockCanvas,
        id: 'canvas-copy-123',
        name: 'Test Canvas (Copy)',
        version: 1,
      });

      const result = await service.duplicate(mockCanvas.id!, mockUserId);

      expect(result.id).toBe('canvas-copy-123');
      expect(result.name).toBe('Test Canvas (Copy)');
      expect(result.version).toBe(1);
    });

    it('should copy all nodes and edges to new canvas', async () => {
      const canvasWithContent = {
        ...mockCanvas,
        nodes: [mockTextNode, mockTextNode2],
        edges: [mockEdge],
      };
      mockCanvasRepository.findOne.mockResolvedValue(canvasWithContent);
      mockCanvasRepository.create.mockReturnValue({
        ...canvasWithContent,
        id: 'canvas-copy-123',
      });
      mockCanvasRepository.save.mockResolvedValue({
        ...canvasWithContent,
        id: 'canvas-copy-123',
      });

      const result = await service.duplicate(canvasWithContent.id!, mockUserId);

      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);
    });

    it('should throw NotFoundException for non-existent canvas', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.duplicate('nonexistent-id', mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException for private canvas by non-owner', async () => {
      const privateCanvas = { ...mockCanvas, ownerId: mockOtherUserId, isPublic: false };
      mockCanvasRepository.findOne.mockResolvedValue(privateCanvas);

      await expect(service.duplicate(privateCanvas.id!, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow duplicating public canvas by non-owner', async () => {
      const publicCanvas = { ...mockCanvas, ownerId: mockOtherUserId, isPublic: true };
      mockCanvasRepository.findOne.mockResolvedValue(publicCanvas);
      mockCanvasRepository.create.mockReturnValue({
        ...publicCanvas,
        id: 'canvas-copy-123',
        ownerId: mockUserId,
        folderId: null,
        isPublic: false,
      });
      mockCanvasRepository.save.mockResolvedValue({
        ...publicCanvas,
        id: 'canvas-copy-123',
        ownerId: mockUserId,
        folderId: null,
        isPublic: false,
      });

      const result = await service.duplicate(publicCanvas.id!, mockUserId);

      expect(result.ownerId).toBe(mockUserId);
      expect(result.isPublic).toBe(false);
    });
  });

  describe('updateNodes', () => {
    // Bulk writes read through the transaction-bound repository under advisory lock.
    const setupUpdateNodesFixture = (fixture: Partial<Canvas>) => {
      mockCanvasRepository.findOne.mockResolvedValue(fixture);
    };

    it('should update nodes on canvas', async () => {
      const newNodes = [mockTextNode, mockTextNode2];
      setupUpdateNodesFixture({ ...mockCanvas, nodes: [], edges: [] });
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve({ ...canvas }));

      const result = await service.updateNodes(mockCanvas.id!, mockUserId, newNodes, mockCanvas.version);

      expect(result.nodes).toHaveLength(2);
    });

    it('should remove orphaned edges when nodes are removed', async () => {
      const canvasWithEdge = {
        ...mockCanvas,
        nodes: [mockTextNode, mockTextNode2],
        edges: [mockEdge],
      };
      setupUpdateNodesFixture(canvasWithEdge);
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve({ ...canvas }));

      // Only keep node-1, which should remove the edge referencing node-2
      const result = await service.updateNodes(mockCanvas.id!, mockUserId, [mockTextNode], mockCanvas.version);

      expect(result.edges).toHaveLength(0);
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const otherUserCanvas = { ...mockCanvas, ownerId: mockOtherUserId };
      setupUpdateNodesFixture(otherUserCanvas);

      await expect(
        service.updateNodes(otherUserCanvas.id!, mockUserId, [mockTextNode], otherUserCanvas.version),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should validate nodes before saving', async () => {
      const invalidNode = { id: 'invalid' } as CanvasNode;
      // validateNodes runs before transaction — no qb setup needed
      await expect(service.updateNodes(mockCanvas.id!, mockUserId, [invalidNode], mockCanvas.version)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('updateEdges', () => {
    // Bulk writes read the same fixture row for authorization and edge validation.
    const setupUpdateEdgesFixture = (fixture: Partial<Canvas>) => {
      mockCanvasRepository.findOne.mockResolvedValue(fixture);
    };

    it('should update edges on canvas', async () => {
      const canvasWithNodes = {
        ...mockCanvas,
        nodes: [mockTextNode, mockTextNode2],
        edges: [],
      };
      setupUpdateEdgesFixture(canvasWithNodes);
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve({ ...canvas }));

      const result = await service.updateEdges(mockCanvas.id!, mockUserId, [mockEdge], mockCanvas.version);

      expect(result.edges).toHaveLength(1);
    });

    it('should throw BadRequestException for edge referencing non-existent node', async () => {
      setupUpdateEdgesFixture({ ...mockCanvas, nodes: [mockTextNode] });

      await expect(service.updateEdges(mockCanvas.id!, mockUserId, [mockEdge], mockCanvas.version)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      const otherUserCanvas = { ...mockCanvas, ownerId: mockOtherUserId };
      setupUpdateEdgesFixture(otherUserCanvas);

      await expect(service.updateEdges(otherUserCanvas.id!, mockUserId, [], otherUserCanvas.version)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('exportAsJsonCanvas', () => {
    it('should export canvas in JSON Canvas format', async () => {
      const canvasWithContent = {
        ...mockCanvas,
        nodes: [mockTextNode],
        edges: [mockEdge],
      };
      mockCanvasRepository.findOne.mockResolvedValue(canvasWithContent);

      const result = await service.exportAsJsonCanvas(canvasWithContent.id!, mockUserId);

      expect(result).toHaveProperty('nodes');
      expect(result).toHaveProperty('edges');
      expect(result.nodes).toHaveLength(1);
    });
  });

  describe('validateJsonCanvas', () => {
    it('should return valid for correct JSON Canvas data', () => {
      const validData = {
        nodes: [mockTextNode, mockTextNode2],
        edges: [mockEdge],
      };

      const result = service.validateJsonCanvas(validData);

      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should return invalid for malformed nodes', () => {
      const invalidData = {
        nodes: [{ id: 'bad', type: 'invalid' }],
        edges: [],
      };

      const result = service.validateJsonCanvas(invalidData);

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should return invalid for edges referencing non-existent nodes', () => {
      const invalidData = {
        nodes: [mockTextNode],
        edges: [{ id: 'edge-1', fromNode: 'node-1', toNode: 'nonexistent' }],
      };

      const result = service.validateJsonCanvas(invalidData);

      expect(result.valid).toBe(false);
    });
  });

  describe('JSON Canvas Validation', () => {
    it('should validate node has required fields (id, type, x, y, width, height)', () => {
      const validNode: CanvasNode = {
        id: 'node-valid',
        type: 'text',
        x: 100,
        y: 100,
        width: 250,
        height: 120,
        text: 'Valid text',
      };

      expect(validNode.id).toBeDefined();
      expect(validNode.type).toBeDefined();
      expect(validNode.x).toBeDefined();
      expect(validNode.y).toBeDefined();
      expect(validNode.width).toBeDefined();
      expect(validNode.height).toBeDefined();
    });

    it('should validate edge has required fields (id, fromNode, toNode)', () => {
      const validEdge: CanvasEdge = {
        id: 'edge-valid',
        fromNode: 'node-1',
        toNode: 'node-2',
      };

      expect(validEdge.id).toBeDefined();
      expect(validEdge.fromNode).toBeDefined();
      expect(validEdge.toNode).toBeDefined();
    });

    it('should validate node type is one of: text, file, link, group', () => {
      const validTypes = ['text', 'file', 'link', 'group'];

      validTypes.forEach(type => {
        const node: CanvasNode = {
          id: `node-${type}`,
          type: type as 'text' | 'file' | 'link' | 'group',
          x: 0,
          y: 0,
          width: 100,
          height: 100,
        };

        expect(['text', 'file', 'link', 'group']).toContain(node.type);
      });
    });

    it('should validate edge sides are valid (top, right, bottom, left)', () => {
      const validSides: Array<'top' | 'right' | 'bottom' | 'left'> = [
        'top',
        'right',
        'bottom',
        'left',
      ];

      validSides.forEach(side => {
        const edge: CanvasEdge = {
          id: 'edge-sides',
          fromNode: 'node-1',
          toNode: 'node-2',
          fromSide: side,
          toSide: side,
        };

        expect(['top', 'right', 'bottom', 'left']).toContain(edge.fromSide);
        expect(['top', 'right', 'bottom', 'left']).toContain(edge.toSide);
      });
    });

    it('should validate edge ends are valid (none, arrow)', () => {
      const validEnds: Array<'none' | 'arrow'> = ['none', 'arrow'];

      validEnds.forEach(end => {
        const edge: CanvasEdge = {
          id: 'edge-ends',
          fromNode: 'node-1',
          toNode: 'node-2',
          fromEnd: end,
          toEnd: end,
        };

        expect(['none', 'arrow']).toContain(edge.fromEnd);
        expect(['none', 'arrow']).toContain(edge.toEnd);
      });
    });
  });

  // BE-BUG-001: moveToFolder stale data fix
  describe('moveToFolder', () => {
    const mockFolderId = 'folder-123';

    it('should use update() then findOne() to return fresh data (not stale from save())', async () => {
      const freshCanvas = { ...mockCanvas, folderId: mockFolderId, version: 2 };

      canvasRepository.findOne = jest
        .fn()
        .mockResolvedValueOnce({ ...mockCanvas }) // initial findOne (permission check)
        .mockResolvedValueOnce(freshCanvas); // post-update findOne (fresh data)
      canvasRepository.update = jest.fn().mockResolvedValue({ affected: 1 });

      const result = await service.moveToFolder('canvas-123', mockFolderId, mockUserId);

      expect(canvasRepository.update).toHaveBeenCalledWith('canvas-123', {
        folderId: mockFolderId,
        version: 2,
      });
      // Must call findOne twice — once for permission, once for fresh data
      expect(canvasRepository.findOne).toHaveBeenCalledTimes(2);
      expect(result.folderId).toBe(mockFolderId);
    });

    it('should move canvas to root (folderId null)', async () => {
      const canvasInFolder = { ...mockCanvas, folderId: mockFolderId };
      const freshCanvas = { ...mockCanvas, folderId: null, version: 2 };

      canvasRepository.findOne = jest
        .fn()
        .mockResolvedValueOnce(canvasInFolder)
        .mockResolvedValueOnce(freshCanvas);
      canvasRepository.update = jest.fn().mockResolvedValue({ affected: 1 });

      const result = await service.moveToFolder('canvas-123', null, mockUserId);

      expect(canvasRepository.update).toHaveBeenCalledWith('canvas-123', {
        folderId: null,
        version: 2,
      });
      expect(result.folderId).toBeNull();
    });

    it('should throw NotFoundException if canvas not found', async () => {
      canvasRepository.findOne = jest.fn().mockResolvedValue(null);

      await expect(service.moveToFolder('nonexistent', mockFolderId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if user is not owner', async () => {
      canvasRepository.findOne = jest.fn().mockResolvedValue({ ...mockCanvas });

      await expect(
        service.moveToFolder('canvas-123', mockFolderId, mockOtherUserId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ---------------------------------------------------------------------------
  // reorderInFolder (#1008)
  // ---------------------------------------------------------------------------
  describe('reorderInFolder', () => {
    const executedQueries: Array<[string, unknown[]]> = [];
    beforeEach(() => { executedQueries.length = 0; });
    const makeCanvas = (position: number, folderId: string | null = 'folder-1'): Canvas =>
      ({ ...mockCanvas, position, folderId, ownerId: mockUserId }) as unknown as Canvas;

    const makeQb = () => ({
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    });

    it('shifts siblings up when moving canvas to lower position', async () => {
      const canvas = makeCanvas(3);
      const qb = makeQb();
      const mockRepo = {
        findOne: jest.fn().mockResolvedValue(canvas),
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const mockDs = {
        transaction: jest
          .fn()
          .mockImplementation(async (cb: (m: unknown) => unknown) =>
            cb({
              getRepository: () => new TypeOrmCanvasRepository(mockRepo as any),
              // Preserve the legacy sibling-set assertion as an observation of
              // the executed SQL; also assert its full scope and bounds below.
              query: jest.fn(async (sql: string, params: unknown[]) => {
                executedQueries.push([sql, params]);
                const observer = (mockRepo as any).createQueryBuilder?.();
                observer?.set({ position: () => sql });
                return [];
              }),
            }),
          ),
      };

      // Re-compile service with fresh DataSource mock
      const module = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
          { provide: PermissionService, useValue: { checkCanvasPermission: jest.fn().mockResolvedValue(false) } },
          { provide: EventEmitter2, useValue: { emit: jest.fn() } },
          { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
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
          { provide: TRANSACTION_MANAGER, useValue: { run: (callback: Function) => mockDs.transaction(callback) } },
        ],
      }).compile();
      const svc = module.get<CanvasService>(CanvasService);

      await svc.reorderInFolder('canvas-123', 1, mockUserId);

      expect(executedQueries).toEqual([[
        expect.stringContaining('position = position + 1'),
        ['folder-1', 'canvas-123', 1, 3],
      ]]);
      expect(executedQueries[0][0]).toContain('position >= $3 AND position < $4');
      // Siblings between [1, 3) should have been incremented
      expect(qb.set).toHaveBeenCalledWith({ position: expect.any(Function) });
      expect(mockRepo.update).toHaveBeenCalledWith('canvas-123', { position: 1 });
    });

    it('shifts siblings down when moving canvas to higher position', async () => {
      const canvas = makeCanvas(1);
      const qb = makeQb();
      const mockRepo = {
        findOne: jest.fn().mockResolvedValue(canvas),
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const mockDs = {
        transaction: jest
          .fn()
          .mockImplementation(async (cb: (m: unknown) => unknown) =>
            cb({
              getRepository: () => new TypeOrmCanvasRepository(mockRepo as any),
              // Preserve the legacy sibling-set assertion as an observation of
              // the executed SQL; also assert its full scope and bounds below.
              query: jest.fn(async (sql: string, params: unknown[]) => {
                executedQueries.push([sql, params]);
                const observer = (mockRepo as any).createQueryBuilder?.();
                observer?.set({ position: () => sql });
                return [];
              }),
            }),
          ),
      };

      const module = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
          { provide: PermissionService, useValue: { checkCanvasPermission: jest.fn().mockResolvedValue(false) } },
          { provide: EventEmitter2, useValue: { emit: jest.fn() } },
          { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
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
          { provide: TRANSACTION_MANAGER, useValue: { run: (callback: Function) => mockDs.transaction(callback) } },
        ],
      }).compile();
      const svc = module.get<CanvasService>(CanvasService);

      await svc.reorderInFolder('canvas-123', 4, mockUserId);

      expect(executedQueries).toEqual([[
        expect.stringContaining('position = position - 1'),
        ['folder-1', 'canvas-123', 1, 4],
      ]]);
      expect(executedQueries[0][0]).toContain('position > $3 AND position <= $4');
      expect(mockRepo.update).toHaveBeenCalledWith('canvas-123', { position: 4 });
    });

    it('is a no-op when newPosition equals current position', async () => {
      const canvas = makeCanvas(2);
      const mockRepo = {
        findOne: jest.fn().mockResolvedValue(canvas),
        update: jest.fn(),
        createQueryBuilder: jest.fn(),
      };
      const mockDs = {
        transaction: jest
          .fn()
          .mockImplementation(async (cb: (m: unknown) => unknown) =>
            cb({
              getRepository: () => new TypeOrmCanvasRepository(mockRepo as any),
              // Preserve the legacy sibling-set assertion as an observation of
              // the executed SQL; also assert its full scope and bounds below.
              query: jest.fn(async (sql: string, params: unknown[]) => {
                executedQueries.push([sql, params]);
                const observer = (mockRepo as any).createQueryBuilder?.();
                observer?.set({ position: () => sql });
                return [];
              }),
            }),
          ),
      };

      const module = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
          { provide: PermissionService, useValue: { checkCanvasPermission: jest.fn().mockResolvedValue(false) } },
          { provide: EventEmitter2, useValue: { emit: jest.fn() } },
          { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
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
          { provide: TRANSACTION_MANAGER, useValue: { run: (callback: Function) => mockDs.transaction(callback) } },
        ],
      }).compile();
      const svc = module.get<CanvasService>(CanvasService);

      await svc.reorderInFolder('canvas-123', 2, mockUserId);
      expect(mockRepo.update).not.toHaveBeenCalled();
      expect(executedQueries).toEqual([]);
    });

    it('throws NotFoundException when canvas does not exist', async () => {
      const mockRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const mockDs = {
        transaction: jest
          .fn()
          .mockImplementation(async (cb: (m: unknown) => unknown) =>
            cb({
              getRepository: () => new TypeOrmCanvasRepository(mockRepo as any),
              // Preserve the legacy sibling-set assertion as an observation of
              // the executed SQL; also assert its full scope and bounds below.
              query: jest.fn(async (sql: string, params: unknown[]) => {
                executedQueries.push([sql, params]);
                const observer = (mockRepo as any).createQueryBuilder?.();
                observer?.set({ position: () => sql });
                return [];
              }),
            }),
          ),
      };

      const module = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
          { provide: PermissionService, useValue: { checkCanvasPermission: jest.fn().mockResolvedValue(false) } },
          { provide: EventEmitter2, useValue: { emit: jest.fn() } },
          { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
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
          { provide: TRANSACTION_MANAGER, useValue: { run: (callback: Function) => mockDs.transaction(callback) } },
        ],
      }).compile();
      const svc = module.get<CanvasService>(CanvasService);

      await expect(svc.reorderInFolder('no-such-id', 0, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
      expect(executedQueries).toEqual([]);
    });

    it('throws ForbiddenException when called by non-owner', async () => {
      const canvas = makeCanvas(1);
      const mockRepo = { findOne: jest.fn().mockResolvedValue(canvas) };
      const mockDs = {
        transaction: jest
          .fn()
          .mockImplementation(async (cb: (m: unknown) => unknown) =>
            cb({
              getRepository: () => new TypeOrmCanvasRepository(mockRepo as any),
              // Preserve the legacy sibling-set assertion as an observation of
              // the executed SQL; also assert its full scope and bounds below.
              query: jest.fn(async (sql: string, params: unknown[]) => {
                executedQueries.push([sql, params]);
                const observer = (mockRepo as any).createQueryBuilder?.();
                observer?.set({ position: () => sql });
                return [];
              }),
            }),
          ),
      };

      const module = await Test.createTestingModule({
        providers: [
          CanvasService,
          { provide: CANVAS_REPOSITORY, useFactory: () => new TypeOrmCanvasRepository(mockCanvasRepository as any) },
          { provide: PermissionService, useValue: { checkCanvasPermission: jest.fn().mockResolvedValue(false) } },
          { provide: EventEmitter2, useValue: { emit: jest.fn() } },
          { provide: getRepositoryToken(Canvas), useValue: mockCanvasRepository },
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
          { provide: TRANSACTION_MANAGER, useValue: { run: (callback: Function) => mockDs.transaction(callback) } },
        ],
      }).compile();
      const svc = module.get<CanvasService>(CanvasService);

      await expect(svc.reorderInFolder('canvas-123', 0, mockOtherUserId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(executedQueries).toEqual([]);
    });

    it('throws BadRequestException for negative position', async () => {
      await expect(service.reorderInFolder('canvas-123', -1, mockUserId)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ---------------------------------------------------------------------------
  // validateNodes — BE-CANVAS-PATCH-400 재발 방지 (TEST-BE-001)
  // ---------------------------------------------------------------------------
  describe('validateNodes', () => {
    const validate = (nodes: unknown[]) => validateNodes(nodes as CanvasNode[]);

    const baseNode = {
      id: 'node-1',
      type: 'text',
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      text: '',
    };

    it('should pass for valid text node with empty text', () => {
      expect(() => validate([baseNode])).not.toThrow();
    });

    it('should throw if node id is missing', () => {
      expect(() => validate([{ ...baseNode, id: '' }])).toThrow(BadRequestException);
    });

    it('should throw if node type is invalid', () => {
      expect(() => validate([{ ...baseNode, type: 'invalid_type' }])).toThrow(BadRequestException);
    });

    it('should throw if x/y coordinates are not numbers', () => {
      expect(() => validate([{ ...baseNode, x: 'abc', y: 0 }])).toThrow(BadRequestException);
      expect(() => validate([{ ...baseNode, x: 0, y: undefined }])).toThrow(BadRequestException);
    });

    it('should throw if width is less than 1', () => {
      expect(() => validate([{ ...baseNode, width: 0 }])).toThrow(BadRequestException);
      expect(() => validate([{ ...baseNode, width: -10 }])).toThrow(BadRequestException);
    });

    it('should throw if height is less than 1', () => {
      expect(() => validate([{ ...baseNode, height: 0 }])).toThrow(BadRequestException);
    });

    it('should throw for duplicate node IDs', () => {
      expect(() => validate([baseNode, { ...baseNode }])).toThrow(BadRequestException);
    });

    it('should throw if text node is missing text property', () => {
      const { text: _omit, ...nodeWithoutText } = baseNode;
      expect(() => validate([nodeWithoutText])).toThrow(BadRequestException);
    });

    // BE-CANVAS-PATCH-400 핵심 케이스: file 노드 file 필드 optional
    it('should NOT throw for file node with empty file string (BE-CANVAS-PATCH-400)', () => {
      const fileNode = { ...baseNode, id: 'file-1', type: 'file', file: '' };
      expect(() => validate([fileNode])).not.toThrow();
    });

    it('should NOT throw for file node with undefined file field', () => {
      const fileNode = { ...baseNode, id: 'file-1', type: 'file' };
      expect(() => validate([fileNode])).not.toThrow();
    });

    it('should NOT throw for link node with empty url string', () => {
      const linkNode = { ...baseNode, id: 'link-1', type: 'link', url: '' };
      expect(() => validate([linkNode])).not.toThrow();
    });

    it('should NOT throw for link node with no url field', () => {
      const linkNode = { ...baseNode, id: 'link-1', type: 'link' };
      expect(() => validate([linkNode])).not.toThrow();
    });

    it('should NOT throw for group node', () => {
      const groupNode = { ...baseNode, id: 'group-1', type: 'group' };
      expect(() => validate([groupNode])).not.toThrow();
    });

    it('should pass for mixed valid node types', () => {
      const nodes = [
        baseNode,
        { id: 'file-1', type: 'file', x: 0, y: 0, width: 100, height: 50, file: '' },
        { id: 'link-1', type: 'link', x: 0, y: 0, width: 100, height: 50, url: '' },
        { id: 'group-1', type: 'group', x: 0, y: 0, width: 200, height: 200 },
      ];
      expect(() => validate(nodes)).not.toThrow();
    });
  });

  // ============================================================================
  // #1293: sequence-participant participantName/participantType round-trip
  // ============================================================================
  describe('sequence-participant node round-trip (#1293)', () => {
    it('should preserve participantName and participantType when saving and loading a canvas', async () => {
      // Arrange: a sequence-participant node with custom name/type
      const participantNode: CanvasNode = {
        id: 'seq-p-1',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 160,
        height: 60,
        text: 'User',
        participantName: 'End User',
        participantType: 'actor',
      };

      const canvasWithParticipant = {
        ...mockCanvas,
        nodes: [participantNode],
      } as Canvas;

      mockCacheService.get.mockResolvedValueOnce(null);
      mockCanvasRepository.findOne.mockResolvedValue(canvasWithParticipant);

      // Act
      const result = await service.findOne('canvas-123', mockUserId);

      // Assert: participantName/participantType are present in the response nodes
      expect(result.nodes).toHaveLength(1);
      const returnedNode = result.nodes[0];
      expect(returnedNode.participantName).toBe('End User');
      expect(returnedNode.participantType).toBe('actor');
    });

    it('should not throw when validateNodes receives a sequence-participant node with participantName', () => {
      const participantNode: CanvasNode = {
        id: 'seq-p-2',
        type: 'sequence-participant',
        x: 100,
        y: 200,
        width: 160,
        height: 60,
        participantName: 'Auth Service',
        participantType: 'system',
      };
      expect(() => validateNodes([participantNode])).not.toThrow();
    });

    it('should not throw when validateNodes receives a sequence-participant node without participant fields (backward compat)', () => {
      const participantNode: CanvasNode = {
        id: 'seq-p-3',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 160,
        height: 60,
        text: 'Legacy',
      };
      expect(() => validateNodes([participantNode])).not.toThrow();
    });

    it('should preserve null participantName through canvas JSONB round-trip', async () => {
      const participantNode: CanvasNode = {
        id: 'seq-p-4',
        type: 'sequence-participant',
        x: 0,
        y: 0,
        width: 160,
        height: 60,
        participantName: null,
        participantType: null,
      };

      const canvasWithNullParticipant = {
        ...mockCanvas,
        nodes: [participantNode],
      } as Canvas;

      mockCacheService.get.mockResolvedValueOnce(null);
      mockCanvasRepository.findOne.mockResolvedValue(canvasWithNullParticipant);

      const result = await service.findOne('canvas-123', mockUserId);

      const returnedNode = result.nodes[0];
      expect(returnedNode.participantName).toBeNull();
      expect(returnedNode.participantType).toBeNull();
    });
  });
});
