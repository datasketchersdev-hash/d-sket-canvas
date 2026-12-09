import { Controller, Get, Query, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiExtraModels } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CreditService } from './credit.service';
import {
  CreditBalanceDto,
  TransactionQueryDto,
  TransactionListDto,
  UsageQueryDto,
  UsageStatsDto,
  UsagePeriod,
} from './dto';
import { DiagramType } from '../ai/dto';

/**
 * Credit Controller
 *
 * Handles credit balance, transaction history, and usage statistics endpoints.
 * All routes require JWT authentication.
 */
// #715: Explicit class-level guard
@ApiTags('Credits')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('credits')
@ApiExtraModels(CreditBalanceDto, TransactionListDto, UsageStatsDto)
export class CreditController {
  constructor(private readonly creditService: CreditService) {}

  /**
   * Get current credit balance
   */
  @Get('balance')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get current credit balance',
    description:
      "Returns the authenticated user's current credit balance with tier information and usage summary.",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Credit balance information',
    type: CreditBalanceDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getBalance(@CurrentUser('id') userId: string): Promise<CreditBalanceDto> {
    const balance = await this.creditService.getBalance(userId);
    const tierInfo = await this.creditService.getTierInfo(userId);

    // Determine if balance is low
    const isLowBalance = balance <= tierInfo.lowBalanceThreshold;

    return {
      userId,
      balance,
      summary: {
        total: balance,
        fromSubscription: tierInfo.monthlyLimit,
        purchased: 0, // Would need to track separately in production
        bonus: 0, // Would need to track separately in production
      },
      tier: {
        name: tierInfo.name,
        monthlyLimit: tierInfo.monthlyLimit,
        usedThisMonth: tierInfo.usedThisMonth,
        remainingThisMonth: tierInfo.remainingThisMonth,
        nextTier: tierInfo.name === 'free' ? 'pro' : undefined,
      },
      isLowBalance,
      lowBalanceThreshold: tierInfo.lowBalanceThreshold,
      expiringCredits: undefined,
      expirationDate: undefined,
      lastUpdated: new Date(),
    };
  }

  /**
   * Get credit transaction history
   */
  @Get('transactions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get credit transaction history',
    description:
      'Returns a paginated list of credit transactions for the authenticated user. Supports filtering by type and date range.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Transaction list',
    type: TransactionListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getTransactions(
    @CurrentUser('id') userId: string,
    @Query() query: TransactionQueryDto,
  ): Promise<TransactionListDto> {
    const result = await this.creditService.getTransactions(userId, query);

    // Calculate summary
    let totalAdded = 0;
    let totalDeducted = 0;

    for (const transaction of result.items) {
      if (transaction.amount > 0) {
        totalAdded += transaction.amount;
      } else {
        totalDeducted += Math.abs(transaction.amount);
      }
    }

    return {
      transactions: result.items,
      meta: {
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        hasNext: result.page < result.totalPages,
        hasPrevious: result.page > 1,
      },
      summary: {
        totalAdded,
        totalDeducted,
        netChange: totalAdded - totalDeducted,
        transactionCount: result.total,
      },
    };
  }

  /**
   * Get credit usage statistics
   */
  @Get('usage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get credit usage statistics',
    description:
      'Returns usage statistics for the authenticated user over a specified period (day, week, or month).',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Usage statistics',
    type: UsageStatsDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async getUsage(
    @CurrentUser('id') userId: string,
    @Query() query: UsageQueryDto,
  ): Promise<UsageStatsDto> {
    const period = query.period || UsagePeriod.MONTH;
    const stats = await this.creditService.getUsageStats(userId, period);

    // Calculate period dates
    const now = new Date();
    let periodStart: Date;
    const periodEnd: Date = now;

    switch (period) {
      case UsagePeriod.DAY:
        periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      case UsagePeriod.WEEK:
        const dayOfWeek = now.getDay();
        periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek);
        break;
      case UsagePeriod.MONTH:
      default:
        periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
        break;
    }

    // Calculate success rate
    const successRate =
      stats.totalGenerations > 0
        ? (stats.successfulGenerations / stats.totalGenerations) * 100
        : 100;

    // Calculate average credits per generation
    const averageCreditsPerGeneration =
      stats.totalGenerations > 0 ? stats.totalCreditsUsed / stats.totalGenerations : 0;

    // Calculate average generation time (mock data - would come from real stats)
    const averageGenerationTimeSeconds = 25.5;

    // Calculate total percentage for diagram types
    const totalUsage = stats.byDiagramType.reduce((sum, d) => sum + d.count, 0);

    // Mock trend data (would compare with previous period in production)
    const trend = {
      currentPeriod: stats.totalCreditsUsed,
      previousPeriod: Math.floor(stats.totalCreditsUsed * 0.8), // Mock 20% increase
      percentageChange: 25,
      trend: 'up' as const,
    };

    return {
      userId,
      period,
      periodStart,
      periodEnd,
      overview: {
        totalCreditsUsed: stats.totalCreditsUsed,
        totalGenerations: stats.totalGenerations,
        successfulGenerations: stats.successfulGenerations,
        failedGenerations: stats.failedGenerations,
        successRate,
        averageCreditsPerGeneration,
        averageGenerationTimeSeconds,
      },
      byDiagramType: stats.byDiagramType.map(d => ({
        diagramType: this.resolveDiagramType(d.diagramType),
        count: d.count,
        creditsUsed: d.creditsUsed,
        percentage: totalUsage > 0 ? (d.count / totalUsage) * 100 : 0,
      })),
      dailyUsage: stats.dailyUsage,
      trend,
      mostUsedTemplates: [], // Would come from real data
      generatedAt: new Date(),
    };
  }

  private resolveDiagramType(value: string): DiagramType {
    return Object.values(DiagramType).includes(value as DiagramType)
      ? (value as DiagramType)
      : DiagramType.CUSTOM;
  }
}
