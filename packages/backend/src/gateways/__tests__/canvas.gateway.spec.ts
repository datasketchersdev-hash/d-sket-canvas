import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server } from 'socket.io';
import { CanvasGateway } from '../canvas.gateway';
import { SyncService } from '../../services/sync.service';
import { SessionService } from '../../services/session.service';
import { OTService } from '../../services/ot.service';
import { MeetingService } from '../../modules/meeting/meeting.service';
import { MeetingDiagramService } from '../../modules/meeting/meeting-diagram.service';
import { MeetingTerminationService } from '../../modules/meeting/meeting-termination.service';
import { TranscriptBufferService } from '../../modules/meeting/transcript-buffer.service';
import { MeetingAudioSttQueueService } from '../../modules/meeting/meeting-audio-stt-queue.service';
import { CreditService } from '../../modules/credit/credit.service';
import { UserAiKeyService } from '../../modules/ai/services/user-ai-key.service';
import { RedisConfigService } from '../../common/config/redis.config';
import { blacklistKey } from '../../modules/auth/token-revocation';

/**
 * Canvas WebSocket Gateway Unit Tests
 *
 * Tests for real-time canvas collaboration:
 * - Connection/disconnection handling
 * - Room (canvas) join/leave
 * - Node/Edge CRUD via WebSocket
 * - Cursor movement synchronization
 */
describe('CanvasGateway', () => {
  let gateway: CanvasGateway;
  let mockServer: Partial<Server>;

  const mockUserId = 'user-123';
  const mockUserName = 'Test User';
  const mockCanvasId = 'canvas-456';
  const mockToken = 'mock-jwt-token';
  const tokenExists = jest.fn().mockResolvedValue(0);

  const createMockSocket = (overrides: Record<string, any> = {}): any => ({
    id: 'socket-123',
    join: jest.fn(),
    leave: jest.fn(),
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
    handshake: {
      auth: { token: mockToken },
      headers: {},
      time: new Date().toString(),
      address: '127.0.0.1',
      xdomain: false,
      secure: false,
      issued: Date.now(),
      url: '/canvas',
      query: {},
    },
    data: {
      isAuthenticated: true,
      userId: mockUserId,
      user: { id: mockUserId, name: mockUserName },
    },
    rooms: new Set(),
    disconnect: jest.fn(),
    ...overrides,
  });

  const mockSyncService = {
    checkCanvasAccess: jest.fn().mockResolvedValue(true),
    checkCanvasWriteAccess: jest.fn().mockResolvedValue({ id: 'canvas-456', ownerId: 'user-123' }),
    getCanvasState: jest.fn().mockResolvedValue({ nodes: [], edges: [], version: 1 }),
    getCurrentVersion: jest.fn().mockResolvedValue(1),
    applyOperation: jest.fn().mockResolvedValue({
      success: true,
      version: 2,
      operation: {
        id: 'op-123',
        type: 'node:create',
        target: 'node-1',
        data: {},
        timestamp: Date.now(),
      },
    }),
    syncClient: jest
      .fn()
      .mockResolvedValue({ needsFullState: false, operations: [], currentVersion: 1 }),
  };

  const mockSessionService = {
    addClient: jest.fn(),
    removeClient: jest.fn(),
    getClientsInRoom: jest.fn().mockReturnValue([]),
    getClientInfo: jest.fn(),
    addUserToCanvas: jest.fn().mockResolvedValue(undefined),
    removeUserFromCanvas: jest.fn().mockResolvedValue(undefined),
    removeUserBySocketId: jest
      .fn()
      .mockResolvedValue({ canvasId: 'canvas-456', userId: 'user-123' }),
    getCanvasParticipants: jest.fn().mockResolvedValue([]),
    updateCursor: jest.fn().mockResolvedValue(undefined),
    updateSelection: jest.fn().mockResolvedValue(undefined),
    refreshSession: jest.fn().mockResolvedValue(undefined),
  };

  const mockOTService = {
    generateOperationId: jest.fn().mockReturnValue('op-123'),
    transform: jest.fn().mockReturnValue({ operation: {}, transformed: false }),
  };

  const mockJwtService = {
    verify: jest.fn().mockReturnValue({
      sub: mockUserId,
      email: 'test@example.com',
      name: mockUserName,
    }),
    verifyAsync: jest.fn().mockResolvedValue({
      sub: mockUserId,
      email: 'test@example.com',
      name: mockUserName,
    }),
  };

  const mockConfigService = {
    get: jest.fn().mockReturnValue(undefined),
    getOrThrow: jest.fn().mockReturnValue('test-secret'),
  };

  const mockMeetingAudioSttQueueService = {
    enqueue: jest.fn(),
  };

  beforeEach(async () => {
    mockServer = {
      to: jest.fn().mockReturnThis(),
      emit: jest.fn(),
      in: jest.fn().mockReturnThis(),
      socketsJoin: jest.fn(),
      socketsLeave: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CanvasGateway,
        { provide: SyncService, useValue: mockSyncService },
        { provide: SessionService, useValue: mockSessionService },
        { provide: OTService, useValue: mockOTService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        {
          provide: MeetingService,
          useValue: { startSession: jest.fn(), stopSession: jest.fn(), addTranscript: jest.fn() },
        },
        { provide: MeetingDiagramService, useValue: {} },
        { provide: MeetingTerminationService, useValue: {} },
        { provide: TranscriptBufferService, useValue: { add: jest.fn(), flush: jest.fn() } },
        { provide: MeetingAudioSttQueueService, useValue: mockMeetingAudioSttQueueService },
        { provide: CreditService, useValue: { deductCredits: jest.fn(), getBalance: jest.fn() } },
        { provide: UserAiKeyService, useValue: { getDecryptedKey: jest.fn(), hasKey: jest.fn() } },
        {
          provide: RedisConfigService,
          useValue: {
            getClient: jest.fn().mockReturnValue({
              exists: tokenExists,
              pipeline: jest.fn().mockReturnValue({
                incr: jest.fn().mockReturnThis(),
                ttl: jest.fn().mockReturnThis(),
                exec: jest.fn().mockResolvedValue([]),
              }),
              get: jest.fn(),
              set: jest.fn(),
            }),
          },
        },
      ],
    }).compile();

    gateway = module.get<CanvasGateway>(CanvasGateway);
    (gateway as any).server = mockServer;
  });

  afterEach(() => {
    gateway.onModuleDestroy();
    jest.clearAllMocks();
  });

  describe('Gateway Initialization', () => {
    it('should be defined', () => {
      expect(gateway).toBeDefined();
    });

    it('should initialize successfully', () => {
      gateway.afterInit(mockServer as Server);
    });
  });

  describe('Connection', () => {
    it('should authenticate user via JWT handshake', async () => {
      const socket = createMockSocket();
      await gateway.handleConnection(socket);
      expect(socket.disconnect).not.toHaveBeenCalled();
      expect(socket.join).toHaveBeenCalledWith(blacklistKey(mockToken));
    });

    it('rejects connections using a signed-out token', async () => {
      tokenExists.mockResolvedValueOnce(1);
      const socket = createMockSocket();
      await gateway.handleConnection(socket);
      expect(socket.data.isAuthenticated).toBe(false);
      expect(socket.disconnect).toHaveBeenCalled();
    });

    it('disconnects only the room for the signed-out access token', () => {
      const disconnectSockets = jest.fn();
      mockServer.in = jest.fn().mockReturnValue({ disconnectSockets });
      const key = blacklistKey(mockToken);
      gateway.handleAccessRevoked({ key });
      expect(mockServer.in).toHaveBeenCalledWith(key);
      expect(disconnectSockets).toHaveBeenCalledTimes(1);
    });

    it('should reject connection without valid token', async () => {
      const socket = createMockSocket({
        handshake: {
          auth: {},
          headers: {},
          time: new Date().toString(),
          address: '127.0.0.1',
          xdomain: false,
          secure: false,
          issued: Date.now(),
          url: '/canvas',
          query: {},
        },
      });

      mockJwtService.verifyAsync.mockRejectedValueOnce(new Error('Invalid token'));
      await gateway.handleConnection(socket);
      expect(socket.disconnect).toHaveBeenCalled();
    });

    it('should handle connection errors gracefully', async () => {
      const socket = createMockSocket();
      mockJwtService.verifyAsync.mockRejectedValueOnce(new Error('Token expired'));
      await expect(gateway.handleConnection(socket)).resolves.not.toThrow();
    });
  });

  describe('handleJoinCanvas', () => {
    it('should join user to canvas room', async () => {
      const socket = createMockSocket({
        data: { userId: mockUserId, user: { id: mockUserId, name: mockUserName }, isAuthenticated: true },
      });

      const result = await gateway.handleJoinCanvas(socket, { canvasId: mockCanvasId });

      expect(result.success).toBe(true);
    });

    it('should return error when not authenticated', async () => {
      const socket = createMockSocket({ data: {} });

      const result = await gateway.handleJoinCanvas(socket, { canvasId: mockCanvasId });

      expect(result.success).toBe(false);
    });

    it('should reject when authentication is stale (userId only)', async () => {
      const socket = createMockSocket({ data: { userId: mockUserId, isAuthenticated: true } });

      const result = await gateway.handleJoinCanvas(socket, { canvasId: mockCanvasId });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Not authenticated');
    });
  });

  describe('handleLeaveCanvas', () => {
    it('should leave canvas room', async () => {
      const socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          isAuthenticated: true,
          canvasId: mockCanvasId,
        },
      });

      const result = await gateway.handleLeaveCanvas(socket, { canvasId: mockCanvasId });

      expect(result.success).toBe(true);
    });
  });

  describe('Disconnect', () => {
    it('should cleanup session on disconnect', async () => {
      const socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          canvasId: mockCanvasId,
        },
      });

      await gateway.handleDisconnect(socket);

      expect(mockSessionService.removeUserBySocketId).toHaveBeenCalledWith('socket-123');
    });

    it('should broadcast PARTICIPANT_LEFT when session found', async () => {
      mockSessionService.removeUserBySocketId.mockResolvedValueOnce({
        canvasId: mockCanvasId,
        userId: mockUserId,
      });

      const socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          canvasId: mockCanvasId,
        },
      });

      await gateway.handleDisconnect(socket);

      expect(socket.to).toHaveBeenCalledWith(`canvas:${mockCanvasId}`);
    });

    it('should handle disconnect gracefully when no session found', async () => {
      mockSessionService.removeUserBySocketId.mockResolvedValueOnce(null);

      const socket = createMockSocket({ data: {} });
      await expect(gateway.handleDisconnect(socket)).resolves.not.toThrow();
    });
  });

  describe('Node Operations', () => {
    let socket: any;

    beforeEach(() => {
      socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          canvasId: mockCanvasId,
          isAuthenticated: true,
        },
      });
    });

    it('should handle node create', async () => {
      await gateway.handleNodeCreate(socket, {
        canvasId: mockCanvasId,
        node: { id: 'node-new', type: 'text', x: 100, y: 100, width: 250, height: 120 },
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });

    it('should handle node update', async () => {
      await gateway.handleNodeUpdate(socket, {
        canvasId: mockCanvasId,
        nodeId: 'node-1',
        changes: { text: 'Updated text' },
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });

    it('should handle node delete', async () => {
      await gateway.handleNodeDelete(socket, {
        canvasId: mockCanvasId,
        nodeId: 'node-1',
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });

    it('should handle node move', async () => {
      await gateway.handleNodeMove(socket, {
        canvasId: mockCanvasId,
        nodeId: 'node-1',
        x: 200,
        y: 300,
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });
  });

  describe('Edge Operations', () => {
    let socket: any;

    beforeEach(() => {
      socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          isAuthenticated: true,
          canvasId: mockCanvasId,
        },
      });
    });

    it('should handle edge create', async () => {
      await gateway.handleEdgeCreate(socket, {
        canvasId: mockCanvasId,
        edge: { id: 'edge-new', fromNode: 'node-1', toNode: 'node-2' },
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });

    it('should handle edge update', async () => {
      await gateway.handleEdgeUpdate(socket, {
        canvasId: mockCanvasId,
        edgeId: 'edge-1',
        changes: { label: 'Updated' },
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });

    it('should handle edge delete', async () => {
      await gateway.handleEdgeDelete(socket, {
        canvasId: mockCanvasId,
        edgeId: 'edge-1',
        clientId: 'client-1',
      });

      expect(mockOTService.generateOperationId).toHaveBeenCalled();
    });
  });

  describe('Cursor & Selection', () => {
    let socket: any;

    beforeEach(() => {
      socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          isAuthenticated: true,
          canvasId: mockCanvasId,
        },
      });
    });

    it('should handle cursor move', async () => {
      await gateway.handleCursorMove(socket, {
        canvasId: mockCanvasId,
        position: { x: 500, y: 300 },
      });

      // Should broadcast to canvas room
      expect(socket.to).toHaveBeenCalled();
    });

    it('should handle selection change', async () => {
      await gateway.handleSelectionChange(socket, {
        canvasId: mockCanvasId,
        selectedNodes: ['node-1', 'node-2'],
        selectedEdges: [],
      });

      expect(socket.to).toHaveBeenCalled();
    });
  });

  describe('Write Access Control', () => {
    let socket: any;

    beforeEach(() => {
      socket = createMockSocket({
        data: {
          userId: mockUserId,
          user: { id: mockUserId, name: mockUserName },
          canvasId: mockCanvasId,
          isAuthenticated: true,
        },
      });
    });

    it('should allow write when user has EDITOR permission (collaborator)', async () => {
      // Collaborator has checkCanvasWriteAccess pass → applyOperation called
      mockSyncService.checkCanvasWriteAccess.mockResolvedValueOnce({
        id: mockCanvasId,
        ownerId: 'another-user',
      });

      await gateway.handleNodeCreate(socket, {
        canvasId: mockCanvasId,
        node: { id: 'node-collab', type: 'text', x: 0, y: 0, width: 200, height: 100 },
        clientId: 'client-1',
      });

      expect(mockSyncService.checkCanvasWriteAccess).toHaveBeenCalledWith(mockCanvasId, mockUserId);
      expect(mockSyncService.applyOperation).toHaveBeenCalled();
    });

    it('should reject write when user lacks EDITOR permission', async () => {
      const { ForbiddenException } = await import('@nestjs/common');
      mockSyncService.checkCanvasWriteAccess.mockRejectedValueOnce(
        new ForbiddenException('You do not have permission to modify this canvas'),
      );

      socket.emit = jest.fn();

      await gateway.handleNodeCreate(socket, {
        canvasId: mockCanvasId,
        node: { id: 'node-forbidden', type: 'text', x: 0, y: 0, width: 200, height: 100 },
        clientId: 'client-1',
      });

      // Should emit OPERATION_REJECTED
      expect(socket.emit).toHaveBeenCalledWith(
        expect.stringContaining('operation:rejected'),
        expect.objectContaining({ error: expect.any(String) }),
      );
    });
  });

  describe('Edge Cases', () => {
    it('should handle rapid connect/disconnect', async () => {
      for (let i = 0; i < 10; i++) {
        const socket = createMockSocket({ id: `socket-${i}` });
        await gateway.handleConnection(socket);
        await gateway.handleDisconnect(socket);
      }
      // Should handle without errors
    });
  });
});
