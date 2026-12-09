import { Test, TestingModule } from '@nestjs/testing';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';

import { FolderController } from '../folder.controller';
import { FolderService } from '../folder.service';
import { PermissionGuard } from '../../permission';
import { User, AuthProvider } from '../../../entities/user.entity';
import {
  CreateFolderDto,
  UpdateFolderDto,
  MoveFolderDto,
  ReorderFolderDto,
  FolderResponseDto,
  FolderDetailResponseDto,
  FolderTreeNodeDto,
  FolderPathResponseDto,
  FolderBreadcrumbDto,
  CanvasSummaryDto,
  FolderTreeQueryDto,
  FolderSearchQueryDto,
  FolderChildrenQueryDto,
} from '../dto';

/**
 * FolderController Unit Tests
 *
 * Comprehensive tests for folder HTTP endpoints including:
 * - Workspace-scoped endpoints
 * - Folder-specific endpoints
 * - Tree operations (tree, children, ancestors, descendants)
 * - Move and reorder operations
 * - Search functionality
 * - Authentication and authorization requirements
 * - Error handling
 */
describe('FolderController', () => {
  let controller: FolderController;
  let folderService: FolderService;

  // Mock user data
  const mockUserId = 'user-123';
  const mockWorkspaceId = 'workspace-123';

  const mockUser: Partial<User> = {
    id: mockUserId,
    email: 'test@example.com',
    name: 'Test User',
    avatar: null,
    provider: AuthProvider.LOCAL,
    emailVerified: true,
    credits: 100,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  // Mock folder response data
  const mockFolderResponse: FolderResponseDto = {
    id: 'folder-123',
    name: 'Test Folder',
    workspaceId: mockWorkspaceId,
    parentId: null,
    path: '/',
    color: '#3498db',
    iconUrl: null,
    sortOrder: 0,
    isArchived: false,
    depth: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockChildFolderResponse: FolderResponseDto = {
    id: 'folder-456',
    name: 'Child Folder',
    workspaceId: mockWorkspaceId,
    parentId: 'folder-123',
    path: '/folder-123/',
    color: '#e74c3c',
    iconUrl: null,
    sortOrder: 0,
    isArchived: false,
    depth: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockCanvasSummary: CanvasSummaryDto = {
    id: 'canvas-123',
    name: 'Test Canvas',
    description: 'A test canvas',
    thumbnailUrl: null,
    nodeCount: 5,
    edgeCount: 3,
    updatedAt: new Date(),
    sortOrder: 0,
  };

  const mockFolderTreeNode: FolderTreeNodeDto = {
    id: 'folder-123',
    name: 'Test Folder',
    color: '#3498db',
    icon: null,
    depth: 0,
    isExpanded: false,
    sortOrder: 0,
    children: [],
    canvases: [mockCanvasSummary],
  };

  const mockFolderBreadcrumb: FolderBreadcrumbDto = {
    id: 'folder-123',
    name: 'Test Folder',
    depth: 0,
  };

  const mockFolderPath: FolderPathResponseDto = {
    path: '/Test Folder/Child Folder',
    segments: [
      { id: 'folder-123', name: 'Test Folder', depth: 0 },
      { id: 'folder-456', name: 'Child Folder', depth: 1 },
    ],
  };

  const mockDetailResponse: FolderDetailResponseDto = {
    ...mockFolderResponse,
    children: [mockChildFolderResponse],
    canvases: [mockCanvasSummary],
    childFolderCount: 1,
    canvasCount: 1,
  };

  // Mock FolderService
  const mockFolderService = {
    create: jest.fn(),
    findById: jest.fn(),
    findByIdWithChildren: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    hardDelete: jest.fn(),
    getTree: jest.fn(),
    getChildren: jest.fn(),
    getRootItems: jest.fn(),
    getAncestors: jest.fn(),
    getDescendants: jest.fn(),
    getPath: jest.fn(),
    move: jest.fn(),
    reorder: jest.fn(),
    search: jest.fn(),
  };

  // Mock PermissionGuard
  const mockPermissionGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [FolderController],
      providers: [
        {
          provide: FolderService,
          useValue: mockFolderService,
        },
      ],
    })
      .overrideGuard(PermissionGuard)
      .useValue(mockPermissionGuard)
      .compile();

    controller = module.get<FolderController>(FolderController);
    folderService = module.get<FolderService>(FolderService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(controller).toBeDefined();
    });
  });

  // ==================== Workspace-scoped Endpoints ====================

  describe('POST /workspaces/:workspaceId/folders', () => {
    const createFolderDto: CreateFolderDto = {
      name: 'New Folder',
      color: '#3498db',
    };

    describe('successful creation', () => {
      it('should create folder and return 201', async () => {
        mockFolderService.create.mockResolvedValue(mockFolderResponse);

        const result = await controller.createFolder(
          mockWorkspaceId,
          createFolderDto,
          mockUser as User,
        );

        expect(result).toEqual(mockFolderResponse);
        expect(mockFolderService.create).toHaveBeenCalledWith(
          mockWorkspaceId,
          createFolderDto,
          mockUserId,
        );
      });

      it('should create nested folder with parentId', async () => {
        const createNestedDto: CreateFolderDto = {
          name: 'Nested Folder',
          parentId: 'folder-123',
        };

        mockFolderService.create.mockResolvedValue(mockChildFolderResponse);

        const result = await controller.createFolder(
          mockWorkspaceId,
          createNestedDto,
          mockUser as User,
        );

        expect(result.parentId).toBe('folder-123');
        expect(mockFolderService.create).toHaveBeenCalledWith(
          mockWorkspaceId,
          createNestedDto,
          mockUserId,
        );
      });

      it('should create folder with all optional fields', async () => {
        const fullDto: CreateFolderDto = {
          name: 'Full Folder',
          parentId: 'folder-123',
          color: '#10B981',
          icon: 'folder-star',
        };

        const fullResponse = {
          ...mockFolderResponse,
          name: fullDto.name,
          parentId: fullDto.parentId,
          color: fullDto.color,
          iconUrl: fullDto.icon,
        };

        mockFolderService.create.mockResolvedValue(fullResponse);

        const result = await controller.createFolder(mockWorkspaceId, fullDto, mockUser as User);

        expect(result.color).toBe(fullDto.color);
        expect(result.iconUrl).toBe(fullDto.icon);
      });
    });

    describe('error responses', () => {
      it('should throw BadRequestException for invalid input', async () => {
        mockFolderService.create.mockRejectedValue(new BadRequestException('Invalid input'));

        await expect(
          controller.createFolder(mockWorkspaceId, createFolderDto, mockUser as User),
        ).rejects.toThrow(BadRequestException);
      });

      it('should throw ConflictException for duplicate folder name', async () => {
        mockFolderService.create.mockRejectedValue(
          new ConflictException('A folder with this name already exists'),
        );

        await expect(
          controller.createFolder(mockWorkspaceId, createFolderDto, mockUser as User),
        ).rejects.toThrow(ConflictException);
      });

      it('should throw NotFoundException when parent folder does not exist', async () => {
        const createWithInvalidParent: CreateFolderDto = {
          name: 'Orphan Folder',
          parentId: 'nonexistent-parent',
        };

        mockFolderService.create.mockRejectedValue(
          new NotFoundException('Parent folder not found'),
        );

        await expect(
          controller.createFolder(mockWorkspaceId, createWithInvalidParent, mockUser as User),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException for unauthorized workspace access', async () => {
        mockFolderService.create.mockRejectedValue(new ForbiddenException('Access denied'));

        await expect(
          controller.createFolder(mockWorkspaceId, createFolderDto, mockUser as User),
        ).rejects.toThrow(ForbiddenException);
      });
    });
  });

  describe('GET /workspaces/:workspaceId/folders', () => {
    describe('successful retrieval', () => {
      it('should return folder tree', async () => {
        mockFolderService.getTree.mockResolvedValue([mockFolderTreeNode]);

        const query: FolderTreeQueryDto = {};
        const result = await controller.getFolderTree(mockWorkspaceId, query);

        expect(result).toHaveLength(1);
        expect(result[0].id).toBe(mockFolderTreeNode.id);
        expect(mockFolderService.getTree).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should pass query parameters to service', async () => {
        mockFolderService.getTree.mockResolvedValue([]);

        const query: FolderTreeQueryDto = {
          maxDepth: 5,
          includeArchived: true,
          includeCanvases: false,
        };
        await controller.getFolderTree(mockWorkspaceId, query);

        expect(mockFolderService.getTree).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should return nested folder tree', async () => {
        const nestedTree: FolderTreeNodeDto = {
          ...mockFolderTreeNode,
          children: [
            {
              id: 'folder-456',
              name: 'Child Folder',
              color: null,
              icon: null,
              depth: 1,
              isExpanded: false,
              sortOrder: 0,
              children: [],
              canvases: [],
            },
          ],
        };

        mockFolderService.getTree.mockResolvedValue([nestedTree]);

        const result = await controller.getFolderTree(mockWorkspaceId, {});

        expect(result[0].children).toHaveLength(1);
        expect(result[0].children[0].id).toBe('folder-456');
      });

      it('should return empty array for workspace with no folders', async () => {
        mockFolderService.getTree.mockResolvedValue([]);

        const result = await controller.getFolderTree(mockWorkspaceId, {});

        expect(result).toEqual([]);
      });
    });

    describe('error responses', () => {
      it('should throw ForbiddenException for unauthorized workspace access', async () => {
        mockFolderService.getTree.mockRejectedValue(new ForbiddenException('Access denied'));

        await expect(controller.getFolderTree(mockWorkspaceId, {})).rejects.toThrow(
          ForbiddenException,
        );
      });
    });
  });

  describe('GET /workspaces/:workspaceId/folders/search', () => {
    const mockSearchResult = {
      items: [mockFolderResponse],
      total: 1,
      page: 1,
      limit: 20,
      totalPages: 1,
    };

    describe('successful search', () => {
      it('should return search results', async () => {
        mockFolderService.search.mockResolvedValue(mockSearchResult);

        const query: FolderSearchQueryDto = { q: 'test' };
        const result = await controller.searchFolders(mockWorkspaceId, query);

        expect(result.items).toHaveLength(1);
        expect(result.total).toBe(1);
        expect(mockFolderService.search).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should pass pagination parameters', async () => {
        mockFolderService.search.mockResolvedValue({
          ...mockSearchResult,
          page: 2,
          limit: 10,
        });

        const query: FolderSearchQueryDto = {
          q: 'test',
          page: 2,
          limit: 10,
        };
        await controller.searchFolders(mockWorkspaceId, query);

        expect(mockFolderService.search).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should pass sort parameters', async () => {
        mockFolderService.search.mockResolvedValue(mockSearchResult);

        const query: FolderSearchQueryDto = {
          sortBy: 'createdAt',
          sortOrder: 'DESC',
        };
        await controller.searchFolders(mockWorkspaceId, query);

        expect(mockFolderService.search).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should return empty results when no matches', async () => {
        mockFolderService.search.mockResolvedValue({
          items: [],
          total: 0,
          page: 1,
          limit: 20,
          totalPages: 0,
        });

        const result = await controller.searchFolders(mockWorkspaceId, { q: 'nonexistent' });

        expect(result.items).toHaveLength(0);
        expect(result.total).toBe(0);
      });
    });
  });

  describe('GET /workspaces/:workspaceId/folders/root', () => {
    const mockRootItems = {
      folders: [mockFolderResponse],
      canvases: [mockCanvasSummary],
    };

    describe('successful retrieval', () => {
      it('should return root items', async () => {
        mockFolderService.getRootItems.mockResolvedValue(mockRootItems);

        const query: FolderChildrenQueryDto = {};
        const result = await controller.getRootItems(mockWorkspaceId, query);

        expect(result.folders).toHaveLength(1);
        expect(result.canvases).toHaveLength(1);
        expect(mockFolderService.getRootItems).toHaveBeenCalledWith(mockWorkspaceId, query);
      });

      it('should pass query parameters', async () => {
        mockFolderService.getRootItems.mockResolvedValue(mockRootItems);

        const query: FolderChildrenQueryDto = {
          includeArchived: true,
          includeCanvases: false,
          sortBy: 'name',
          sortOrder: 'DESC',
        };
        await controller.getRootItems(mockWorkspaceId, query);

        expect(mockFolderService.getRootItems).toHaveBeenCalledWith(mockWorkspaceId, query);
      });
    });
  });

  // ==================== Folder-specific Endpoints ====================

  describe('GET /folders/:id', () => {
    describe('successful retrieval', () => {
      it('should return folder by ID', async () => {
        mockFolderService.findById.mockResolvedValue(mockFolderResponse);

        const result = await controller.getFolder('folder-123');

        expect(result).toEqual(mockFolderResponse);
        expect(mockFolderService.findById).toHaveBeenCalledWith('folder-123');
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.findById.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.getFolder('nonexistent-id')).rejects.toThrow(NotFoundException);
      });
    });
  });

  describe('PATCH /folders/:id', () => {
    const updateFolderDto: UpdateFolderDto = {
      name: 'Updated Folder Name',
    };

    describe('successful update', () => {
      it('should update folder name', async () => {
        const updatedFolder = { ...mockFolderResponse, name: 'Updated Folder Name' };
        mockFolderService.update.mockResolvedValue(updatedFolder);

        const result = await controller.updateFolder('folder-123', updateFolderDto);

        expect(result.name).toBe('Updated Folder Name');
        expect(mockFolderService.update).toHaveBeenCalledWith('folder-123', updateFolderDto);
      });

      it('should update folder color', async () => {
        const colorUpdate: UpdateFolderDto = { color: '#10B981' };
        const updatedFolder = { ...mockFolderResponse, color: '#10B981' };
        mockFolderService.update.mockResolvedValue(updatedFolder);

        const result = await controller.updateFolder('folder-123', colorUpdate);

        expect(result.color).toBe('#10B981');
      });

      it('should update folder icon', async () => {
        const iconUpdate: UpdateFolderDto = { icon: 'folder-star' };
        const updatedFolder = { ...mockFolderResponse, iconUrl: 'folder-star' };
        mockFolderService.update.mockResolvedValue(updatedFolder);

        const result = await controller.updateFolder('folder-123', iconUpdate);

        expect(result.iconUrl).toBe('folder-star');
      });

      it('should archive folder', async () => {
        const archiveUpdate: UpdateFolderDto = { isArchived: true };
        const updatedFolder = { ...mockFolderResponse, isArchived: true };
        mockFolderService.update.mockResolvedValue(updatedFolder);

        const result = await controller.updateFolder('folder-123', archiveUpdate);

        expect(result.isArchived).toBe(true);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.update.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.updateFolder('nonexistent-id', updateFolderDto)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ConflictException for duplicate name', async () => {
        mockFolderService.update.mockRejectedValue(
          new ConflictException('A folder with this name already exists'),
        );

        await expect(controller.updateFolder('folder-123', updateFolderDto)).rejects.toThrow(
          ConflictException,
        );
      });
    });
  });

  describe('DELETE /folders/:id', () => {
    describe('successful deletion', () => {
      it('should soft delete folder and return void', async () => {
        mockFolderService.delete.mockResolvedValue(undefined);

        await controller.deleteFolder('folder-123');

        expect(mockFolderService.delete).toHaveBeenCalledWith('folder-123');
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.delete.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.deleteFolder('nonexistent-id')).rejects.toThrow(NotFoundException);
      });
    });
  });

  describe('DELETE /folders/:id/permanent', () => {
    describe('successful deletion', () => {
      it('should permanently delete folder', async () => {
        mockFolderService.hardDelete.mockResolvedValue(undefined);

        await controller.hardDeleteFolder('folder-123');

        expect(mockFolderService.hardDelete).toHaveBeenCalledWith('folder-123');
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.hardDelete.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.hardDeleteFolder('nonexistent-id')).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });

  // ==================== Tree Operations ====================

  describe('GET /folders/:id/children', () => {
    const mockChildren = {
      folders: [mockChildFolderResponse],
      canvases: [mockCanvasSummary],
    };

    describe('successful retrieval', () => {
      it('should return folder children', async () => {
        mockFolderService.getChildren.mockResolvedValue(mockChildren);

        const query: FolderChildrenQueryDto = {};
        const result = await controller.getFolderChildren('folder-123', query);

        expect(result.folders).toHaveLength(1);
        expect(result.canvases).toHaveLength(1);
        expect(mockFolderService.getChildren).toHaveBeenCalledWith('folder-123', query);
      });

      it('should pass query parameters', async () => {
        mockFolderService.getChildren.mockResolvedValue(mockChildren);

        const query: FolderChildrenQueryDto = {
          includeArchived: true,
          includeCanvases: false,
          sortBy: 'name',
          sortOrder: 'ASC',
        };
        await controller.getFolderChildren('folder-123', query);

        expect(mockFolderService.getChildren).toHaveBeenCalledWith('folder-123', query);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.getChildren.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.getFolderChildren('nonexistent-id', {})).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });

  describe('GET /folders/:id/ancestors', () => {
    describe('successful retrieval', () => {
      it('should return path from root to folder', async () => {
        const ancestors: FolderBreadcrumbDto[] = [
          { id: 'folder-root', name: 'Root', depth: 0 },
          { id: 'folder-123', name: 'Parent', depth: 1 },
          { id: 'folder-456', name: 'Current', depth: 2 },
        ];
        mockFolderService.getAncestors.mockResolvedValue(ancestors);

        const result = await controller.getFolderAncestors('folder-456');

        expect(result).toHaveLength(3);
        expect(result[0].name).toBe('Root');
        expect(result[2].name).toBe('Current');
        expect(mockFolderService.getAncestors).toHaveBeenCalledWith('folder-456');
      });

      it('should return empty array for root folder', async () => {
        mockFolderService.getAncestors.mockResolvedValue([]);

        const result = await controller.getFolderAncestors('root-folder');

        expect(result).toEqual([]);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.getAncestors.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.getFolderAncestors('nonexistent-id')).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });

  describe('GET /folders/:id/descendants', () => {
    describe('successful retrieval', () => {
      it('should return all nested folders', async () => {
        const descendants: FolderResponseDto[] = [
          mockChildFolderResponse,
          { ...mockChildFolderResponse, id: 'folder-789', name: 'Grandchild' },
        ];
        mockFolderService.getDescendants.mockResolvedValue(descendants);

        const result = await controller.getFolderDescendants('folder-123');

        expect(result).toHaveLength(2);
        expect(mockFolderService.getDescendants).toHaveBeenCalledWith('folder-123');
      });

      it('should return empty array for leaf folder', async () => {
        mockFolderService.getDescendants.mockResolvedValue([]);

        const result = await controller.getFolderDescendants('leaf-folder');

        expect(result).toEqual([]);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.getDescendants.mockRejectedValue(
          new NotFoundException('Folder not found'),
        );

        await expect(controller.getFolderDescendants('nonexistent-id')).rejects.toThrow(
          NotFoundException,
        );
      });
    });
  });

  describe('GET /folders/:id/path', () => {
    describe('successful retrieval', () => {
      it('should return folder path', async () => {
        mockFolderService.getPath.mockResolvedValue(mockFolderPath);

        const result = await controller.getFolderPath('folder-456');

        expect(result.path).toBe('/Test Folder/Child Folder');
        expect(result.segments).toHaveLength(2);
        expect(mockFolderService.getPath).toHaveBeenCalledWith('folder-456');
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        mockFolderService.getPath.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.getFolderPath('nonexistent-id')).rejects.toThrow(NotFoundException);
      });
    });
  });

  // ==================== Move & Reorder ====================

  describe('POST /folders/:id/move', () => {
    describe('successful move', () => {
      it('should move folder to new parent', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-789' };
        const movedFolder = { ...mockFolderResponse, parentId: 'folder-789' };
        mockFolderService.move.mockResolvedValue(movedFolder);

        const result = await controller.moveFolder('folder-123', moveFolderDto);

        expect(result.parentId).toBe('folder-789');
        expect(mockFolderService.move).toHaveBeenCalledWith('folder-123', moveFolderDto);
      });

      it('should move folder to root', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: null };
        const movedFolder = { ...mockFolderResponse, parentId: null, path: '/' };
        mockFolderService.move.mockResolvedValue(movedFolder);

        const result = await controller.moveFolder('folder-123', moveFolderDto);

        expect(result.parentId).toBeNull();
        expect(result.path).toBe('/');
      });

      it('should update materialized path', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-new' };
        const movedFolder = {
          ...mockFolderResponse,
          parentId: 'folder-new',
          path: '/folder-new/',
        };
        mockFolderService.move.mockResolvedValue(movedFolder);

        const result = await controller.moveFolder('folder-123', moveFolderDto);

        expect(result.path).toBe('/folder-new/');
      });
    });

    describe('error responses', () => {
      it('should throw BadRequestException for circular reference', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-child' };
        mockFolderService.move.mockRejectedValue(
          new BadRequestException('Cannot move folder to one of its descendants'),
        );

        await expect(controller.moveFolder('folder-123', moveFolderDto)).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should throw BadRequestException when moving to self', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-123' };
        mockFolderService.move.mockRejectedValue(
          new BadRequestException('Cannot move folder to itself'),
        );

        await expect(controller.moveFolder('folder-123', moveFolderDto)).rejects.toThrow(
          BadRequestException,
        );
      });

      it('should throw NotFoundException for non-existent folder', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-789' };
        mockFolderService.move.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.moveFolder('nonexistent-id', moveFolderDto)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ConflictException when name conflicts in target location', async () => {
        const moveFolderDto: MoveFolderDto = { targetParentId: 'folder-789' };
        mockFolderService.move.mockRejectedValue(
          new ConflictException('A folder with this name already exists in target location'),
        );

        await expect(controller.moveFolder('folder-123', moveFolderDto)).rejects.toThrow(
          ConflictException,
        );
      });
    });
  });

  describe('POST /folders/:id/reorder', () => {
    describe('successful reorder', () => {
      it('should update sortOrder', async () => {
        const reorderDto: ReorderFolderDto = { newPosition: 2 };
        mockFolderService.reorder.mockResolvedValue(undefined);

        await controller.reorderFolder('folder-123', reorderDto);

        expect(mockFolderService.reorder).toHaveBeenCalledWith('folder-123', 2);
      });

      it('should reorder to position 0', async () => {
        const reorderDto: ReorderFolderDto = { newPosition: 0 };
        mockFolderService.reorder.mockResolvedValue(undefined);

        await controller.reorderFolder('folder-123', reorderDto);

        expect(mockFolderService.reorder).toHaveBeenCalledWith('folder-123', 0);
      });

      it('should use default position 0 when not specified', async () => {
        const reorderDto: ReorderFolderDto = {};
        mockFolderService.reorder.mockResolvedValue(undefined);

        await controller.reorderFolder('folder-123', reorderDto);

        expect(mockFolderService.reorder).toHaveBeenCalledWith('folder-123', 0);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent folder', async () => {
        const reorderDto: ReorderFolderDto = { newPosition: 2 };
        mockFolderService.reorder.mockRejectedValue(new NotFoundException('Folder not found'));

        await expect(controller.reorderFolder('nonexistent-id', reorderDto)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw BadRequestException for invalid position', async () => {
        const reorderDto: ReorderFolderDto = { newPosition: 100 };
        mockFolderService.reorder.mockRejectedValue(new BadRequestException('Invalid position'));

        await expect(controller.reorderFolder('folder-123', reorderDto)).rejects.toThrow(
          BadRequestException,
        );
      });
    });
  });
});
