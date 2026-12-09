import { Controller, Get, Query, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { ReferralService } from './referral.service';
import { ReferralStatsDto, ReferralHistoryDto, ReferralHistoryQueryDto } from './dto';

// #715: Explicit class-level guard
@ApiTags('Referrals')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('referrals')
export class ReferralController {
  constructor(private readonly referralService: ReferralService) {}

  /**
   * Get the current user's referral code and stats
   */
  @Get('me')
  @ApiOperation({
    summary: 'Get referral stats',
    description: "Get the current user's referral code, shareable link, and credit stats",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Referral stats retrieved successfully',
    type: ReferralStatsDto,
  })
  async getReferralStats(@CurrentUser() user: User): Promise<ReferralStatsDto> {
    return this.referralService.getReferralStats(user.id);
  }

  /**
   * Get paginated referral history
   */
  @Get('history')
  @ApiOperation({
    summary: 'Get referral history',
    description: 'Get a paginated list of users the current user has referred',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Referral history retrieved successfully',
    type: ReferralHistoryDto,
  })
  async getReferralHistory(
    @CurrentUser() user: User,
    @Query() query: ReferralHistoryQueryDto,
  ): Promise<ReferralHistoryDto> {
    return this.referralService.getReferralHistory(user.id, query);
  }
}
