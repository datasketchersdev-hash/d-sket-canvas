import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import {
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  GoneException,
} from '@nestjs/common';

import { CanvasController } from '../canvas.controller';
import { CanvasService } from '../canvas.service';
import { CanvasOwnerGuard } from '../guards/canvas-owner.guard';
import { SharingService } from '../../sharing/sharing.service';
import { TemplateService } from '../../template/template.service';
import { ProPlanGuard } from '../guards/pro-plan.guard';
import { Subscription } from '../../../entities/subscription.entity';
import { Canvas, CanvasStatus, CanvasNode, CanvasEdge } from '../../../entities/canvas.entity';
import { User, AuthProvider } from '../../../entities/user.entity';
import {
  CreateCanvasDto,
  UpdateCanvasDto,
  CanvasQueryDto,
  CanvasResponseDto,
  CanvasListDto,
  UpdateNodesDto,
  UpdateEdgesDto,
} from '../dto';

/**
 * CanvasController Unit Tests
 *
 * Comprehensive tests for canvas HTTP endpoints including:
 * - All CRUD operations
 * - Authentication requirements
 * - Error responses
 * - Input validation
 */
describe('CanvasController', () => {
  let controller: CanvasController;
  let canvasService: CanvasService;

  // Mock user data
  const mockUserId = 'user-123';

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

  // Mock canvas response data
  const mockCanvasResponse: CanvasResponseDto = {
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
    owner: {
      id: mockUserId,
      name: 'Test User',
      avatar: null,
    },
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
  };

  const mockEdge: CanvasEdge = {
    id: 'edge-1',
    fromNode: 'node-1',
    toNode: 'node-2',
  };

  // Mock CanvasService
  const mockCanvasService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    claimGuestCanvas: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    duplicate: jest.fn(),
    updateNodes: jest.fn(),
    updateEdges: jest.fn(),
    exportAsJsonCanvas: jest.fn(),
  };

  // Mock CanvasOwnerGuard
  const mockCanvasOwnerGuard = {
    canActivate: jest.fn().mockReturnValue(true),
  };

  const mockSharingService = {
    getShareViewer: jest.fn(),
    createShareLink: jest.fn(),
    getShareLinks: jest.fn(),
    deleteShareLink: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CanvasController],
      providers: [
        {
          provide: CanvasService,
          useValue: mockCanvasService,
        },
        {
          provide: SharingService,
          useValue: mockSharingService,
        },
        {
          provide: TemplateService,
          useValue: {
            getTemplateCanvasData: jest.fn(),
            createTemplate: jest.fn(),
          },
        },
        {
          provide: ProPlanGuard,
          useValue: { canActivate: jest.fn().mockResolvedValue(true) },
        },
        {
          provide: getRepositoryToken(Canvas),
          useValue: {},
        },
        {
          provide: getRepositoryToken(Subscription),
          useValue: {},
        },
      ],
    })
      .overrideGuard(CanvasOwnerGuard)
      .useValue(mockCanvasOwnerGuard)
      .compile();

    controller = module.get<CanvasController>(CanvasController);
    canvasService = module.get<CanvasService>(CanvasService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(controller).toBeDefined();
    });
  });

  describe('POST /canvas', () => {
    const createCanvasDto: CreateCanvasDto = {
      name: 'New Canvas',
      description: 'A new canvas',
    };

    describe('successful creation', () => {
      it('should create canvas and return response', async () => {
        mockCanvasService.create.mockResolvedValue(mockCanvasResponse);

        const result = await controller.create(mockUserId, createCanvasDto);

        expect(result).toEqual(mockCanvasResponse);
        expect(mockCanvasService.create).toHaveBeenCalledWith(mockUserId, createCanvasDto);
      });

      it('should create canvas with nodes and edges', async () => {
        const dtoWithContent: CreateCanvasDto = {
          ...createCanvasDto,
          nodes: [mockTextNode] as any,
          edges: [],
        };

        const responseWithContent = {
          ...mockCanvasResponse,
          nodes: [mockTextNode],
        };

        mockCanvasService.create.mockResolvedValue(responseWithContent);

        const result = await controller.create(mockUserId, dtoWithContent);

        expect(result.nodes).toHaveLength(1);
      });
    });

    describe('error responses', () => {
      it('should throw BadRequestException for invalid input', async () => {
        mockCanvasService.create.mockRejectedValue(new BadRequestException('Invalid input'));

        await expect(controller.create(mockUserId, createCanvasDto)).rejects.toThrow(
          BadRequestException,
        );
      });
    });
  });

  describe('POST /canvas/claim', () => {
    it('should claim a guest canvas for the authenticated user', async () => {
      const claimDto = {
        name: 'Claimed Guest Canvas',
        nodes: [mockTextNode] as any,
        edges: [],
        viewport: { x: 10, y: 20, zoom: 0.8 },
        settings: { gridEnabled: true, snapToGrid: true, gridSize: 20 },
      };
      const claimedCanvas = { ...mockCanvasResponse, ...claimDto };

      mockCanvasService.claimGuestCanvas.mockResolvedValue(claimedCanvas);

      const result = await controller.claimGuestCanvas(mockUserId, claimDto);

      expect(result).toEqual(claimedCanvas);
      expect(mockCanvasService.claimGuestCanvas).toHaveBeenCalledWith(mockUserId, claimDto);
    });
  });

  describe('GET /canvas', () => {
    const mockListResponse: CanvasListDto = {
      items: [
        {
          id: 'canvas-1',
          name: 'Canvas 1',
          description: null,
          status: CanvasStatus.ACTIVE,
          isPublic: false,
          thumbnailUrl: null,
          nodeCount: 0,
          edgeCount: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
      meta: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };

    describe('successful retrieval', () => {
      it('should return paginated list of canvases', async () => {
        mockCanvasService.findAll.mockResolvedValue(mockListResponse);

        const query: CanvasQueryDto = { page: 1, limit: 20 };
        const result = await controller.findAll(mockUserId, query);

        expect(result).toEqual(mockListResponse);
        expect(mockCanvasService.findAll).toHaveBeenCalledWith(mockUserId, query);
      });

      it('should pass filter parameters to service', async () => {
        mockCanvasService.findAll.mockResolvedValue(mockListResponse);

        const query: CanvasQueryDto = {
          page: 1,
          limit: 10,
          status: CanvasStatus.ACTIVE,
          search: 'test',
        };
        await controller.findAll(mockUserId, query);

        expect(mockCanvasService.findAll).toHaveBeenCalledWith(mockUserId, query);
      });
    });
  });

  describe('GET /canvas/:id', () => {
    describe('successful retrieval', () => {
      it('should return canvas by ID', async () => {
        mockCanvasService.findOne.mockResolvedValue(mockCanvasResponse);

        const result = await controller.findOne('canvas-123', mockUserId);

        expect(result).toEqual(mockCanvasResponse);
        expect(mockCanvasService.findOne).toHaveBeenCalledWith('canvas-123', mockUserId);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent canvas', async () => {
        mockCanvasService.findOne.mockRejectedValue(new NotFoundException('Canvas not found'));

        await expect(controller.findOne('nonexistent-id', mockUserId)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ForbiddenException for unauthorized access', async () => {
        mockCanvasService.findOne.mockRejectedValue(new ForbiddenException('Access denied'));

        await expect(controller.findOne('private-canvas', mockUserId)).rejects.toThrow(
          ForbiddenException,
        );
      });
    });
  });

  describe('PATCH /canvas/:id', () => {
    const updateCanvasDto: UpdateCanvasDto = {
      name: 'Updated Canvas',
      description: 'Updated description',
    };

    describe('successful update', () => {
      it('should update canvas and return response', async () => {
        const updatedResponse = { ...mockCanvasResponse, ...updateCanvasDto };
        mockCanvasService.update.mockResolvedValue(updatedResponse);

        const result = await controller.update('canvas-123', mockUserId, updateCanvasDto);

        expect(result.name).toBe(updateCanvasDto.name);
        expect(mockCanvasService.update).toHaveBeenCalledWith(
          'canvas-123',
          mockUserId,
          updateCanvasDto,
        );
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent canvas', async () => {
        mockCanvasService.update.mockRejectedValue(new NotFoundException('Canvas not found'));

        await expect(
          controller.update('nonexistent-id', mockUserId, updateCanvasDto),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException when not owner', async () => {
        mockCanvasService.update.mockRejectedValue(new ForbiddenException('Not authorized'));

        await expect(
          controller.update('other-user-canvas', mockUserId, updateCanvasDto),
        ).rejects.toThrow(ForbiddenException);
      });
    });
  });

  describe('DELETE /canvas/:id', () => {
    describe('successful deletion', () => {
      it('should delete canvas and return void', async () => {
        mockCanvasService.remove.mockResolvedValue(undefined);

        await controller.remove('canvas-123', mockUserId);

        expect(mockCanvasService.remove).toHaveBeenCalledWith('canvas-123', mockUserId);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent canvas', async () => {
        mockCanvasService.remove.mockRejectedValue(new NotFoundException('Canvas not found'));

        await expect(controller.remove('nonexistent-id', mockUserId)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ForbiddenException when not owner', async () => {
        mockCanvasService.remove.mockRejectedValue(new ForbiddenException('Not authorized'));

        await expect(controller.remove('other-user-canvas', mockUserId)).rejects.toThrow(
          ForbiddenException,
        );
      });
    });
  });

  describe('POST /canvas/:id/duplicate', () => {
    describe('successful duplication', () => {
      it('should duplicate canvas and return new canvas', async () => {
        const duplicatedCanvas = {
          ...mockCanvasResponse,
          id: 'canvas-copy-123',
          name: 'Test Canvas (Copy)',
        };
        mockCanvasService.duplicate.mockResolvedValue(duplicatedCanvas);

        const result = await controller.duplicate('canvas-123', mockUserId);

        expect(result.id).toBe('canvas-copy-123');
        expect(result.name).toBe('Test Canvas (Copy)');
        expect(mockCanvasService.duplicate).toHaveBeenCalledWith('canvas-123', mockUserId);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent canvas', async () => {
        mockCanvasService.duplicate.mockRejectedValue(new NotFoundException('Canvas not found'));

        await expect(controller.duplicate('nonexistent-id', mockUserId)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ForbiddenException for private canvas by non-owner', async () => {
        mockCanvasService.duplicate.mockRejectedValue(new ForbiddenException('Not authorized'));

        await expect(controller.duplicate('private-canvas', mockUserId)).rejects.toThrow(
          ForbiddenException,
        );
      });
    });
  });

  describe('PATCH /canvas/:id/nodes', () => {
    const updateNodesDto: UpdateNodesDto = {
      nodes: [mockTextNode] as any,
    };

    describe('successful update', () => {
      it('should update nodes and return canvas', async () => {
        const responseWithNodes = { ...mockCanvasResponse, nodes: [mockTextNode] };
        mockCanvasService.updateNodes.mockResolvedValue(responseWithNodes);

        const result = await controller.updateNodes('canvas-123', mockUserId, updateNodesDto);

        expect(result.nodes).toHaveLength(1);
        expect(mockCanvasService.updateNodes).toHaveBeenCalledWith(
          'canvas-123',
          mockUserId,
          updateNodesDto.nodes,
        );
      });
    });

    describe('error responses', () => {
      it('should throw BadRequestException for invalid nodes', async () => {
        mockCanvasService.updateNodes.mockRejectedValue(
          new BadRequestException('Invalid node format'),
        );

        await expect(
          controller.updateNodes('canvas-123', mockUserId, updateNodesDto),
        ).rejects.toThrow(BadRequestException);
      });
    });
  });

  describe('PATCH /canvas/:id/edges', () => {
    const updateEdgesDto: UpdateEdgesDto = {
      edges: [mockEdge] as any,
    };

    describe('successful update', () => {
      it('should update edges and return canvas', async () => {
        const responseWithEdges = { ...mockCanvasResponse, edges: [mockEdge] };
        mockCanvasService.updateEdges.mockResolvedValue(responseWithEdges);

        const result = await controller.updateEdges('canvas-123', mockUserId, updateEdgesDto);

        expect(result.edges).toHaveLength(1);
        expect(mockCanvasService.updateEdges).toHaveBeenCalledWith(
          'canvas-123',
          mockUserId,
          updateEdgesDto.edges,
        );
      });
    });

    describe('error responses', () => {
      it('should throw BadRequestException for edges referencing non-existent nodes', async () => {
        mockCanvasService.updateEdges.mockRejectedValue(
          new BadRequestException('Edge references non-existent node'),
        );

        await expect(
          controller.updateEdges('canvas-123', mockUserId, updateEdgesDto),
        ).rejects.toThrow(BadRequestException);
      });
    });
  });

  describe('GET /canvas/:id/export', () => {
    describe('successful export', () => {
      it('should export canvas in JSON Canvas format', async () => {
        const exportData = {
          nodes: [mockTextNode],
          edges: [mockEdge],
        };
        mockCanvasService.exportAsJsonCanvas.mockResolvedValue(exportData);

        const result = await controller.exportCanvas('canvas-123', mockUserId);

        expect(result).toHaveProperty('nodes');
        expect(result).toHaveProperty('edges');
        expect(mockCanvasService.exportAsJsonCanvas).toHaveBeenCalledWith('canvas-123', mockUserId);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent canvas', async () => {
        mockCanvasService.exportAsJsonCanvas.mockRejectedValue(
          new NotFoundException('Canvas not found'),
        );

        await expect(controller.exportCanvas('nonexistent-id', mockUserId)).rejects.toThrow(
          NotFoundException,
        );
      });

      it('should throw ForbiddenException for unauthorized access', async () => {
        mockCanvasService.exportAsJsonCanvas.mockRejectedValue(
          new ForbiddenException('Access denied'),
        );

        await expect(controller.exportCanvas('private-canvas', mockUserId)).rejects.toThrow(
          ForbiddenException,
        );
      });
    });
  });

  describe('GET /canvas/share/:shareId (BUG-SHARE-VIEWER-001)', () => {
    const mockShareViewer = {
      canvasId: 'canvas-123',
      title: 'Shared Canvas',
      description: null,
      nodes: [],
      edges: [],
      role: 'viewer',
    };

    describe('successful access', () => {
      it('should return share viewer data for valid shareId', async () => {
        (mockSharingService as any).getShareViewer.mockResolvedValue(mockShareViewer);

        const result = await controller.getSharedCanvas('valid-share-id');

        expect(result).toEqual(mockShareViewer);
        expect((mockSharingService as any).getShareViewer).toHaveBeenCalledWith('valid-share-id');
      });

      it('should include nodes and edges in the response', async () => {
        const viewerWithContent = {
          ...mockShareViewer,
          nodes: [{ id: 'n1', type: 'text', x: 0, y: 0, width: 200, height: 50, text: 'Hi' }],
        };
        (mockSharingService as any).getShareViewer.mockResolvedValue(viewerWithContent);

        const result = await controller.getSharedCanvas('share-with-content');

        expect(result.nodes).toHaveLength(1);
      });
    });

    describe('error responses', () => {
      it('should throw NotFoundException for non-existent share link', async () => {
        (mockSharingService as any).getShareViewer.mockRejectedValue(
          new NotFoundException('Share link not found'),
        );

        await expect(controller.getSharedCanvas('invalid-id')).rejects.toThrow(NotFoundException);
      });

      it('should throw ForbiddenException for password-protected or inactive links', async () => {
        (mockSharingService as any).getShareViewer.mockRejectedValue(
          new ForbiddenException('Link not active'),
        );

        await expect(controller.getSharedCanvas('protected-id')).rejects.toThrow(
          ForbiddenException,
        );
      });

      it('should throw GoneException for expired share links', async () => {
        (mockSharingService as any).getShareViewer.mockRejectedValue(
          new GoneException('Share link has expired'),
        );

        await expect(controller.getSharedCanvas('expired-id')).rejects.toThrow(GoneException);
      });
    });
  });
});
