import { Module } from '@nestjs/common';
import { AdminGuard } from '../../common/guards/admin.guard';
import { BetaAudioDurationService } from './beta-audio-duration.service';
import { BetaController } from './beta.controller';
import { BetaService } from './beta.service';

@Module({
  controllers: [BetaController],
  providers: [BetaService, BetaAudioDurationService, AdminGuard],
  exports: [BetaService, BetaAudioDurationService],
})
export class BetaModule {}
