import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min, Max } from 'class-validator';

/**
 * Response DTO for referral stats + code
 */
export class ReferralStatsDto {
  @ApiProperty({ description: "User's unique referral code" })
  referralCode: string;

  @ApiProperty({ description: 'Shareable signup link' })
  referralLink: string;

  @ApiProperty({ description: 'Total number of successful referrals' })
  totalReferrals: number;

  @ApiProperty({ description: 'Total credits earned from referrals' })
  totalCreditsEarned: number;

  @ApiProperty({ description: 'Referrals awaiting credit grant' })
  pendingReferrals: number;
}

/**
 * Single referral record in history
 */
export class ReferralHistoryItemDto {
  @ApiProperty({ description: 'Referral record ID' })
  id: string;

  @ApiProperty({ description: "Referee's display name" })
  refereeName: string;

  @ApiProperty({ description: 'Credits earned for this referral' })
  referrerCredits: number;

  @ApiProperty({ description: 'Whether credits have been granted' })
  credited: boolean;

  @ApiProperty({ description: 'When the referral was created' })
  createdAt: Date;
}

/**
 * Paginated referral history
 */
export class ReferralHistoryDto {
  @ApiProperty({ type: [ReferralHistoryItemDto] })
  items: ReferralHistoryItemDto[];

  @ApiProperty()
  total: number;

  @ApiProperty()
  page: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  totalPages: number;
}

/**
 * Pagination query for referral history
 */
export class ReferralHistoryQueryDto {
  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Items per page', default: 20 })
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}
