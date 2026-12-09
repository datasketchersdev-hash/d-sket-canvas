import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  HttpStatus,
  HttpCode,
  Req,
  Headers,
  ParseUUIDPipe,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth, ApiParam } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { PaymentService } from './payment.service';
import { TossPaymentsService } from './tosspayments.service';
import {
  PaymentDto,
  InitiatePaymentDto,
  VerifyPaymentDto,
  RefundRequestDto,
  QueryPaymentsDto,
  PaymentListDto,
  BillingSummaryDto,
  PaymentInitiationResponse,
  PaymentVerificationResponse,
  TossPaymentWebhookDto,
  CreditPackageDto,
} from './dto';

const GENERAL_PAYMENT_WEBHOOK_EVENTS = new Set([
  'PAYMENT_STATUS_CHANGED',
  'DEPOSIT_CALLBACK',
  'CANCEL_STATUS_CHANGED',
]);

/**
 * PaymentController handles payment-related endpoints
 */
@ApiTags('Payments')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('payments')
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly tossPaymentsService: TossPaymentsService,
  ) {}

  /**
   * Get available credit packages
   */
  @Get('credit-packages')
  @ApiOperation({
    summary: 'Get credit packages',
    description: 'Get available credit packages for purchase',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Credit packages retrieved successfully',
    type: [CreditPackageDto],
  })
  getCreditPackages(): CreditPackageDto[] {
    return this.paymentService.getCreditPackages();
  }

  /**
   * Get TossPayments client key
   */
  @Get('client-key')
  @ApiOperation({
    summary: 'Get client key',
    description: 'Get TossPayments client key for frontend integration',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Client key retrieved successfully',
    schema: { type: 'object', properties: { clientKey: { type: 'string' } } },
  })
  getClientKey(): { clientKey: string } {
    return { clientKey: this.paymentService.getClientKey() };
  }

  /**
   * Initiate a payment
   */
  @Post('initiate')
  @ApiOperation({
    summary: 'Initiate payment',
    description: 'Initiate a payment and get checkout URL',
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'Payment initiated successfully',
    type: PaymentInitiationResponse,
  })
  async initiatePayment(
    @CurrentUser() user: User,
    @Body() dto: InitiatePaymentDto,
    @Req() req: Request,
  ): Promise<PaymentInitiationResponse> {
    const ipAddress = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    return this.paymentService.initiatePayment(user.id, dto, ipAddress, userAgent);
  }

  /**
   * Verify payment after redirect
   */
  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Verify payment',
    description: 'Verify and complete payment after TossPayments redirect',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment verified successfully',
    type: PaymentVerificationResponse,
  })
  async verifyPayment(
    @CurrentUser() user: User,
    @Body() dto: VerifyPaymentDto,
  ): Promise<PaymentVerificationResponse> {
    // #423: Only the payment owner can verify their own payment
    return this.paymentService.verifyPayment(dto, user.id);
  }

  /**
   * Request a refund
   */
  @Post('refund')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Request refund',
    description: 'Request a refund for a completed payment',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Refund processed successfully',
    type: PaymentDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Payment not found',
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Refund not allowed',
  })
  async refundPayment(
    @CurrentUser() user: User,
    @Body() dto: RefundRequestDto,
  ): Promise<PaymentDto> {
    return this.paymentService.refundPayment(user.id, dto, false);
  }

  /**
   * Cancel the current user's active pending payment
   */
  @Post('cancel-pending')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel pending payment',
    description: "Cancel the current user's active pending payment to allow a new one",
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Pending payment canceled',
    schema: {
      type: 'object',
      properties: {
        canceled: { type: 'boolean' },
        paymentId: { type: 'string' },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'No pending payment found',
  })
  async cancelPendingPayment(
    @CurrentUser() user: User,
  ): Promise<{ canceled: boolean; paymentId: string }> {
    return this.paymentService.cancelPendingPayment(user.id);
  }

  /**
   * Get billing summary
   */
  @Get('billing-summary')
  @ApiOperation({
    summary: 'Get billing summary',
    description: 'Get billing summary including total spent and upcoming charges',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Billing summary retrieved successfully',
    type: BillingSummaryDto,
  })
  async getBillingSummary(@CurrentUser() user: User): Promise<BillingSummaryDto> {
    return this.paymentService.getBillingSummary(user.id);
  }

  /**
   * List user's payments
   */
  @Get()
  @ApiOperation({
    summary: 'List payments',
    description: 'Get payment history for the current user',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payments retrieved successfully',
    type: PaymentListDto,
  })
  async listPayments(
    @CurrentUser() user: User,
    @Query() query: QueryPaymentsDto,
  ): Promise<PaymentListDto> {
    return this.paymentService.listPayments(user.id, query);
  }

  /**
   * Get payment details
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Get payment',
    description: 'Get details of a specific payment',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Payment retrieved successfully',
    type: PaymentDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Payment not found',
  })
  async getPayment(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<PaymentDto> {
    return this.paymentService.getPayment(user.id, id);
  }

  /**
   * TossPayments webhook endpoint
   */
  @Post('webhook/tosspayments')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'TossPayments webhook',
    description: 'Handle TossPayments webhook events',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Webhook processed',
  })
  async handleWebhook(
    @Body() dto: TossPaymentWebhookDto,
    @Headers('tosspayments-webhook-signature') signature: string | undefined,
    @Headers('tosspayments-webhook-transmission-time') transmissionTime: string | undefined,
    @Req() req: Request,
  ): Promise<{ success: boolean }> {
    if (GENERAL_PAYMENT_WEBHOOK_EVENTS.has(dto.eventType)) {
      const paymentKey = typeof dto.data?.paymentKey === 'string' ? dto.data.paymentKey : undefined;
      if (!paymentKey) {
        throw new BadRequestException('paymentKey is required for TossPayments payment webhook');
      }

      const verifiedPayment = await this.tossPaymentsService.getPayment(paymentKey);
      await this.paymentService.handleWebhook(dto.eventType, {
        ...dto.data,
        ...verifiedPayment,
      });
      return { success: true };
    }

    const rawBodyBuffer = (req as Request & { rawBody?: Buffer }).rawBody;
    if (!rawBodyBuffer) {
      throw new BadRequestException('Raw body is required for webhook signature verification');
    }
    const rawBody = rawBodyBuffer.toString('utf-8');
    if (
      !this.tossPaymentsService.validateWebhookSignature(
        rawBody,
        transmissionTime ?? '',
        signature ?? '',
      )
    ) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
    await this.paymentService.handleWebhook(dto.eventType, dto.data);
    return { success: true };
  }
}
