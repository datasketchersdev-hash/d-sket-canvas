/**
 * Canvas WebSocket Gateway
 *
 * Handles real-time canvas collaboration via WebSocket connections.
 * Supports:
 * - JWT authentication for connections
 * - Room-based broadcasting for canvas collaboration
 * - Real-time cursor and selection sync
 * - Operational transformation for concurrent edits
 * - Redis Pub/Sub for multi-instance support
 */

import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  WsException,
} from '@nestjs/websockets';
import { Logger, Catch, ArgumentsHost, UseFilters, OnModuleDestroy, BadRequestException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { BaseWsExceptionFilter } from '@nestjs/websockets';
import { Server, Socket, Namespace } from 'socket.io';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { blacklistKey } from '../modules/auth/token-revocation';

import { SyncService } from '../services/sync.service';
import { SessionService } from '../services/session.service';
import { OTService } from '../services/ot.service';
import {
  MeetingService,
  AddTranscriptDto,
  StartSessionOptions,
} from '../modules/meeting/meeting.service';
import { MeetingDiagramService } from '../modules/meeting/meeting-diagram.service';
import { MeetingTerminationService } from '../modules/meeting/meeting-termination.service';
import { MeetingTranscript } from '../entities/meeting-transcript.entity';
import { TranscriptBufferService } from '../modules/meeting/transcript-buffer.service';
import { MeetingStatus } from '../entities/meeting-session.entity';
import { CreditService } from '../modules/credit/credit.service';
import { UserAiKeyService } from '../modules/ai/services/user-ai-key.service';
import { RedisConfigService } from '../common/config/redis.config';
import { MeetingAudioSttQueueService } from '../modules/meeting/meeting-audio-stt-queue.service';
import {
  JoinCanvasPayload,
  LeaveCanvasPayload,
  CreateNodePayload,
  UpdateNodePayload,
  DeleteNodePayload,
  MoveNodePayload,
  CreateEdgePayload,
  UpdateEdgePayload,
  DeleteEdgePayload,
  CursorPayload,
  SelectionPayload,
  ViewportPayload,
  JoinCanvasResponse,
  Operation,
  OperationPayload,
  ServerEvents,
  ClientEvents,
  HistoryUndoPayload,
  HistoryRedoPayload,
  HistoryRestorePayload,
} from './dto';
import { User } from '../entities/user.entity';
import { CanvasService } from '../modules/canvas/canvas.service';
import type { CanvasCommitDelta } from '../modules/canvas/canvas-delta';
import { UpdateCanvasSchema } from '../modules/canvas/dto/update-canvas.dto';
import { HistoryService } from '../modules/canvas/history.service';

/**
 * Extended Socket interface with user data
 */
interface AuthenticatedSocket extends Socket {
  data: {
    /** #323: Set to true only after JWT validation completes — guards event handlers */
    isAuthenticated?: boolean;
    user?: User;
    userId?: string;
    canvasId?: string;
    meetingCanvasIds?: Record<string, string>;
    supportsCanvasDelta?: boolean;
    lastCursorUpdate?: number;
    /** Raw JWT token stored for periodic re-validation (#326) */
    token?: string;
    // #1073: tokenCheckInterval removed — replaced by global interval
  };
}

/**
 * WebSocket exception filter (#332: structured error logging with context)
 */
@Catch(WsException)
class WsExceptionFilter extends BaseWsExceptionFilter {
  private readonly logger = new Logger('WsExceptionFilter');

  catch(exception: WsException, host: ArgumentsHost): void {
    const client = host.switchToWs().getClient<AuthenticatedSocket>();
    const data = host.switchToWs().getData<{ canvasId?: string; operation?: { type?: string } }>();
    this.logger.error(
      `[ws] exception: ${exception.message} ` +
        `socketId=${client?.id ?? 'unknown'} ` +
        `userId=${client?.data?.userId ?? 'unknown'} ` +
        `canvasId=${client?.data?.canvasId ?? data?.canvasId ?? 'unknown'} ` +
        `event=${data?.operation?.type ?? 'unknown'}`,
      exception.stack,
    );
    super.catch(exception, host);
  }
}

@UseFilters(new WsExceptionFilter())
@WebSocketGateway({
  namespace: '/canvas',
  // #83: Support comma-separated CORS origins via env
  cors: {
    origin: process.env.WS_CORS_ORIGINS
      ? process.env.WS_CORS_ORIGINS.split(',').map(s => s.trim())
      : process.env.FRONTEND_URL || [
          'http://localhost:3000',
          'http://localhost:3001',
          'http://localhost:5173',
        ],
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class CanvasGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(CanvasGateway.name);
  private readonly traceMeetingAudioStream =
    process.env.D_SKET_STT_TRACE === '1' || process.env.D_SKET_STT_TRACE === 'true';

  // Cursor throttle settings
  private readonly CURSOR_THROTTLE_MS = 50; // 20fps per Phase 3-A spec

  // #1073: Single global token-check interval shared across all sockets
  private readonly TOKEN_CHECK_INTERVAL_MS = 5 * 60 * 1000;
  private globalTokenCheckInterval: ReturnType<typeof setInterval> | null = null;

  // History service (set lazily via setHistoryService to avoid circular DI)
  private historyService: HistoryService | null = null;

  private getNamespace(): Namespace {
    const namespaced = this.server as unknown as Namespace;
    return namespaced.adapter?.rooms ? namespaced : this.server.sockets;
  }

  private canvasService: CanvasService | null = null;
  setCanvasService(service: CanvasService): void { this.canvasService = service; }

  /** HTTP and WS commits share validation, permissions and atomic version checks. */
  @SubscribeMessage('canvas:commit')
  async handleCanvasCommit(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, status: 401, error: 'Not authenticated' };
    if (!this.canvasService) return { success: false, status: 503, error: 'Canvas service unavailable' };
    if (typeof data?.canvasId !== 'string' || !/^[0-9a-f-]{36}$/i.test(data.canvasId)) {
      return { success: false, status: 400, error: 'Invalid canvas ID' };
    }
    const parsed = UpdateCanvasSchema.safeParse(data);
    if (!parsed.success || parsed.data.expectedVersion === undefined) {
      return { success: false, status: 400, error: 'Valid content and expectedVersion are required' };
    }
    try {
      const canvas = await this.canvasService.update(data.canvasId, principal.userId, parsed.data, parsed.data.expectedVersion);
      return { success: true, canvas };
    } catch (error) {
      const e = error as { getStatus?: () => number; message?: string };
      return { success: false, status: e.getStatus?.() ?? 500, error: e.message ?? 'Save failed' };
    }
  }

  @OnEvent('canvas.committed')
  async handleCanvasCommitted(event: { canvasId: string; userId: string; delta?: CanvasCommitDelta }): Promise<void> {
    if (!this.canvasService) return;
    const { canvasId, userId, delta } = event;
    const namespace = this.getNamespace();
    const room = this.getCanvasRoom(canvasId);
    const meetingAccessRoom = this.getMeetingAccessRoom(canvasId);
    const localSockets = new Map(this.getCanvasAccessSockets(canvasId).map(socket => [socket.id, socket]));
    type Member = Pick<AuthenticatedSocket, 'id' | 'data' | 'rooms' | 'leave'>;
    let members: Member[];
    let localOnly = false;
    try {
      members = await namespace.in([room, meetingAccessRoom]).fetchSockets();
    } catch {
      // Redis outages must not widen the audience to sockets we could not authorise.
      members = [...localSockets.values()];
      localOnly = true;
    }
    const to = (ids: string[]) => localOnly ? namespace.local.to(ids) : namespace.to(ids);
    const grants = new Map<string, boolean>();
    const canView = async (memberId: string): Promise<boolean> => {
      const known = grants.get(memberId);
      if (known !== undefined) return known;
      const allowed = await this.syncService.checkCanvasAccess(canvasId, memberId).then(() => true, () => false);
      grants.set(memberId, allowed);
      return allowed;
    };

    const deltaSockets: string[] = [];
    const snapshotSockets: string[] = [];
    for (const member of members) {
      if (!member.data.userId || !(await canView(member.data.userId))) {
        const localSocket = localSockets.get(member.id);
        if (localSocket) {
          await this.removeCanvasAccess(localSocket, canvasId, 'Canvas access no longer available');
        } else {
          if (member.data.canvasId === canvasId) {
            to([member.id]).emit(ServerEvents.PERMISSION_REVOKED, { canvasId, reason: 'Canvas access no longer available' });
          }
          for (const [sessionId, ownerCanvasId] of Object.entries(member.data.meetingCanvasIds ?? {})) {
            if (ownerCanvasId === canvasId) await member.leave(this.getMeetingRoom(sessionId));
          }
          await member.leave(meetingAccessRoom);
          await member.leave(room);
        }
        continue;
      }
      if (!member.rooms.has(room)) continue;
      if (delta?.canvasId === canvasId && member.data.supportsCanvasDelta === true) deltaSockets.push(member.id);
      else snapshotSockets.push(member.id);
    }
    if ((!deltaSockets.length && !snapshotSockets.length) || !(await canView(userId))) return;
    if (deltaSockets.length) to(deltaSockets).emit('canvas:delta', { delta, userId });
    if (snapshotSockets.length) {
      try {
        const canvas = await this.canvasService.findOne(canvasId, userId);
        to(snapshotSockets).emit('canvas:committed', { canvas, userId });
      } catch { /* No full canvas is sent if it cannot be loaded with current access. */ }
    }
  }

  @OnEvent('auth.access.revoked')
  handleAccessRevoked({ key }: { key: string }): void {
    this.server?.in(key).disconnectSockets();
  }


  constructor(
    private readonly syncService: SyncService,
    private readonly sessionService: SessionService,
    private readonly otService: OTService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly meetingService: MeetingService,
    private readonly meetingDiagrams: MeetingDiagramService,
    private readonly transcriptBufferService: TranscriptBufferService,
    private readonly creditService: CreditService,
    private readonly userAiKeyService: UserAiKeyService,
    private readonly redisConfigService: RedisConfigService,
    private readonly meetingAudioSttQueueService: MeetingAudioSttQueueService,
    private readonly termination: MeetingTerminationService,
  ) {}

  /**
   * Set the history service (called after module initialization to avoid circular dependency)
   * #1033: No longer calls setBroadcaster — HistoryService uses EventEmitter2 instead
   */
  setHistoryService(historyService: HistoryService): void {
    this.historyService = historyService;
  }

  // ============================================================================
  // Lifecycle Hooks
  // ============================================================================

  afterInit(_server: Server): void {
    this.logger.log('[ws] Canvas WebSocket Gateway initialized');
    // #1073: Start a single global token-check interval instead of one per socket
    this.globalTokenCheckInterval = setInterval(
      () => void this.checkAllSocketTokens(),
      this.TOKEN_CHECK_INTERVAL_MS,
    );
  }

  onModuleDestroy(): void {
    if (this.globalTokenCheckInterval) {
      clearInterval(this.globalTokenCheckInterval);
      this.globalTokenCheckInterval = null;
    }
  }

  /**
   * #1073: Validate tokens for all connected sockets in a single pass.
   * Replaces per-socket setInterval — eliminates O(N) interval overhead.
   */
  private async checkAllSocketTokens(): Promise<void> {
    const sockets = this.server ? this.getNamespace().sockets : undefined;
    if (!sockets) return;

    for (const [, socket] of sockets) {
      const client = socket as AuthenticatedSocket;
      if (!client.data.isAuthenticated || !client.data.token) continue;

      try {
        const revalidated = await this.validateToken(client.data.token);
        if (!revalidated) {
          this.logger.warn(
            `[ws] token expired — disconnecting: socketId=${client.id} userId=${client.data.userId}`,
          );
          client.data.isAuthenticated = false;

          if (client.data.canvasId) {
            try {
              const canvasId = client.data.canvasId;
              await this.sessionService.removeUserBySocketId(client.id);
              client.to(this.getCanvasRoom(canvasId)).emit(ServerEvents.PARTICIPANT_LEFT, {
                userId: client.data.userId,
                timestamp: Date.now(),
              });
              const participants = await this.sessionService.getCanvasParticipants(canvasId);
              this.server
                .to(this.getCanvasRoom(canvasId))
                .emit(ServerEvents.PARTICIPANTS_UPDATE, { participants });
            } catch (cleanupErr) {
              this.logger.error(
                `[ws] session cleanup failed during token expiry: socketId=${client.id}`,
                cleanupErr instanceof Error ? cleanupErr.stack : String(cleanupErr),
              );
            }
          }

          client.emit(ServerEvents.ERROR, {
            code: 'SESSION_EXPIRED',
            message: 'Session expired. Please reconnect.',
          });
          client.disconnect();
        }
      } catch (err) {
        this.logger.error(
          `[ws] token check error: socketId=${client.id}`,
          err instanceof Error ? err.stack : String(err),
        );
      }
    }
  }

  /**
   * Handle new WebSocket connection with JWT authentication
   */
  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    // #323: Mark as not authenticated until JWT validation completes.
    // All event handlers check this flag and reject events during the auth window.
    client.data.isAuthenticated = false;

    try {
      // Extract token from handshake
      const token =
        client.handshake.auth.token || client.handshake.headers.authorization?.split(' ')[1];

      if (!token) {
        this.logger.warn(`[ws] connection rejected: reason=no_token socketId=${client.id}`);
        client.emit(ServerEvents.ERROR, { message: 'Authentication required' });
        client.disconnect();
        return;
      }

      // Validate token
      const payload = await this.validateToken(token, client);
      if (!payload) {
        this.logger.warn(`[ws] connection rejected: reason=invalid_token socketId=${client.id}`);
        client.emit(ServerEvents.ERROR, { message: 'Invalid authentication token' });
        client.disconnect();
        return;
      }

      // Attach user data to socket
      client.data.userId = payload.sub;
      client.data.token = token;
      // Create partial user object for socket context (not a full User entity)
      // Type assertion is necessary here as we're creating a lightweight context object
      client.data.user = {
        id: payload.sub,
        email: payload.email,
        name: payload.name || payload.email,
        avatar: payload.avatar || null,
      } as User;

      // #323: Only mark authenticated after all data is set — prevents race condition
      // where events could be processed with partially-initialized socket data.
      client.data.isAuthenticated = true;

      // #1073: Token re-validation is handled by the single global interval (checkAllSocketTokens).
      // No per-socket setInterval needed here — eliminates O(N) interval overhead.

      this.logger.log(`[ws] connected: socketId=${client.id} userId=${payload.sub}`);
    } catch (error) {
      this.logger.error(
        `[ws] connection error: socketId=${client.id}`,
        error instanceof Error ? error.stack : String(error),
      );
      client.emit(ServerEvents.ERROR, { message: 'Authentication failed' });
      client.disconnect();
    }
  }

  /**
   * Handle WebSocket disconnection
   *
   * #324: Cleanup runs in finally to prevent memory leaks even when an error is thrown.
   */
  async handleDisconnect(client: AuthenticatedSocket): Promise<void> {
    // #324: Always clear resources regardless of errors below
    try {
      // Remove user from session
      const session = await this.sessionService.removeUserBySocketId(client.id);

      if (session) {
        // Notify other users in the canvas
        client.to(this.getCanvasRoom(session.canvasId)).emit(ServerEvents.PARTICIPANT_LEFT, {
          userId: session.userId,
          timestamp: Date.now(),
        });

        // Update participants list for remaining users
        const participants = await this.sessionService.getCanvasParticipants(session.canvasId);
        this.server
          .to(this.getCanvasRoom(session.canvasId))
          .emit(ServerEvents.PARTICIPANTS_UPDATE, { participants });

        this.logger.log(
          `[ws] disconnected: socketId=${client.id} userId=${session.userId} canvasId=${session.canvasId}`,
        );
      } else {
        this.logger.log(`[ws] disconnected: socketId=${client.id}`);
      }
    } catch (error) {
      this.logger.error(
        `[ws] disconnect error: socketId=${client.id} userId=${client.data.userId ?? 'unknown'}`,
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      // #324: Guaranteed cleanup — clear token and user data to release memory
      delete client.data.token;
      delete client.data.user;
      delete client.data.userId;
    }
  }

  // ============================================================================
  // Canvas Room Management
  // ============================================================================

  /**
   * Handle joining a canvas room
   */
  @SubscribeMessage(ClientEvents.JOIN_CANVAS)
  async handleJoinCanvas(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: JoinCanvasPayload,
  ): Promise<JoinCanvasResponse> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      return { success: false, error: 'Not authenticated' };
    }
    const { userId, user } = principal;

    try {
      // Verify canvas access permission
      await this.syncService.checkCanvasAccess(data.canvasId, userId);

      // Leave any previous canvas room
      if (client.data.canvasId) {
        await this.handleLeaveCanvas(client, { canvasId: client.data.canvasId });
      }

      // Join the canvas room
      const roomName = this.getCanvasRoom(data.canvasId);
      await client.join(roomName);
      client.data.canvasId = data.canvasId;
      client.data.supportsCanvasDelta = data.supportsCanvasDelta === true;

      // Add user to session
      await this.sessionService.addUserToCanvas(
        data.canvasId,
        userId,
        client.id,
        user.name,
        user.avatar,
      );

      // Get canvas state (with sync if reconnecting)
      let syncResult;
      if (data.clientVersion !== undefined && data.clientVersion > 0) {
        syncResult = await this.syncService.syncClient(data.canvasId, data.clientVersion);
      }

      const state = await this.syncService.getCanvasState(data.canvasId);
      const participants = await this.sessionService.getCanvasParticipants(data.canvasId);

      // Broadcast user joined to other clients
      client.to(roomName).emit(ServerEvents.PARTICIPANT_JOINED, {
        userId,
        userName: user.name,
        userAvatar: user.avatar,
        timestamp: Date.now(),
      });

      // Update participants list for all clients
      this.server.to(roomName).emit(ServerEvents.PARTICIPANTS_UPDATE, { participants });

      this.logger.log(
        `[ws] join_canvas: userId=${userId} canvasId=${data.canvasId} socketId=${client.id}`,
      );

      return {
        success: true,
        state,
        participants,
        ...(syncResult ? { syncResult } : {}),
      };
    } catch (error) {
      this.logger.error(
        `[ws] join_canvas error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to join canvas';
      return { success: false, error: message };
    }
  }

  /**
   * Handle leaving a canvas room
   */
  @SubscribeMessage(ClientEvents.LEAVE_CANVAS)
  async handleLeaveCanvas(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: LeaveCanvasPayload,
  ): Promise<{ success: boolean }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      return { success: false };
    }
    const { userId } = principal;

    try {
      const roomName = this.getCanvasRoom(data.canvasId);

      // Leave the room
      await client.leave(roomName);
      delete client.data.canvasId;

      // Remove from session
      await this.sessionService.removeUserFromCanvas(data.canvasId, userId);

      // Notify other users
      client.to(roomName).emit(ServerEvents.PARTICIPANT_LEFT, {
        userId,
        timestamp: Date.now(),
      });

      // Update participants list
      const participants = await this.sessionService.getCanvasParticipants(data.canvasId);
      this.server.to(roomName).emit(ServerEvents.PARTICIPANTS_UPDATE, { participants });

      this.logger.log(
        `[ws] leave_canvas: userId=${userId} canvasId=${data.canvasId} socketId=${client.id}`,
      );

      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] leave_canvas error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false };
    }
  }

  // ============================================================================
  // Node Operations
  // ============================================================================

  /**
   * Handle node creation
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.NODE_CREATE)
  async handleNodeCreate(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: CreateNodePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'node:create',
        target: data.node.id,
        data: data.node,
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  /**
   * Handle node update
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.NODE_UPDATE)
  async handleNodeUpdate(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: UpdateNodePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'node:update',
        target: data.nodeId,
        data: data.changes,
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  /**
   * Handle node deletion
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.NODE_DELETE)
  async handleNodeDelete(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: DeleteNodePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'node:delete',
        target: data.nodeId,
        data: {},
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  /**
   * Handle node move
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.NODE_MOVE)
  async handleNodeMove(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: MoveNodePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'node:move',
        target: data.nodeId,
        data: { x: data.x, y: data.y },
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  // ============================================================================
  // Edge Operations
  // ============================================================================

  /**
   * Handle edge creation
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.EDGE_CREATE)
  async handleEdgeCreate(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: CreateEdgePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'edge:create',
        target: data.edge.id,
        data: data.edge,
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  /**
   * Handle edge update
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.EDGE_UPDATE)
  async handleEdgeUpdate(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: UpdateEdgePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'edge:update',
        target: data.edgeId,
        data: data.changes,
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  /**
   * Handle edge deletion
   *
   * #325: Pass clientId as nonce so network-retried events are deduplicated.
   */
  @SubscribeMessage(ClientEvents.EDGE_DELETE)
  async handleEdgeDelete(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: DeleteEdgePayload,
  ): Promise<void> {
    await this.handleOperation(
      client,
      data.canvasId,
      {
        id: this.otService.generateOperationId(),
        type: 'edge:delete',
        target: data.edgeId,
        data: {},
        timestamp: Date.now(),
      },
      data.clientId,
    );
  }

  // ============================================================================
  // Generic Operation Apply (with version + nonce)
  // ============================================================================

  /**
   * Handle a generic operation:apply event.
   *
   * This is the preferred path for clients that want to supply their own
   * clientVersion and an idempotency nonce.  Individual node/edge events
   * (node:create, node:update, …) continue to work for backwards compatibility
   * but they do not carry version or nonce information.
   *
   * Payload: OperationPayload { canvasId, operation, clientId, version, nonce? }
   */
  @SubscribeMessage(ClientEvents.OPERATION_APPLY)
  async handleOperationApply(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: OperationPayload,
  ): Promise<void> {
    if (!data?.canvasId || !data?.operation) {
      client.emit(ServerEvents.OPERATION_REJECTED, {
        operationId: data?.operation?.id ?? 'unknown',
        error: 'Invalid operation:apply payload',
      });
      return;
    }

    await this.handleOperation(client, data.canvasId, data.operation, data.nonce, data.version);
  }

  // ============================================================================
  // Presence (Cursor, Selection, Viewport)
  // ============================================================================

  /**
   * Handle cursor movement (throttled)
   */
  @SubscribeMessage(ClientEvents.CURSOR_MOVE)
  async handleCursorMove(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: CursorPayload,
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId, user } = principal;

    // Throttle cursor updates
    const now = Date.now();
    const lastUpdate = client.data.lastCursorUpdate || 0;

    if (now - lastUpdate < this.CURSOR_THROTTLE_MS) {
      return;
    }
    client.data.lastCursorUpdate = now;

    try {
      // Update cursor in Redis
      await this.sessionService.updateCursor(data.canvasId, userId, data.position);

      // Broadcast to other clients in the room
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.CURSOR_MOVED, {
        userId,
        userName: user.name,
        userAvatar: user.avatar,
        position: data.position,
        timestamp: now,
      });
    } catch (error) {
      this.logger.error(
        `[ws] cursor_update error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Handle selection change
   */
  @SubscribeMessage(ClientEvents.SELECTION_CHANGE)
  async handleSelectionChange(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: SelectionPayload,
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId } = principal;

    try {
      // Update selection in Redis
      await this.sessionService.updateSelection(
        data.canvasId,
        userId,
        data.selectedNodes,
        data.selectedEdges,
      );

      // Broadcast to other clients
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.SELECTION_CHANGED, {
        userId,
        selectedNodes: data.selectedNodes,
        selectedEdges: data.selectedEdges,
        timestamp: Date.now(),
      });
    } catch (error) {
      this.logger.error(
        `[ws] selection_change error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Handle viewport change
   */
  @SubscribeMessage(ClientEvents.VIEWPORT_CHANGE)
  async handleViewportChange(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: ViewportPayload,
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId } = principal;

    try {
      // Broadcast viewport change to other clients (optional feature)
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.VIEWPORT_UPDATED, {
        userId,
        viewport: data.viewport,
        timestamp: Date.now(),
      });
    } catch (error) {
      this.logger.error(
        `[ws] viewport_change error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ============================================================================
  // Phase 3-A: Presence Events (presence:cursor, presence:editing)
  // ============================================================================

  /**
   * Derive a stable color for a user based on their userId.
   * Produces a consistent hue in HSL space.
   */
  private getUserColor(userId: string): string {
    let hash = 0;
    for (let i = 0; i < userId.length; i++) {
      hash = userId.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 70%, 50%)`;
  }

  /**
   * Phase 3-A: Handle presence cursor move (20fps throttle).
   * Broadcasts ALL current cursors in the room to enable full presence state.
   *
   * Client payload: { x, y, canvasId }
   * Server broadcast: presence:cursors → [{ userId, name, color, x, y }]
   */
  @SubscribeMessage(ClientEvents.PRESENCE_CURSOR)
  async handlePresenceCursor(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { x: number; y: number; canvasId: string },
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId, user } = principal;

    const now = Date.now();
    const lastUpdate = client.data.lastCursorUpdate || 0;
    if (now - lastUpdate < this.CURSOR_THROTTLE_MS) return;
    client.data.lastCursorUpdate = now;

    try {
      await this.sessionService.updateCursor(data.canvasId, userId, { x: data.x, y: data.y });

      // #81: Delta emit — only the moved user's cursor, not the full array
      const delta = {
        userId,
        name: user.name ?? 'Anonymous',
        color: this.getUserColor(userId),
        x: data.x,
        y: data.y,
      };

      // Broadcast delta to room (excluding sender — sender already knows their position)
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.PRESENCE_CURSORS, [delta]);
    } catch (error) {
      this.logger.error(
        `[ws] presence:cursor error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Phase 3-A: Handle presence editing (node edit lock).
   * Broadcast who is editing which node — immediate (no throttle).
   *
   * Client payload: { nodeId: string | null, canvasId }
   * Server broadcast: presence:editing → { userId, name, nodeId | null }
   */
  @SubscribeMessage(ClientEvents.PRESENCE_EDITING)
  async handlePresenceEditing(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { nodeId: string | null; canvasId: string },
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId, user } = principal;

    try {
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.PRESENCE_EDITING, {
        userId,
        name: user.name,
        nodeId: data.nodeId ?? null,
      });
    } catch (error) {
      this.logger.error(
        `[ws] presence:editing error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Phase 3-A: Presence join — sends current cursor state to the joining client.
   * Supplements canvas:join with presence-specific initialization.
   *
   * Client payload: { canvasId }
   */
  @SubscribeMessage(ClientEvents.PRESENCE_JOIN)
  async handlePresenceJoin(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { canvasId: string },
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId } = principal;

    try {
      const cursors = await this.sessionService.getCursors(data.canvasId);
      const payload = Array.from(cursors.values()).map(c => ({
        userId: c.userId,
        name: c.userName,
        color: this.getUserColor(c.userId),
        x: c.position.x,
        y: c.position.y,
      }));
      // Send only to the joining client
      client.emit(ServerEvents.PRESENCE_CURSORS, payload);
    } catch (error) {
      this.logger.error(
        `[ws] presence:join error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Phase 3-A: Presence leave — notify room that user stopped presence.
   * Supplements canvas:leave / disconnect cleanup.
   *
   * Client payload: { canvasId }
   */
  @SubscribeMessage(ClientEvents.PRESENCE_LEAVE)
  async handlePresenceLeave(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { canvasId: string },
  ): Promise<void> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return;
    const { userId } = principal;

    try {
      // Notify room that this user's cursor is gone
      client.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.PRESENCE_EDITING, {
        userId,
        name: client.data.user?.name ?? '',
        nodeId: null, // release any editing lock
      });
    } catch (error) {
      this.logger.error(
        `[ws] presence:leave error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  /**
   * #323: Guard — returns true when the socket has completed JWT authentication.
   * Prevents events received during the async auth window from being processed.
   */
  private isReady(client: AuthenticatedSocket): boolean {
    return !!client.data.isAuthenticated && !!client.data.userId;
  }

  private getReadyPrincipal(
    client: AuthenticatedSocket,
  ): { userId: string; user: User } | null {
    if (!this.isReady(client) || !client.data.user) {
      return null;
    }

    const { userId } = client.data;
    if (!userId) {
      return null;
    }

    return { userId, user: client.data.user };
  }

  /**
   * Process a canvas operation.
   *
   * Accepts an optional nonce for network-retry deduplication and an optional
   * clientVersion so the caller can pass the version it knows about (used by
   * the operation:apply handler).  When clientVersion is omitted the server
   * reads the current canvas version from Redis/DB as before.
   */
  private async handleOperation(
    client: AuthenticatedSocket,
    canvasId: string,
    operation: Operation,
    nonce?: string,
    clientVersion?: number,
  ): Promise<void> {
    // #323: Reject events received before JWT authentication completes
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      client.emit(ServerEvents.OPERATION_REJECTED, {
        operationId: operation.id,
        error: 'Not authenticated',
      });
      return;
    }

    const { userId, user } = principal;

    try {
      // Check write access
      await this.syncService.checkCanvasWriteAccess(canvasId, userId);

      // Resolve the version the OT engine should use.
      // If the caller provided a clientVersion use it; otherwise read current state.
      let resolvedClientVersion = clientVersion;
      if (resolvedClientVersion === undefined) {
        const state = await this.syncService.getCanvasState(canvasId);
        resolvedClientVersion = state.version;
      }

      // #431: Detect severe version drift before attempting OT transform.
      // If the client is more than MAX_VERSION_DRIFT behind, the OT log may
      // have been truncated. Instead of risking an incorrect transform, ask
      // the client to rebase (re-fetch full state) and resubmit.
      const MAX_VERSION_DRIFT = 50;
      const currentServerVersion = await this.syncService.getCurrentVersion(canvasId);
      if (currentServerVersion - resolvedClientVersion > MAX_VERSION_DRIFT) {
        this.logger.warn(
          `Version drift too large for socket ${client.id}: client=${resolvedClientVersion}, server=${currentServerVersion}. Requesting rebase.`,
        );
        const freshState = await this.syncService.getCanvasState(canvasId);
        client.emit(ServerEvents.SYNC_REQUIRED, {
          reason: 'version_drift',
          serverVersion: currentServerVersion,
          clientVersion: resolvedClientVersion,
          state: freshState,
        });
        client.emit(ServerEvents.OPERATION_REJECTED, {
          operationId: operation.id,
          error: 'Version too far behind. State has been re-synced — please retry.',
        });
        return;
      }

      // Apply operation (OT transform happens inside applyOperation)
      const result = await this.syncService.applyOperation(
        canvasId,
        userId,
        operation,
        resolvedClientVersion,
        nonce,
      );

      if (!result.success) {
        // Determine whether this is a transform-discard conflict or a hard error.
        const isConflictDiscard =
          result.error?.includes('conflict') || result.error?.includes('Discarded');

        if (isConflictDiscard) {
          const remoteOp = result.conflictingOperation ?? operation;

          client.emit(ServerEvents.OPERATION_CONFLICT, {
            conflict: {
              id: operation.id,
              type: this.inferConflictType(operation.type),
              localOperation: operation,
              remoteOperation: remoteOp,
              affectedNodeId: operation.target ?? undefined,
              description: result.error,
              operationId: operation.id,
              canvasId,
              serverVersion: resolvedClientVersion,
              clientOperation: operation,
            },
          });

          // #431: After a conflict-discard, send the current version so the
          // client can update its local version counter and avoid repeated conflicts.
          client.emit(ServerEvents.OPERATION_APPLIED, {
            operation: null,
            version: result.version,
            rebased: true,
          });
        } else {
          client.emit(ServerEvents.OPERATION_REJECTED, {
            operationId: operation.id,
            error: result.error,
          });
        }
        return;
      }

      // Broadcast to all clients in the room (including sender for confirmation)
      const eventName = this.getOperationEventName(operation.type);
      this.server.to(this.getCanvasRoom(canvasId)).emit(eventName, {
        type: operation.type,
        userId,
        userName: user.name,
        data: result.operation.data,
        target: result.operation.target,
        timestamp: Date.now(),
        version: result.version,
      });

      // Also emit operation:applied to the originating client with the
      // (potentially transformed) operation so the FE can confirm the op.
      client.emit(ServerEvents.OPERATION_APPLIED, {
        operation: result.operation,
        version: result.version,
      });

      // Refresh session
      await this.sessionService.refreshSession(canvasId, userId, client.id);
    } catch (error) {
      this.logger.error(
        `[ws] operation error: userId=${userId} canvasId=${canvasId} opType=${operation.type}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Operation failed';
      client.emit(ServerEvents.OPERATION_REJECTED, {
        operationId: operation.id,
        error: message,
      });
    }
  }

  /**
   * Infer a coarse conflict type label from an operation type.
   * Used when building the operation:conflict payload.
   */
  private inferConflictType(operationType: string): string {
    if (operationType === 'node:delete' || operationType === 'edge:delete') return 'delete';
    if (operationType === 'node:move') return 'position';
    return 'content';
  }

  /**
   * Validate JWT token
   */
  private async validateToken(token: string, connectingClient?: AuthenticatedSocket): Promise<{
    sub: string;
    email: string;
    name?: string;
    avatar?: string;
  } | null> {
    try {
      const secret = this.configService.getOrThrow<string>('jwt.secret');
      const payload = this.jwtService.verify(token, { secret });
      const key = blacklistKey(token);
      // Join before the revocation check so a concurrent logout cannot miss this socket.
      if (connectingClient) await connectingClient.join(key);
      if (await this.redisConfigService.getClient().exists(key)) return null;
      return payload;
    } catch {
      return null;
    }
  }

  /**
   * Get room name for a canvas
   */
  private getCanvasRoom(canvasId: string): string {
    return `canvas:${canvasId}`;
  }

  /**
   * Get room name for a meeting session
   */
  private getMeetingRoom(sessionId: string): string {
    return `meeting:${sessionId}`;
  }

  /** Index meeting-only sockets by canvas for permission checks. No meeting payloads use this room. */
  private getMeetingAccessRoom(canvasId: string): string {
    return `meeting-access:${canvasId}`;
  }

  private getCanvasAccessSockets(canvasId: string): AuthenticatedSocket[] {
    const { adapter, sockets } = this.getNamespace();
    const ids = new Set([
      ...(adapter.rooms.get(this.getCanvasRoom(canvasId)) ?? []),
      ...(adapter.rooms.get(this.getMeetingAccessRoom(canvasId)) ?? []),
    ]);
    return [...ids].flatMap(id => {
      const socket = sockets.get(id) as AuthenticatedSocket | undefined;
      return socket ? [socket] : [];
    });
  }

  private async joinMeetingRoom(client: AuthenticatedSocket, sessionId: string, canvasId: string): Promise<void> {
    const meetingCanvases = (client.data.meetingCanvasIds ??= {});
    meetingCanvases[sessionId] = canvasId;
    try {
      await client.join([this.getMeetingRoom(sessionId), this.getMeetingAccessRoom(canvasId)]);
      if (meetingCanvases[sessionId] !== canvasId) {
        await client.leave(this.getMeetingRoom(sessionId));
        await client.leave(this.getMeetingAccessRoom(canvasId));
        throw new WsException('Meeting access was revoked while joining');
      }
    } catch (error) {
      if (meetingCanvases[sessionId] === canvasId) await this.leaveMeetingRoom(client, sessionId);
      throw error;
    }
  }

  private async leaveMeetingRoom(client: AuthenticatedSocket, sessionId: string): Promise<void> {
    const meetingCanvases = client.data.meetingCanvasIds;
    const canvasId = meetingCanvases?.[sessionId];
    if (meetingCanvases) delete meetingCanvases[sessionId];
    await client.leave(this.getMeetingRoom(sessionId));
    if (canvasId && !Object.values(meetingCanvases ?? {}).includes(canvasId)) {
      await client.leave(this.getMeetingAccessRoom(canvasId));
    }
  }

  private async removeCanvasAccess(client: AuthenticatedSocket, canvasId: string, reason: string): Promise<void> {
    for (const [sessionId, meetingCanvasId] of Object.entries(client.data.meetingCanvasIds ?? {})) {
      if (meetingCanvasId === canvasId) await this.leaveMeetingRoom(client, sessionId);
    }

    const room = this.getCanvasRoom(canvasId);
    if (client.data.canvasId === canvasId) {
      client.emit(ServerEvents.PERMISSION_REVOKED, { canvasId, reason });
      delete client.data.canvasId;
      await client.leave(room);
    } else if (client.rooms.has(room)) {
      await client.leave(room);
    }
  }

  /**
   * Get event name for an operation type
   */
  private getOperationEventName(operationType: string): string {
    const eventMap: Record<string, string> = {
      'node:create': ServerEvents.NODE_CREATED,
      'node:update': ServerEvents.NODE_UPDATED,
      'node:delete': ServerEvents.NODE_DELETED,
      'node:move': ServerEvents.NODE_MOVED,
      'edge:create': ServerEvents.EDGE_CREATED,
      'edge:update': ServerEvents.EDGE_UPDATED,
      'edge:delete': ServerEvents.EDGE_DELETED,
      'canvas:update': ServerEvents.CANVAS_UPDATED,
    };
    return eventMap[operationType] || ServerEvents.CANVAS_UPDATED;
  }

  private parseMeetingAudioStreamPayload(payload: unknown): {
    recordingSpeaker?: string;
    sessionId: string;
    audio: string;
    sourceId?: string;
    mimeType?: string;
    chunkSeq?: number;
    clientCapturedAt?: number;
    clientDurationMs?: number;
    providerHint?: string;
    chunkHash?: string;
    retransmit?: boolean;
    language?: string;
  } | null {
    if (!payload || typeof payload !== 'object') {
      if (this.traceMeetingAudioStream) {
        this.logger.warn(
          `[ws] meeting:audio-stream parser rejected non-object payload: type=${typeof payload}`,
        );
      }
      return null;
    }

    const data = payload as {
      recordingSpeaker?: unknown;
      sessionId?: unknown;
      audio?: unknown;
      sourceId?: unknown;
      mimeType?: unknown;
      chunkSeq?: unknown;
      clientCapturedAt?: unknown;
      clientDurationMs?: unknown;
      providerHint?: unknown;
      chunkHash?: unknown;
      retransmit?: unknown;
      language?: unknown;
    };

    if (typeof data.sessionId !== 'string' || typeof data.audio !== 'string') {
      if (this.traceMeetingAudioStream) {
        this.logger.warn(
          `[ws] meeting:audio-stream parser rejected bad types: sessionId=${typeof data.sessionId} audio=${typeof data.audio}`,
        );
      }
      return null;
    }

    const audio = data.audio.trim();
    if (!audio) {
      if (this.traceMeetingAudioStream) {
        this.logger.warn(`[ws] meeting:audio-stream parser rejected empty audio: sessionId=${data.sessionId}`);
      }
      return null;
    }

    const parsedChunkSeq = Number(data.chunkSeq);
    const parsedCapturedAt = Number(data.clientCapturedAt);
    const parsedDurationMs = Number(data.clientDurationMs);

    return {
      sessionId: data.sessionId,
      audio,
      ...(typeof data.recordingSpeaker === 'string' ? { recordingSpeaker: data.recordingSpeaker.trim().slice(0, 80) } : {}),
      ...(typeof data.sourceId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(data.sourceId)
        ? { sourceId: data.sourceId } : {}),
      mimeType: typeof data.mimeType === 'string' ? data.mimeType : undefined,
      chunkSeq: Number.isFinite(parsedChunkSeq) ? parsedChunkSeq : undefined,
      clientCapturedAt: Number.isFinite(parsedCapturedAt) ? parsedCapturedAt : undefined,
      clientDurationMs: Number.isFinite(parsedDurationMs) ? parsedDurationMs : undefined,
      providerHint: typeof data.providerHint === 'string' ? data.providerHint : undefined,
      chunkHash: typeof data.chunkHash === 'string' ? data.chunkHash : undefined,
      retransmit:
        typeof data.retransmit === 'boolean'
          ? data.retransmit
          : typeof data.retransmit === 'string'
            ? /^(true|1)$/i.test(data.retransmit)
            : undefined,
      language: typeof data.language === 'string' ? data.language : undefined,
    };
  }

  private toMeetingAudioBuffer(base64Payload: string): Buffer | null {
    const base64 = base64Payload.includes(',') ? base64Payload.split(',')[1] ?? '' : base64Payload;
    if (!base64 || !/^[A-Za-z0-9+/=\s]+$/.test(base64)) {
      if (this.traceMeetingAudioStream) {
        this.logger.warn('[ws] meeting:audio-stream base64 decode failed: malformed payload');
      }
      return null;
    }
    try {
      const bytes = Buffer.from(base64, 'base64');
      return bytes.byteLength > 0 ? bytes : null;
    } catch {
      if (this.traceMeetingAudioStream) {
        this.logger.warn('[ws] meeting:audio-stream base64 decode threw on Buffer.from');
      }
      return null;
    }
  }

  // ============================================================================
  // History Operations
  // ============================================================================

  /**
   * Handle undo request via WebSocket
   */
  @SubscribeMessage(ClientEvents.HISTORY_UNDO)
  async handleUndo(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: HistoryUndoPayload,
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      return { success: false, error: 'Not authenticated' };
    }
    const { userId } = principal;

    if (!this.historyService) {
      return { success: false, error: 'History service not available' };
    }

    try {
      const result = await this.historyService.undo(data.canvasId, userId);

      if (result.success) {
        // Broadcast undo event to all clients in the canvas
        this.server.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.HISTORY_UNDONE, {
          userId,
          operation: result.operation
            ? {
                id: result.operation.id,
                type: result.operation.type,
                target: result.operation.description,
              }
            : null,
          version: result.newVersion,
          timestamp: Date.now(),
        });
      }

      return result.error
        ? { success: result.success, error: result.error }
        : { success: result.success };
    } catch (error) {
      this.logger.error(
        `[ws] undo error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Undo failed';
      return { success: false, error: message };
    }
  }

  /**
   * Handle redo request via WebSocket
   */
  @SubscribeMessage(ClientEvents.HISTORY_REDO)
  async handleRedo(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: HistoryRedoPayload,
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      return { success: false, error: 'Not authenticated' };
    }
    const { userId } = principal;

    if (!this.historyService) {
      return { success: false, error: 'History service not available' };
    }

    try {
      const result = await this.historyService.redo(data.canvasId, userId);

      if (result.success) {
        // Broadcast redo event to all clients in the canvas
        this.server.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.HISTORY_REDONE, {
          userId,
          operation: result.operation
            ? {
                id: result.operation.id,
                type: result.operation.type,
                target: result.operation.description,
              }
            : null,
          version: result.newVersion,
          timestamp: Date.now(),
        });
      }

      return result.error
        ? { success: result.success, error: result.error }
        : { success: result.success };
    } catch (error) {
      this.logger.error(
        `[ws] redo error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Redo failed';
      return { success: false, error: message };
    }
  }

  /**
   * Handle restore request via WebSocket
   */
  @SubscribeMessage(ClientEvents.HISTORY_RESTORE)
  async handleRestore(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: HistoryRestorePayload,
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) {
      return { success: false, error: 'Not authenticated' };
    }
    const { userId } = principal;

    if (!this.historyService) {
      return { success: false, error: 'History service not available' };
    }

    try {
      const result = await this.historyService.restoreToVersion(
        data.canvasId,
        data.version,
        userId,
      );

      if (result.success) {
        // Broadcast restore event to all clients in the canvas
        this.server.to(this.getCanvasRoom(data.canvasId)).emit(ServerEvents.HISTORY_RESTORED, {
          userId,
          restoredToVersion: result.restoredFromVersion,
          newVersion: result.newVersion,
          changes: result.changes,
          timestamp: Date.now(),
        });
      }

      return { success: result.success };
    } catch (error) {
      this.logger.error(
        `[ws] restore error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Restore failed';
      return { success: false, error: message };
    }
  }

  // ============================================================================
  // Meeting Events
  // ============================================================================

  /**
   * meeting:start — create + start a meeting session, join a dedicated room.
   *
   * Client payload: { canvasId, title, language?, options? }
   * Server response: { success, session? | error }
   * Server broadcast (room): meeting:started → session
   */
  @SubscribeMessage('meeting:start')
  async handleMeetingStart(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody()
    data: {
      canvasId: string;
      title: string;
      language?: string;
      options?: StartSessionOptions;
    },
  ): Promise<{
    success: boolean;
    session?: unknown;
    error?: string;
    summaryDisabledReason?: string;
  }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    try {
      // Verify user has write access to this canvas before starting a meeting
      await this.syncService.checkCanvasWriteAccess(data.canvasId, userId);

      // #70: Credit pre-flight for AI summary
      let summaryEnabled = data.options?.summaryEnabled ?? true;
      let summaryDisabledReason: string | undefined;

      if (summaryEnabled) {
        const hasByok = await this.userAiKeyService.hasKey(userId);
        if (!hasByok) {
          const hasCredits = await this.creditService.hasEnoughCredits(userId, 5);
          if (!hasCredits) {
            summaryEnabled = false;
            summaryDisabledReason = 'credit_insufficient';
          }
        }
      }

      const session = await this.meetingService.startSession(
        userId,
        data.canvasId,
        data.title,
        data.language,
        { ...data.options, summaryEnabled },
      );

      if (!session.options?.agendaMode) {
        await this.transcriptBufferService.initSession(session.id, data.options?.mindmapMode);
      }

      // Join meeting room for real-time broadcast
      await this.joinMeetingRoom(client, session.id, data.canvasId);

      this.server.to(this.getCanvasRoom(data.canvasId)).emit('meeting:started', { session });

      this.logger.log(
        `[ws] meeting:start: sessionId=${session.id} canvasId=${data.canvasId} userId=${userId}`,
      );
      return {
        success: true,
        session,
        ...(summaryDisabledReason ? { summaryDisabledReason } : {}),
      };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:start error: userId=${userId} canvasId=${data.canvasId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to start meeting';
      // #1090: Emit dedicated event so FE can show an error toast even if
      // the ACK handler is not wired — WS ACK and push event are complementary.
      client.emit(ServerEvents.MEETING_START_FAILED, {
        canvasId: data.canvasId,
        error: message,
      });
      return { success: false, error: message };
    }
  }

  /**
   * meeting:join — join the meeting room after starting via REST POST /meeting/start.
   *
   * FE flow: REST start → receive session.id → emit meeting:join → receive meeting:joined
   * This allows clients who used the REST path to receive real-time meeting:structured
   * and meeting:transcript broadcasts without re-starting the session.
   *
   * Client payload: { sessionId }
   * Server response: { success, error? }
   */
  @SubscribeMessage('meeting:join')
  async handleMeetingJoin(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { sessionId: string },
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    try {
      const session = await this.meetingService.getSession(data.sessionId);
      if (session.status !== MeetingStatus.ACTIVE && session.status !== MeetingStatus.PAUSED) {
        return { success: false, error: `Session is not active (status: ${session.status})` };
      }
      await this.syncService.checkCanvasAccess(session.canvasId, userId);

      await this.joinMeetingRoom(client, data.sessionId, session.canvasId);
      this.logger.log(`[ws] meeting:join: sessionId=${data.sessionId} userId=${userId}`);
      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:join error: userId=${userId} sessionId=${data.sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to join meeting room';
      return { success: false, error: message };
    }
  }

  /**
   * meeting:audio-stream — receive a live audio chunk from client and enqueue STT.
   *
   * Expected payload:
   * {
   *   sessionId: string,
   *   audio: string (base64 / data-url),
   *   mimeType?: string,
   *   chunkSeq?: number,
   *   clientCapturedAt?: number,
   *   clientDurationMs?: number,
   *   providerHint?: string,
   *   chunkHash?: string,
   *   retransmit?: boolean,
   *   language?: string // Fallback if the session has no saved language.
   * }
   */
  @SubscribeMessage('meeting:audio-stream')
  async handleMeetingAudioStream(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: unknown,
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    const parsed = this.parseMeetingAudioStreamPayload(data);
    if (!parsed) {
      return { success: false, error: 'Invalid payload' };
    }

    if (this.traceMeetingAudioStream) {
      this.logger.warn(
        `[ws] meeting:audio-stream parsed: socketId=${client.id} userId=${userId} sessionId=${parsed.sessionId} ` +
          `chunkSeq=${parsed.chunkSeq ?? 'na'} retransmit=${parsed.retransmit ?? false}`,
      );
    }

    const audioBuffer = this.toMeetingAudioBuffer(parsed.audio);
    if (!audioBuffer) {
      if (this.traceMeetingAudioStream) {
        this.logger.warn(
          `[ws] meeting:audio-stream invalid audio data: socketId=${client.id} userId=${userId} sessionId=${parsed.sessionId} audioLen=${parsed.audio.length}`,
        );
      }
      return { success: false, error: 'Invalid audio data' };
    }

    try {
      const session = await this.meetingDiagrams.requireSessionAccess(parsed.sessionId, userId);
      if (session.status === MeetingStatus.ENDED) {
        return { success: false, error: 'Meeting has already ended' };
      }
      const enqueueResult = await this.meetingAudioSttQueueService.enqueue({
        sessionId: parsed.sessionId,
        userId,
        language: session.language?.trim() || parsed.language?.trim() || 'ko',
        audioBuffer,
        audioMimeType: parsed.mimeType,
        meta: {
          ...(parsed.sourceId ? { sourceId: parsed.sourceId } : {}),
          microphoneOwnerName: client.data.user?.name,
          recordingSpeaker: parsed.recordingSpeaker,
          chunkSeq: parsed.chunkSeq,
          clientCapturedAt: parsed.clientCapturedAt,
          clientDurationMs: parsed.clientDurationMs,
          mimeType: parsed.mimeType,
          providerHint: parsed.providerHint,
          chunkHash: parsed.chunkHash,
          retransmit: parsed.retransmit,
        },
      });
      if (this.traceMeetingAudioStream) {
        this.logger.warn(
          `[ws] meeting:audio-stream enqueue result: socketId=${client.id} userId=${userId} sessionId=${parsed.sessionId} status=${enqueueResult.status} jobId=${enqueueResult.jobId} reason=${enqueueResult.reason ?? 'ok'} bytes=${audioBuffer.byteLength}`,
        );
      }
      return enqueueResult.status !== 'rejected' || enqueueResult.reason === 'duplicate_chunk'
        ? { success: true }
        : { success: false, error: enqueueResult.reason ?? 'Audio chunk was rejected' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to enqueue audio chunk';
      this.logger.error(
        `[ws] meeting:audio-stream enqueue failed: sessionId=${parsed.sessionId} userId=${userId} ${message}`,
      );

      if (error instanceof BadRequestException) {
        this.server.to(this.getMeetingRoom(parsed.sessionId)).emit(ServerEvents.MEETING_STT_FAILED, {
          sessionId: parsed.sessionId,
          event: ServerEvents.MEETING_STT_FAILED,
          reason: message,
        });
      }
      return { success: false, error: message };
    }
  }

  /**
   * meeting:pause — pause an active meeting session.
   *
   * Client payload: { sessionId }
   * Server broadcast (canvas room): meeting:paused → session
   */
  @SubscribeMessage('meeting:pause')
  async handleMeetingPause(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { sessionId: string },
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    try {
      const session = await this.meetingService.pauseSession(data.sessionId, userId);

      this.server.to(this.getMeetingRoom(data.sessionId)).emit('meeting:paused', { session });

      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:pause error: userId=${userId} sessionId=${data.sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to pause meeting';
      return { success: false, error: message };
    }
  }

  /**
   * meeting:resume — resume a paused meeting session.
   *
   * Client payload: { sessionId }
   * Server broadcast (meeting room): meeting:resumed → session
   */
  @SubscribeMessage('meeting:resume')
  async handleMeetingResume(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { sessionId: string },
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    try {
      const session = await this.meetingService.resumeSession(data.sessionId, userId);

      this.server.to(this.getMeetingRoom(data.sessionId)).emit('meeting:resumed', { session });

      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:resume error: userId=${userId} sessionId=${data.sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to resume meeting';
      return { success: false, error: message };
    }
  }

  /**
   * meeting:end — end a meeting session and leave the meeting room.
   *
   * Client payload: { sessionId }
   * Server broadcast (meeting room): meeting:ended → session
   */
  @SubscribeMessage('meeting:end')
  async handleMeetingEnd(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { sessionId: string },
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;

    try {
      const meetingRoom = this.getMeetingRoom(data.sessionId);

      // Provide a summary broadcast callback so MeetingService can push the
      // async AI summary result to all room participants when it completes.
      const onSummary = (
        summary: import('../entities/meeting-session.entity').MeetingSession['summary'],
      ): void => {
        this.server.to(meetingRoom).emit('meeting:summary', { sessionId: data.sessionId, summary });
      };

      // Resolve BYOK Anthropic key for AI summary (null → use system key)
      let byokApiKey: string | undefined;
      try {
        byokApiKey =
          (await this.userAiKeyService.getDecryptedKey(userId, 'anthropic')) ?? undefined;
      } catch {
        // BYOK lookup failure is non-fatal — fall back to system key
      }

      const session = await this.termination.end(
        data.sessionId,
        userId,
        onSummary,
        byokApiKey,
      );

      this.server.to(meetingRoom).emit('meeting:ended', { session });

      // Leave the meeting room after ending
      await this.leaveMeetingRoom(client, data.sessionId);

      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:end error: userId=${userId} sessionId=${data.sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      const message = error instanceof Error ? error.message : 'Failed to end meeting';
      return { success: false, error: message };
    }
  }

  /**
   * meeting:transcript — receive an STT segment, persist it, broadcast it,
   * and conditionally trigger the AI structuring pipeline.
   *
   * Save and broadcast the transcript, then hand ready work to MeetingDiagramService.
   * It commits the generated result through the same path used by REST.
   *
   * Client payload : { sessionId, transcript: AddTranscriptDto }
   * Server broadcast: meeting:transcript → saved transcript
   * Server broadcast: meeting:structured  → committed result metadata
  */
  @SubscribeMessage('meeting:transcript')
  async handleMeetingTranscript(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { sessionId: string; transcript: AddTranscriptDto; mindmapMode?: boolean },
  ): Promise<{ success: boolean; error?: string }> {
    const principal = this.getReadyPrincipal(client);
    if (!principal) return { success: false, error: 'Not authenticated' };
    const { userId } = principal;
    try {
      await this.termination.withTranscript(data.sessionId, async () => {
        const session = await this.meetingDiagrams.requireSessionAccess(data.sessionId, userId);
        const saved = await this.meetingService.addTranscript(data.sessionId, data.transcript);
        await this.publishSavedTranscript(saved, userId, session?.options?.agendaMode, data.mindmapMode);
      });
      return { success: true };
    } catch (error) {
      this.logger.error(
        `[ws] meeting:transcript error: userId=${userId} sessionId=${data.sessionId}`,
        error instanceof Error ? error.stack : String(error),
      );
      return { success: false, error: error instanceof Error ? error.message : 'Failed to save transcript' };
    }
  }

  @OnEvent('meeting.audio.transcript.committed', { suppressErrors: false })
  private async handleMeetingAudioTranscript(event: {
    userId: string;
    transcript: MeetingTranscript;
  }): Promise<void> {
    const session = await this.meetingService.getSession(event.transcript.sessionId);
    await this.publishSavedTranscript(event.transcript, event.userId, session?.options?.agendaMode);
  }

  private async publishSavedTranscript(
    transcript: MeetingTranscript,
    userId: string,
    agendaMode?: boolean,
    mindmapMode?: boolean,
  ): Promise<void> {
    const { sessionId } = transcript;
    this.server.to(this.getMeetingRoom(sessionId)).emit('meeting:transcript', { transcript });
    if (agendaMode) return;

    const ready = await this.transcriptBufferService.bufferForStructuring(
      sessionId, transcript.text, mindmapMode, transcript.id,
    );
    if (!ready) return;
    void this.meetingDiagrams.run(sessionId, userId, transcript.speakerColor ?? undefined, ready.mindmapMode)
      .catch(err => this.logger.error(`[ws] meeting:transcript structuring error: sessionId=${sessionId}`, err));
  }

  /**
   * Forward audio ingest / STT status events to meeting room.
   * Payload source: MeetingController emitAudioStatus() via EventEmitter2.
   */
  @OnEvent('meeting.audio.status')
  private handleMeetingAudioStatus(data: {
    sessionId: string;
    event: string;
    [key: string]: unknown;
  }): void {
    if (!data?.sessionId || !data?.event) return;
    this.server.to(this.getMeetingRoom(data.sessionId)).emit(data.event, data);
  }

  @OnEvent('meeting.diagram.event')
  handleMeetingDiagramEvent(data: {
    sessionId: string;
    event: string;
    payload: Record<string, unknown>;
  }): void {
    this.server?.to(this.getMeetingRoom(data.sessionId)).emit(data.event, {
      ...data.payload,
      sessionId: data.sessionId,
    });
  }

  // ============================================================================
  // Public API for external use
  // ============================================================================

  // ============================================================================
  // Permission Events — #1076
  // ============================================================================

  /**
   * Remove subscriptions to the revoked canvas and its meetings, including meeting-only sockets.
   */
  @OnEvent('canvas.permission.revoked')
  async handlePermissionRevoked(event: { canvasId: string; userId: string | null }): Promise<void> {
    const { canvasId, userId } = event;
    if (!userId) return;

    for (const socket of this.getCanvasAccessSockets(canvasId)) {
      if (socket.data.userId === userId) {
        await this.removeCanvasAccess(socket, canvasId, 'Access to this canvas has been revoked');
      }
    }
  }

  /**
   * #1076: When a canvas permission role changes, notify the user's active
   * sockets so the FE can re-check its access level without a full reconnect.
   */
  @OnEvent('canvas.permission.changed')
  handlePermissionChanged(event: {
    canvasId: string;
    userId: string | null;
    newRole: string;
  }): void {
    const { canvasId, userId, newRole } = event;
    if (!userId) return;

    const roomName = this.getCanvasRoom(canvasId);
    const room = this.getNamespace().adapter.rooms.get(roomName);
    if (!room) return;

    for (const socketId of room) {
      const socket = this.getNamespace().sockets.get(socketId) as AuthenticatedSocket | undefined;
      if (socket?.data?.userId === userId) {
        socket.emit(ServerEvents.PERMISSION_CHANGED, {
          canvasId,
          newRole,
        });
      }
    }
  }

  /**
   * #1033: HistoryService emits this event after a successful restore.
   * Broadcast the update to all clients in the canvas room.
   */
  @OnEvent('canvas.history.restored')
  handleHistoryRestored(event: {
    canvasId: string;
    userId: string;
    version: number;
    restoredFromVersion: number;
    timestamp: number;
  }): void {
    this.server.to(this.getCanvasRoom(event.canvasId)).emit(ServerEvents.CANVAS_UPDATED, {
      type: 'restore',
      userId: event.userId,
      version: event.version,
      restoredFromVersion: event.restoredFromVersion,
      timestamp: event.timestamp,
    });
  }

  /**
   * Broadcast a message to all clients in a canvas (for use by other services)
   */
  broadcastToCanvas(canvasId: string, event: string, data: unknown): void {
    this.server.to(this.getCanvasRoom(canvasId)).emit(event, data);
  }

  /**
   * Broadcast a message to all clients in a meeting room (for use by MeetingController)
   */
  broadcastToMeeting(sessionId: string, event: string, data: unknown): void {
    this.server.to(`meeting:${sessionId}`).emit(event, data);
  }

  /**
   * Get number of connected clients in a canvas
   */
  async getCanvasClientCount(canvasId: string): Promise<number> {
    const room = this.getNamespace().adapter.rooms.get(this.getCanvasRoom(canvasId));
    return room?.size || 0;
  }
}
