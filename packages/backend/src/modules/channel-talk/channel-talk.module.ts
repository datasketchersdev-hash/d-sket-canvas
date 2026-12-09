import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ChannelTalkController } from './channel-talk.controller';
import { ChannelTalkService } from './channel-talk.service';

@Module({
  imports: [ConfigModule],
  controllers: [ChannelTalkController],
  providers: [ChannelTalkService, ConfigService],
})
export class ChannelTalkModule {}
