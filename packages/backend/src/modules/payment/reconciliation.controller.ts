import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { ReconciliationService } from './reconciliation.service';
import { ReconciliationQueryDto } from './dto/reconciliation-query.dto';
import { AdjustCreditDto } from './dto/adjust-credit.dto';
import {
  ReconciliationReport,
  UserReconciliationDetail,
  AdjustCreditResult,
} from './reconciliation.service';

/**
 * ReconciliationController — 관리자용 결제/크레딧 정합성 검증 API (#422)
 *
 * 모든 엔드포인트는 JwtAuthGuard + AdminGuard 이중 보호.
 * 스로틀러를 전체 스킵하여 관리자 배치 조회 시 차단되지 않도록 함.
 */
@ApiTags('Admin - Reconciliation')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, AdminGuard)
@SkipThrottle({ global: true, auth: true, ai: true, webhook: true })
@Controller('admin/reconciliation')
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  /**
   * GET /api/v1/admin/reconciliation
   *
   * 기간 내 결제 기록(Payment) vs 크레딧 잔액(Credit) 전체 비교.
   */
  @Get()
  @ApiOperation({
    summary: '결제/크레딧 정합성 보고서',
    description:
      '기간 내 완료된 credit_purchase 결제 기록과 실제 크레딧 잔액을 비교하여 ' +
      '불일치 항목과 전체 요약을 반환합니다.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Reconciliation report',
  })
  async getReport(@Query() query: ReconciliationQueryDto): Promise<ReconciliationReport> {
    return this.reconciliationService.getReconciliationReport(query);
  }

  /**
   * GET /api/v1/admin/reconciliation/user/:userId
   *
   * 특정 유저의 결제 이력 + 크레딧 트랜잭션 + 현재 잔액 상세 조회.
   */
  @Get('user/:userId')
  @ApiOperation({
    summary: '유저 결제/크레딧 상세 내역',
    description: '특정 유저의 결제 이력, 크레딧 부여 이력, 현재 잔액을 모두 반환합니다.',
  })
  @ApiParam({ name: 'userId', type: String, format: 'uuid', description: '유저 UUID' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'User reconciliation detail',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User not found',
  })
  async getUserDetail(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<UserReconciliationDetail> {
    return this.reconciliationService.getUserReconciliationDetail(userId);
  }

  /**
   * POST /api/v1/admin/reconciliation/adjust
   *
   * 관리자 수동 크레딧 조정. amount 양수=추가, 음수=차감.
   */
  @Post('adjust')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: '수동 크레딧 조정',
    description:
      '관리자가 특정 유저의 크레딧을 수동으로 조정합니다. ' +
      'amount 양수=크레딧 추가, 음수=크레딧 차감. 감사 로그가 자동 기록됩니다.',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Credit adjustment result',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid amount or insufficient balance',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'User credit record not found',
  })
  async adjustCredit(@Body() dto: AdjustCreditDto): Promise<AdjustCreditResult> {
    return this.reconciliationService.adjustCredit(dto);
  }
}
