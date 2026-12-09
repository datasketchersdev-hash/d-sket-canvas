import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SupportController } from './support.controller';
import { SupportService } from './support.service';

@Module({
  imports: [ConfigModule],
  controllers: [SupportController],
  providers: [SupportService, ConfigService],
})
export class SupportModule {}
