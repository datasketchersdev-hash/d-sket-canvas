import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * Permission Guard Unit Tests
 *
 * Tests for the permission guard that protects routes based on:
 * - User authentication
 * - Canvas permissions
 * - Required roles
 */

// Mock Permission Guard implementation
class PermissionGuard {
  constructor(
    private reflector: Reflector,
    private permissionService: any,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = request.user;

    // Check if user exists
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }

    // Get required role from metadata
    const requiredRole = this.reflector.get<string>('requiredRole', context.getHandler());
    if (!requiredRole) {
      return true; // No role required
    }

    // Get canvas ID from params
    const canvasId = request.params.canvasId || request.params.id;
    if (!canvasId) {
      throw new ForbiddenException('Canvas not specified');
    }

    // Check permission
    const hasPermission = await this.permissionService.checkCanvasPermission(
      canvasId,
      user.id,
      requiredRole,
    );

    if (!hasPermission) {
      throw new ForbiddenException('Insufficient permissions');
    }

    return true;
  }
}

describe('PermissionGuard', () => {
  let guard: PermissionGuard;
  let reflector: Reflector;
  let permissionService: any;

  // Mock data
  const mockUserId = 'user-123';
  const mockCanvasId = 'canvas-123';

  const mockPermissionService = {
    checkCanvasPermission: jest.fn(),
  };

  const createMockExecutionContext = (
    user: any,
    params: Record<string, string> = {},
    handler: any = {},
  ): ExecutionContext => {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          user,
          params,
        }),
      }),
      getHandler: () => handler,
      getClass: () => ({}),
    } as unknown as ExecutionContext;
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        {
          provide: PermissionGuard,
          useFactory: (reflector: Reflector) =>
            new PermissionGuard(reflector, mockPermissionService),
          inject: [Reflector],
        },
        Reflector,
      ],
    }).compile();

    guard = module.get<PermissionGuard>(PermissionGuard);
    reflector = module.get<Reflector>(Reflector);
    permissionService = mockPermissionService;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should be defined', () => {
      expect(guard).toBeDefined();
    });
  });

  describe('allow access with sufficient permission', () => {
    it('should allow access when user has owner permission and owner is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('owner');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
        mockCanvasId,
        mockUserId,
        'owner',
      );
    });

    it('should allow access when user has editor permission and editor is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('editor');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should allow access when user has viewer permission and viewer is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
    });

    it('should allow access when no role is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue(undefined);

      const context = createMockExecutionContext({ id: mockUserId }, {});

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockPermissionService.checkCanvasPermission).not.toHaveBeenCalled();
    });

    it('should use id param when canvasId param is not present', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(true);

      const context = createMockExecutionContext({ id: mockUserId }, { id: mockCanvasId });

      const result = await guard.canActivate(context);

      expect(result).toBe(true);
      expect(mockPermissionService.checkCanvasPermission).toHaveBeenCalledWith(
        mockCanvasId,
        mockUserId,
        'viewer',
      );
    });
  });

  describe('deny access with insufficient permission', () => {
    it('should deny access when user has viewer permission but editor is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('editor');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should deny access when user has editor permission but owner is required', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('owner');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should deny access when user has no permission', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');
      mockPermissionService.checkCanvasPermission.mockResolvedValue(false);

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('handle missing user', () => {
    it('should throw UnauthorizedException when user is not present', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');

      const context = createMockExecutionContext(null, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException when user is undefined', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');

      const context = createMockExecutionContext(undefined, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('handle missing canvas', () => {
    it('should throw ForbiddenException when canvas ID is not in params', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');

      const context = createMockExecutionContext({ id: mockUserId }, {});

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });

    it('should throw ForbiddenException when canvas ID is empty', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: '' });

      await expect(guard.canActivate(context)).rejects.toThrow(ForbiddenException);
    });
  });

  describe('error handling', () => {
    it('should propagate permission service errors', async () => {
      jest.spyOn(reflector, 'get').mockReturnValue('viewer');
      mockPermissionService.checkCanvasPermission.mockRejectedValue(new Error('Database error'));

      const context = createMockExecutionContext({ id: mockUserId }, { canvasId: mockCanvasId });

      await expect(guard.canActivate(context)).rejects.toThrow('Database error');
    });
  });
});
