import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { ReferralController } from './referral.controller';
import { ReferralService } from './referral.service';
import { Referral } from '../../entities/referral.entity';
import { User } from '../../entities/user.entity';
import { CreditModule } from '../credit/credit.module';
import {
  REFERRAL_REPOSITORY,
  REFERRAL_USER_REPOSITORY,
  TypeOrmReferralRepository,
  TypeOrmReferralUserRepository,
} from './repositories';

/**
 * ReferralModule
 *
 * Manages the full referral lifecycle:
 * - Code generation (lazy, on first GET /referrals/me)
 * - Registration hook via user.registered event (emitted by AuthService)
 * - Bilateral credit grants via CreditService
 * - Stats and history APIs
 *
 * @remarks
 * AuthModule emits `user.registered` after every successful signup.
 * ReferralService listens to this event — no direct dependency from AuthModule
 * to ReferralModule is needed, avoiding circular imports.
 */
@Module({
  imports: [ConfigModule, TypeOrmModule.forFeature([Referral, User]), CreditModule],
  controllers: [ReferralController],
  providers: [
    ReferralService,
    { provide: REFERRAL_REPOSITORY, useClass: TypeOrmReferralRepository },
    { provide: REFERRAL_USER_REPOSITORY, useClass: TypeOrmReferralUserRepository },
  ],
  exports: [ReferralService],
})
export class ReferralModule {}
