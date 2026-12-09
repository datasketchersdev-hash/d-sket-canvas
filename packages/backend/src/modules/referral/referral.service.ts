import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isDuplicateKeyError } from '../../common/errors';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { Referral } from '../../entities/referral.entity';
import { User } from '../../entities/user.entity';
import { CreditService } from '../credit/credit.service';
import {
  ReferralStatsDto,
  ReferralHistoryDto,
  ReferralHistoryItemDto,
  ReferralHistoryQueryDto,
} from './dto';
import {
  REFERRAL_REPOSITORY,
  REFERRAL_USER_REPOSITORY,
  IReferralRepository,
  IReferralUserRepository,
} from './repositories';

/** Credits granted to the referrer when a new user signs up with their code */
const REFERRER_BONUS = 50;
/** Credits granted to the new user (referee) at signup */
const REFEREE_BONUS = 50;

/**
 * ReferralService
 *
 * Manages the referral lifecycle:
 * 1. Generates / returns a user's unique referral code (lazy, on first GET).
 * 2. Processes referrals at registration time via `user.registered` event.
 * 3. Grants bonus credits to both parties atomically.
 * 4. Exposes stats and history endpoints.
 *
 * Duplicate prevention:
 * - `referrals.referee_id` has a UNIQUE constraint → second insert fails.
 * - `users.referred_by` tracks the code used to prevent re-use attempts.
 * - Self-referral is rejected in processReferral().
 */
@Injectable()
export class ReferralService {
  private readonly logger = new Logger(ReferralService.name);

  constructor(
    @Inject(REFERRAL_REPOSITORY)
    private readonly referralRepository: IReferralRepository,
    @Inject(REFERRAL_USER_REPOSITORY)
    private readonly userRepository: IReferralUserRepository,
    private readonly creditService: CreditService,
    private readonly configService: ConfigService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------------------
  // Event listener — called after every new user registration
  // ---------------------------------------------------------------------------

  /**
   * Listens for `user.registered` events emitted by AuthService.
   * Processes the referral code if present; failures are logged and swallowed
   * so they never break the registration response.
   */
  @OnEvent('user.registered')
  async handleUserRegistered(payload: {
    userId: string;
    referralCode: string | null;
  }): Promise<void> {
    if (!payload.referralCode) return;

    try {
      await this.processReferral(payload.userId, payload.referralCode);
    } catch (error) {
      this.logger.warn(
        `Referral processing failed for user ${payload.userId}: ` +
          `${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Core referral logic
  // ---------------------------------------------------------------------------

  /**
   * Process a referral at signup time.
   *
   * Steps:
   * 1. Normalize code to uppercase.
   * 2. Find the referrer by referral code.
   * 3. Guard: referrer must exist, referee must not equal referrer.
   * 4. Guard: referee must not have already been referred.
   * 5. Insert Referral record (DB UNIQUE on referee_id prevents race conditions).
   * 6. Grant bonus credits to both parties.
   * 7. Mark credited=true and record referredBy on referee user.
   */
  async processReferral(refereeId: string, rawCode: string): Promise<void> {
    const code = rawCode.toUpperCase().trim();

    // Find referrer
    const referrer = await this.userRepository.findOne({
      where: { referralCode: code },
    });

    if (!referrer) {
      this.logger.warn(`Referral code not found: ${code} (referee: ${refereeId})`);
      return;
    }

    if (referrer.id === refereeId) {
      this.logger.warn(`Self-referral blocked for user ${refereeId}`);
      return;
    }

    // Check if referee was already referred (belt-and-suspenders beyond UNIQUE)
    const referee = await this.userRepository.findOne({ where: { id: refereeId } });
    if (referee?.referredBy) {
      this.logger.warn(
        `User ${refereeId} already has a referral record (referredBy=${referee.referredBy})`,
      );
      return;
    }

    // #532: credited 플래그 설정과 크레딧 부여를 단일 트랜잭션으로 묶어
    // 부분 성공(크레딧만 지급되고 credited=false 유지) 상태를 방지한다.
    // UNIQUE(referee_id) constraint가 최초 중복 삽입을 차단하고,
    // pessimistic_write lock으로 동시 처리를 직렬화한다.
    try {
      await this.dataSource.transaction(async manager => {
        // pessimistic_write: 동시 이벤트 핸들러가 같은 referee를 처리하지 못하도록 직렬화
        const existingReferral = await manager
          .getRepository(Referral)
          .createQueryBuilder('referral')
          .setLock('pessimistic_write')
          .where('referral.refereeId = :refereeId', { refereeId })
          .getOne();

        if (existingReferral) {
          this.logger.warn(`Referral already processed for referee ${refereeId}`);
          return;
        }

        // Insert referral record with credited=false
        const referral = manager.getRepository(Referral).create({
          referrerId: referrer.id,
          refereeId,
          referralCode: code,
          referrerCredits: REFERRER_BONUS,
          refereeCredits: REFEREE_BONUS,
          credited: false,
        });
        await manager.save(Referral, referral);

        // Grant credits to both parties (creditService uses its own internal transaction)
        await this.creditService.grantBonusCredits(
          referrer.id,
          REFERRER_BONUS,
          `레퍼럴 보너스: ${referee?.name ?? refereeId} 가입`,
        );
        await this.creditService.grantBonusCredits(refereeId, REFEREE_BONUS, `레퍼럴 가입 보너스`);

        // Mark credited and record referredBy atomically within the same transaction
        await manager.update(Referral, referral.id, { credited: true });
        await manager.update(User, refereeId, { referredBy: code });
      });
    } catch (error) {
      // #533: UNIQUE constraint violation (23505) = concurrent insert race — already processed.
      // Silent return is correct here: duplicate referral should not fail signup flow.
      if (isDuplicateKeyError(error)) {
        this.logger.warn(
          `Referral already processed for referee ${refereeId} (concurrent insert race)`,
        );
        return;
      }
      throw error;
    }

    this.logger.log(
      `Referral credited — referrer=${referrer.id} (+${REFERRER_BONUS}cr), ` +
        `referee=${refereeId} (+${REFEREE_BONUS}cr), code=${code}`,
    );
  }

  // ---------------------------------------------------------------------------
  // Code management
  // ---------------------------------------------------------------------------

  /**
   * Return the user's referral code, generating and persisting one if it doesn't
   * exist yet. Retries up to 5 times on collision (astronomically unlikely with 8
   * hex chars = 4 billion combinations).
   */
  async getOrCreateReferralCode(userId: string): Promise<string> {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException(`User not found: ${userId}`);

    if (user.referralCode) return user.referralCode;

    let code: string | null = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = crypto.randomBytes(4).toString('hex').toUpperCase();
      const exists = await this.userRepository.findOne({ where: { referralCode: candidate } });
      if (!exists) {
        code = candidate;
        break;
      }
    }

    if (!code) {
      // Extremely unlikely — fall back to 6-byte (12-char) code
      code = crypto.randomBytes(6).toString('hex').toUpperCase();
    }

    await this.userRepository.update(userId, { referralCode: code });
    return code;
  }

  // ---------------------------------------------------------------------------
  // Query methods
  // ---------------------------------------------------------------------------

  /**
   * Get referral stats + code for the current user.
   */
  async getReferralStats(userId: string): Promise<ReferralStatsDto> {
    const referralCode = await this.getOrCreateReferralCode(userId);

    const referrals = await this.referralRepository.findAll({
      where: { referrerId: userId },
    });

    const credited = referrals.filter(r => r.credited);
    const totalCreditsEarned = credited.reduce((sum, r) => sum + r.referrerCredits, 0);
    const pendingReferrals = referrals.length - credited.length;

    const baseUrl = this.configService.get<string>('app.frontendUrl', '');
    const referralLink = `${baseUrl}/signup?ref=${referralCode}`;

    return {
      referralCode,
      referralLink,
      totalReferrals: referrals.length,
      totalCreditsEarned,
      pendingReferrals,
    };
  }

  /**
   * Get paginated referral history for the current user.
   */
  async getReferralHistory(
    userId: string,
    query: ReferralHistoryQueryDto,
  ): Promise<ReferralHistoryDto> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const skip = (page - 1) * limit;

    const [referrals, total] = await this.referralRepository.findAndCount({
      where: { referrerId: userId },
      relations: ['referee'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    const items: ReferralHistoryItemDto[] = referrals.map(r => ({
      id: r.id,
      refereeName: r.referee?.name ?? '—',
      referrerCredits: r.referrerCredits,
      credited: r.credited,
      createdAt: r.createdAt,
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
