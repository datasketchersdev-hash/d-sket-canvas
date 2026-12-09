import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { AdminGuard } from '../../common/guards/admin.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CreateBetaCouponDto, RedeemBetaCouponDto, SubmitBetaSurveyDto } from './beta.dto';
import { BetaService } from './beta.service';

@Controller('beta')
@UseGuards(JwtAuthGuard)
export class BetaController {
  constructor(private readonly beta: BetaService) {}

  @Get('status')
  status(@CurrentUser('id') userId: string) {
    return this.beta.status(userId);
  }

  @Post('coupon/redeem')
  @HttpCode(200)
  redeem(@CurrentUser('id') userId: string, @Body() body: RedeemBetaCouponDto) {
    return this.beta.redeem(userId, body.code);
  }

  @Put('survey')
  survey(@CurrentUser('id') userId: string, @Body() body: SubmitBetaSurveyDto) {
    return this.beta.submitSurvey(userId, body.skipped, body.answers);
  }

  @Post('campaigns')
  @UseGuards(AdminGuard)
  createCoupon(@Body() body: CreateBetaCouponDto) {
    return this.beta.createCoupon(body);
  }

  @Patch('campaigns/:code/disable')
  @UseGuards(AdminGuard)
  @HttpCode(204)
  disableCoupon(@Param('code') code: string) {
    return this.beta.disableCoupon(code);
  }

  @Get('report')
  @UseGuards(AdminGuard)
  report() {
    return this.beta.report();
  }
}
