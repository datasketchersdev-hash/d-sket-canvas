import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, ForbiddenException } from '@nestjs/common';

import { CanvasService } from '../canvas.service';
import { Canvas, CanvasStatus } from '../../../entities/canvas.entity';
import { Folder } from '../../../entities/folder.entity';
import { CacheService } from '../../../common/cache';
import { PlanLimitService } from '../../subscription/plan-limit.service';

/**
 * Canvas Folder Operations Tests
 *
 * Tests for canvas operations related to folders:
 * - Move canvas to folder
 * - Move canvas to root (via moveToFolder with null)
 * - Copy canvas to folder
 * - Reorder canvas in folder
 */
describe('Canvas Folder Operations', () => {
  let service: CanvasService;
  let canvasRepository: Repository<Canvas>;
  let folderRepository: Repository<Folder>;

  // Mock data
  const mockUserId = 'user-123';
  const mockWorkspaceId = 'workspace-123';

  const mockFolder: Partial<Folder> = {
    id: 'folder-1',
    name: 'Test Folder',
    workspaceId: mockWorkspaceId,
    parentId: null,
    path: '/',
    sortOrder: 0,
    isArchived: false,
  };

  const mockSubfolder: Partial<Folder> = {
    id: 'folder-2',
    name: 'Subfolder',
    workspaceId: mockWorkspaceId,
    parentId: 'folder-1',
    path: '/folder-1/',
    sortOrder: 0,
    isArchived: false,
  };

  const mockCanvas: Partial<Canvas> = {
    id: 'canvas-1',
    name: 'Test Canvas',
    description: 'Test description',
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
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockCanvasInFolder: Partial<Canvas> = {
    ...mockCanvas,
    id: 'canvas-2',
    name: 'Canvas In Folder',
    folderId: 'folder-1',
  };

  // Mock QueryBuilder
  const createMockQueryBuilder = () => ({
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
    getMany: jest.fn(),
    getCount: jest.fn(),
  });

  // Mock Repositories
  const mockCanvasRepository = {
    create: jest.fn(),
    save: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(),
    count: jest.fn(),
  };

  const mockFolderRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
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
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CanvasService,
        {
          provide: getRepositoryToken(Canvas),
          useValue: mockCanvasRepository,
        },
        {
          provide: getRepositoryToken(Folder),
          useValue: mockFolderRepository,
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
      ],
    }).compile();

    service = module.get<CanvasService>(CanvasService);
    canvasRepository = module.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    folderRepository = module.get<Repository<Folder>>(getRepositoryToken(Folder));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('moveToFolder', () => {
    it('should move canvas to folder', async () => {
      mockCanvasRepository.findOne
        .mockResolvedValueOnce({ ...mockCanvas, owner: { id: mockUserId } }) // 1st: lookup
        .mockResolvedValueOnce({
          ...mockCanvas,
          folderId: mockFolder.id,
          owner: { id: mockUserId },
          folder: mockFolder,
        }); // 2nd: re-fetch after save
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.save.mockResolvedValue({
        ...mockCanvas,
        folderId: mockFolder.id,
        owner: { id: mockUserId },
      });

      const result = await service.moveToFolder(mockCanvas.id!, mockFolder.id!, mockUserId);

      expect(result.folderId).toBe(mockFolder.id);
    });

    it('should move canvas to subfolder', async () => {
      mockCanvasRepository.findOne
        .mockResolvedValueOnce({ ...mockCanvas, owner: { id: mockUserId } }) // 1st: lookup
        .mockResolvedValueOnce({
          ...mockCanvas,
          folderId: mockSubfolder.id,
          owner: { id: mockUserId },
          folder: mockSubfolder,
        }); // 2nd: re-fetch
      mockFolderRepository.findOne.mockResolvedValue(mockSubfolder);
      mockCanvasRepository.save.mockResolvedValue({
        ...mockCanvas,
        folderId: mockSubfolder.id,
        owner: { id: mockUserId },
      });

      const result = await service.moveToFolder(mockCanvas.id!, mockSubfolder.id!, mockUserId);

      expect(result.folderId).toBe(mockSubfolder.id);
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.moveToFolder('nonexistent-canvas', mockFolder.id!, mockUserId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        owner: { id: 'other-user' },
      });

      await expect(
        service.moveToFolder(mockCanvas.id!, mockFolder.id!, mockUserId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('moveToRoot (moveToFolder with null)', () => {
    it('should move canvas to root (null folder)', async () => {
      mockCanvasRepository.findOne
        .mockResolvedValueOnce({ ...mockCanvasInFolder, owner: { id: mockUserId } }) // 1st: lookup
        .mockResolvedValueOnce({
          ...mockCanvasInFolder,
          folderId: null,
          folder: null,
          owner: { id: mockUserId },
        }); // 2nd: re-fetch
      mockCanvasRepository.save.mockResolvedValue({
        ...mockCanvasInFolder,
        folderId: null,
        owner: { id: mockUserId },
      });

      const result = await service.moveToFolder(mockCanvasInFolder.id!, null, mockUserId);

      expect(result.folderId).toBeNull();
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.moveToFolder('nonexistent-canvas', null, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvasInFolder,
        ownerId: 'other-user',
        owner: { id: 'other-user' },
      });

      await expect(service.moveToFolder(mockCanvasInFolder.id!, null, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should do nothing special if canvas is already at root', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        owner: { id: mockUserId },
      }); // folderId is already null
      mockCanvasRepository.save.mockResolvedValue({
        ...mockCanvas,
        owner: { id: mockUserId },
      });

      const result = await service.moveToFolder(mockCanvas.id!, null, mockUserId);

      expect(result.folderId).toBeNull();
    });
  });

  describe('copyToFolder', () => {
    it('should copy canvas to folder', async () => {
      const copiedCanvas = {
        ...mockCanvas,
        id: 'canvas-copy',
        name: 'Test Canvas (Copy)',
        folderId: mockFolder.id,
        version: 1,
        owner: { id: mockUserId },
      };

      mockCanvasRepository.findOne.mockResolvedValue({ ...mockCanvas, owner: { id: mockUserId } });
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.create.mockReturnValue(copiedCanvas);
      mockCanvasRepository.save.mockResolvedValue(copiedCanvas);

      const result = await service.copyToFolder(
        mockCanvas.id!,
        mockFolder.id!,
        undefined,
        mockUserId,
      );

      expect(result.id).not.toBe(mockCanvas.id);
      expect(result.folderId).toBe(mockFolder.id);
    });

    it('should copy canvas to root when folderId is null', async () => {
      const copiedCanvas = {
        ...mockCanvasInFolder,
        id: 'canvas-copy',
        name: 'Canvas In Folder (Copy)',
        folderId: null,
        version: 1,
        owner: { id: mockUserId },
      };

      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvasInFolder,
        owner: { id: mockUserId },
      });
      mockCanvasRepository.create.mockReturnValue(copiedCanvas);
      mockCanvasRepository.save.mockResolvedValue(copiedCanvas);

      const result = await service.copyToFolder(
        mockCanvasInFolder.id!,
        null,
        undefined,
        mockUserId,
      );

      expect(result.folderId).toBeNull();
    });

    it('should copy all nodes and edges', async () => {
      const canvasWithContent = {
        ...mockCanvas,
        nodes: [
          {
            id: 'node-1',
            type: 'text' as const,
            x: 100,
            y: 100,
            width: 250,
            height: 120,
            text: 'Node 1',
          },
          {
            id: 'node-2',
            type: 'text' as const,
            x: 400,
            y: 100,
            width: 250,
            height: 120,
            text: 'Node 2',
          },
        ],
        edges: [{ id: 'edge-1', fromNode: 'node-1', toNode: 'node-2' }],
        owner: { id: mockUserId },
      };

      mockCanvasRepository.findOne.mockResolvedValue(canvasWithContent);
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.create.mockImplementation(data => ({ ...data, id: 'canvas-copy' }));
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve(canvas));

      const result = await service.copyToFolder(
        canvasWithContent.id!,
        mockFolder.id!,
        undefined,
        mockUserId,
      );

      expect(result.nodes).toHaveLength(2);
      expect(result.edges).toHaveLength(1);
    });

    it('should throw NotFoundException when source canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.copyToFolder('nonexistent-canvas', mockFolder.id!, undefined, mockUserId),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException when copying private canvas by non-owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
        isPublic: false,
        owner: { id: 'other-user' },
      });

      await expect(
        service.copyToFolder(mockCanvas.id!, mockFolder.id!, undefined, mockUserId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('reorderInFolder', () => {
    it('should reorder canvas to new position', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        id: 'canvas-3',
        folderId: 'folder-1',
      });

      // reorderInFolder(canvasId, newPosition, userId)
      await service.reorderInFolder('canvas-3', 0, mockUserId);

      // Should not throw
    });

    it('should throw NotFoundException when canvas does not exist', async () => {
      mockCanvasRepository.findOne.mockResolvedValue(null);

      await expect(service.reorderInFolder('nonexistent-canvas', 0, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException when user is not owner', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        ownerId: 'other-user',
      });

      await expect(service.reorderInFolder(mockCanvas.id!, 0, mockUserId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('Edge cases', () => {
    it('should handle moving canvas with many nodes efficiently', async () => {
      const largeCanvas = {
        ...mockCanvas,
        nodes: Array.from({ length: 100 }, (_, i) => ({
          id: `node-${i}`,
          type: 'text' as const,
          x: i * 10,
          y: i * 10,
          width: 250,
          height: 120,
          text: `Node ${i}`,
        })),
        edges: Array.from({ length: 99 }, (_, i) => ({
          id: `edge-${i}`,
          fromNode: `node-${i}`,
          toNode: `node-${i + 1}`,
        })),
        owner: { id: mockUserId },
      };

      mockCanvasRepository.findOne
        .mockResolvedValueOnce(largeCanvas) // 1st: lookup
        .mockResolvedValueOnce({ ...largeCanvas, folderId: mockFolder.id, folder: mockFolder }); // 2nd: re-fetch
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve(canvas));

      const result = await service.moveToFolder(largeCanvas.id!, mockFolder.id!, mockUserId);

      expect(result.folderId).toBe(mockFolder.id);
    });

    it('should handle copying canvas with special characters in name', async () => {
      const canvasWithSpecialName = {
        ...mockCanvas,
        name: 'Canvas <test> & "special" chars!',
        owner: { id: mockUserId },
      };

      mockCanvasRepository.findOne.mockResolvedValue(canvasWithSpecialName);
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.create.mockImplementation(data => ({ ...data, id: 'canvas-copy' }));
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve(canvas));

      const result = await service.copyToFolder(
        canvasWithSpecialName.id!,
        mockFolder.id!,
        undefined,
        mockUserId,
      );

      expect(result.name).toContain('Canvas <test> & "special" chars!');
    });

    it('should handle concurrent canvas moves gracefully', async () => {
      mockCanvasRepository.findOne.mockResolvedValue({
        ...mockCanvas,
        owner: { id: mockUserId },
      });
      mockFolderRepository.findOne.mockResolvedValue(mockFolder);
      mockCanvasRepository.save.mockImplementation(canvas => Promise.resolve(canvas));

      // Simulate concurrent moves
      const move1 = service.moveToFolder(mockCanvas.id!, mockFolder.id!, mockUserId);
      const move2 = service.moveToFolder(mockCanvas.id!, mockSubfolder.id!, mockUserId);

      // Both should complete without errors (last one wins)
      const [result1, result2] = await Promise.all([move1, move2]);

      expect(result1).toBeDefined();
      expect(result2).toBeDefined();
    });
  });
});
