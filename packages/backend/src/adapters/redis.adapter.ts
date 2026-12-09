/**
 * Redis WebSocket Adapter
 *
 * Enables multi-instance support for Socket.io using Redis Pub/Sub.
 * This allows WebSocket messages to be broadcast across multiple server instances.
 */

import { IoAdapter } from '@nestjs/platform-socket.io';
import { INestApplicationContext, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ServerOptions, Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis, { RedisOptions } from 'ioredis';

/**
 * #429: Redis WebSocket adapter with graceful degradation.
 *
 * On initial connection failure → falls back to in-memory adapter.
 * On runtime disconnect → ioredis retryStrategy handles reconnection
 * automatically. The adapter constructor remains attached; Socket.io
 * will resume broadcasting via Redis once the connection recovers.
 *
 * A background reconnection loop runs when the initial connect fails,
 * attempting to re-establish Redis and hot-swap the adapter without
 * requiring a server restart.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter> | null = null;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private serverRef: Server | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isRedisConnected = false;

  constructor(private app: INestApplicationContext) {
    super(app);
  }

  private getRedisOptions(): RedisOptions {
    const configService = this.app.get(ConfigService);
    return {
      host: configService.get<string>('redis.host', 'localhost'),
      port: configService.get<number>('redis.port', 6379),
      password: configService.get<string>('redis.password', '') || undefined,
      db: configService.get<number>('redis.db', 0),
      retryStrategy: (times: number): number => {
        const delay = Math.min(times * 100, 5000);
        this.logger.warn(`Redis reconnecting... attempt ${times}, next in ${delay}ms`);
        return delay;
      },
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
    };
  }

  /**
   * Connect to Redis. On failure, logs a warning and falls back to in-memory.
   * A background reconnection loop is started so Redis can be hot-swapped later.
   */
  async connectToRedis(): Promise<void> {
    try {
      const opts = this.getRedisOptions();
      this.pubClient = new Redis(opts);
      this.subClient = new Redis(opts);

      // Monitor runtime disconnections
      this.setupRuntimeMonitoring(this.pubClient, 'pub');
      this.setupRuntimeMonitoring(this.subClient, 'sub');

      await Promise.all([
        this.waitForReady(this.pubClient, 'pub'),
        this.waitForReady(this.subClient, 'sub'),
      ]);

      this.adapterConstructor = createAdapter(this.pubClient, this.subClient, {
        key: 'dsket-canvas',
        publishOnSpecificResponseChannel: true,
      });
      this.isRedisConnected = true;

      this.logger.log('Redis adapter connected successfully');
    } catch (error) {
      this.logger.warn(
        `Redis adapter initial connection failed — falling back to in-memory adapter. Error: ${error instanceof Error ? error.message : String(error)}`,
      );
      this.cleanupClients();
      // Start background reconnection
      this.scheduleReconnect();
    }
  }

  /**
   * Monitor runtime connection state changes and schedule reconnection
   * if both clients go down.
   */
  private setupRuntimeMonitoring(client: Redis, name: string): void {
    client.on('error', err => {
      this.logger.error(`Redis ${name} client error: ${err.message}`);
    });

    client.on('close', () => {
      if (this.isRedisConnected) {
        this.isRedisConnected = false;
        this.logger.warn(
          `Redis ${name} client disconnected — WebSocket falls back to in-memory until reconnected`,
        );
      }
    });

    client.on('ready', () => {
      if (!this.isRedisConnected) {
        this.isRedisConnected = true;
        this.logger.log(`Redis ${name} client reconnected`);
      }
    });
  }

  /**
   * Background reconnection loop: tries every 10s when Redis is down.
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;

    const RECONNECT_INTERVAL_MS = 10_000;
    this.reconnectTimer = setInterval(async () => {
      if (this.isRedisConnected) {
        if (this.reconnectTimer) clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        return;
      }

      this.logger.debug('Attempting Redis reconnection for WebSocket adapter...');
      try {
        this.cleanupClients();
        const opts = this.getRedisOptions();
        this.pubClient = new Redis(opts);
        this.subClient = new Redis(opts);

        this.setupRuntimeMonitoring(this.pubClient, 'pub');
        this.setupRuntimeMonitoring(this.subClient, 'sub');

        await Promise.all([
          this.waitForReady(this.pubClient, 'pub'),
          this.waitForReady(this.subClient, 'sub'),
        ]);

        this.adapterConstructor = createAdapter(this.pubClient, this.subClient, {
          key: 'dsket-canvas',
          publishOnSpecificResponseChannel: true,
        });
        this.isRedisConnected = true;

        // Hot-swap adapter on existing server
        if (this.serverRef) {
          this.serverRef.adapter(this.adapterConstructor);
          this.logger.log('Redis adapter hot-swapped on running Socket.io server');
        }

        if (this.reconnectTimer) clearInterval(this.reconnectTimer);
        this.reconnectTimer = null;
        this.logger.log('Redis adapter reconnected successfully');
      } catch {
        this.logger.debug('Redis reconnection attempt failed, will retry...');
        this.cleanupClients();
      }
    }, RECONNECT_INTERVAL_MS);
  }

  private waitForReady(client: Redis, name: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`Redis ${name} client connection timeout`));
      }, 10000);

      client.on('ready', () => {
        clearTimeout(timeout);
        this.logger.log(`Redis ${name} client ready`);
        resolve();
      });

      client.on('error', () => {
        // Error already handled by setupRuntimeMonitoring; just reject on timeout
      });
    });
  }

  createIOServer(port: number, options?: ServerOptions): Server {
    const corsOrigins = this.app
      .get(ConfigService)
      .get<string[]>('cors.origins', ['http://localhost:3001']);
    const frontendUrl = process.env.FRONTEND_URL || corsOrigins[0];

    const serverOptions: Partial<ServerOptions> = {
      ...options,
      cors: {
        origin: frontendUrl,
        methods: ['GET', 'POST'],
        credentials: true,
      },
      pingTimeout: 60000,
      pingInterval: 25000,
      upgradeTimeout: 30000,
      transports: ['websocket', 'polling'],
      allowUpgrades: true,
      perMessageDeflate: {
        threshold: 1024,
        zlibDeflateOptions: { chunkSize: 16 * 1024 },
        zlibInflateOptions: { windowBits: 15, memLevel: 8 },
      },
    };

    const server = super.createIOServer(port, serverOptions);
    this.serverRef = server;

    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
      this.logger.log('Redis adapter applied to Socket.io server');
    } else {
      this.logger.warn('Redis adapter not available, using default in-memory adapter');
    }

    return server;
  }

  async close(): Promise<void> {
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.cleanupClients();
    this.logger.log('Redis adapter connections closed');
  }

  private cleanupClients(): void {
    if (this.pubClient) {
      this.pubClient.disconnect();
      this.pubClient = null;
    }
    if (this.subClient) {
      this.subClient.disconnect();
      this.subClient = null;
    }
  }
}
