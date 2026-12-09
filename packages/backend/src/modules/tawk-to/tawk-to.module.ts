import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TawkToController } from './tawk-to.controller';
import { TawkToService } from './tawk-to.service';

@Module({
  imports: [ConfigModule],
  controllers: [TawkToController],
  providers: [TawkToService, ConfigService],
})
export class TawkToModule {}
