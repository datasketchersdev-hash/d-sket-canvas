import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ChannelTalkEntityDto {
  @ApiProperty({ description: '메시지 ID', example: 'msg_abc123' })
  @IsString()
  id: string;

  @ApiProperty({ description: '채팅방 ID', example: 'chat_xyz456' })
  @IsString()
  chatId: string;

  @ApiProperty({ description: '메시지 본문', example: '환불 요청드립니다' })
  @IsString()
  text: string;

  @ApiProperty({ description: '메시지 생성 시각 (Unix ms)', example: 1709000000000 })
  createdAt: number;
}

class ChannelTalkUserDto {
  @ApiProperty({ description: 'Channel Talk 사용자 ID', example: 'user_abc' })
  @IsString()
  id: string;

  @ApiPropertyOptional({ description: '사용자 이름', example: '홍길동' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: '사용자 이메일', example: 'user@example.com' })
  @IsOptional()
  @IsString()
  email?: string;
}

class ChannelTalkRefersDto {
  @ApiPropertyOptional({ description: '메시지 발신 사용자 정보', type: ChannelTalkUserDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChannelTalkUserDto)
  user?: ChannelTalkUserDto;
}

export class ChannelTalkWebhookDto {
  @ApiProperty({
    description: 'Channel Talk 이벤트 타입',
    example: 'userMessage',
    enum: ['userMessage', 'followUpMessage'],
  })
  @IsString()
  type: string;

  @ApiProperty({ description: '이벤트 엔티티 (메시지 본문)', type: ChannelTalkEntityDto })
  @ValidateNested()
  @Type(() => ChannelTalkEntityDto)
  entity: ChannelTalkEntityDto;

  @ApiPropertyOptional({ description: '참조 정보 (발신 사용자 등)', type: ChannelTalkRefersDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ChannelTalkRefersDto)
  refers?: ChannelTalkRefersDto;
}
