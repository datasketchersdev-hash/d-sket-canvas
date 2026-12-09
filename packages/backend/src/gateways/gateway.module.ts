/**
 * Gateway Module
 *
 * Provides WebSocket gateway functionality for real-time canvas collaboration.
 * Includes:
 * - CanvasGateway for WebSocket connections
 * - SyncService for canvas state synchronization
 * - OTService for operational transformation
 * - SessionService for session management
 * - History event handlers for undo/redo/restore
 * - MeetingModule (imported) — provides MeetingService, StructuringService,
 *   TranscriptBufferService, MeetingStructuringPipelineService etc.
 * - CreditService for credit deduction
 *
 * Note: MeetingService and related services are provided via MeetingModule import
 * (not as direct providers) to avoid duplicate instantiation.
 *
 * Note: HistoryService now emits 'canvas.history.restored' via EventEmitter2.
 * CanvasGateway handles broadcast via @OnEvent — no setBroadcaster() needed.
 * setHistoryService() wiring is kept for undo/redo/restore WS handler calls.
 */

import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';

import { CanvasGateway } from './canvas.gateway';
import { SyncService } from '../services/sync.service';
import { OTService } from '../services/ot.service';
import { SessionService } from '../services/session.service';

import { Canvas } from '../entities/canvas.entity';
import { CanvasHistory } from '../entities/canvas-history.entity';
import { CreditTransaction } from '../entities/credit-transaction.entity';
import { User } from '../entities/user.entity';
import { Subscription } from '../entities/subscription.entity';
import { CanvasService } from '../modules/canvas/canvas.service';
import { HistoryService } from '../modules/canvas/history.service';
import { CreditModule } from '../modules/credit/credit.module';
import { AiModule } from '../modules/ai/ai.module';
import { OgImageModule } from '../modules/og-image/og-image.module';
import { MeetingModule } from '../modules/meeting/meeting.module';

@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([Canvas, CanvasHistory, CreditTransaction, User, Subscription]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn: configService.get<string>('jwt.expiresIn', '15m'),
        },
      }),
    }),
    AiModule,
    OgImageModule,
    MeetingModule,
    CreditModule,
  ],
  providers: [
    CanvasGateway,
    SyncService,
    OTService,
    SessionService,
  ],
  exports: [
    CanvasGateway,
    SyncService,
    SessionService,
    OTService,
    MeetingModule, // re-export MeetingModule so consumers can use MeetingService etc.
  ],
})
export class GatewayModule implements OnModuleInit {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly canvasGateway: CanvasGateway,
  ) {}

  onModuleInit(): void {
    try {
      this.canvasGateway.setCanvasService(this.moduleRef.get(CanvasService, { strict: false }));
      const historyService = this.moduleRef.get(HistoryService, { strict: false });
      if (historyService) {
        this.canvasGateway.setHistoryService(historyService);
      }
    } catch (_error) {
      // HistoryService may not be available during initial load
    }
  }
}
