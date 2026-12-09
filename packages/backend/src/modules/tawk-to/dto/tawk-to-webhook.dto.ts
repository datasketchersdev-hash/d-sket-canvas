import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Tawk.to webhook payload DTOs
 *
 * Tawk.to sends webhooks for chat events. The main events we handle:
 * - chat:start — new chat session
 * - chat:end — chat session ended
 * - ticket:create — support ticket created
 * - chat:message — visitor or agent message (custom via JS API)
 *
 * For the generic webhook, Tawk.to sends `event` + `chatId` + `message` + `visitor`.
 * @see https://developer.tawk.to/webhooks/
 */

class TawkToVisitorDto {
  @ApiPropertyOptional({ description: 'Visitor name', example: '홍길동' })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Visitor email', example: 'user@example.com' })
  @IsOptional()
  @IsString()
  email?: string;

  @ApiPropertyOptional({ description: 'Visitor city' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ description: 'Visitor country' })
  @IsOptional()
  @IsString()
  country?: string;
}

class TawkToMessageDto {
  @ApiPropertyOptional({ description: 'Message text' })
  @IsOptional()
  @IsString()
  text?: string;

  @ApiPropertyOptional({ description: 'Sender type', enum: ['visitor', 'agent', 'system'] })
  @IsOptional()
  @IsString()
  sender?: { type: 'visitor' | 'agent' | 'system' };
}

class TawkToPropertyDto {
  @ApiPropertyOptional({ description: 'Property ID' })
  @IsOptional()
  @IsString()
  id?: string;

  @ApiPropertyOptional({ description: 'Property name' })
  @IsOptional()
  @IsString()
  name?: string;
}

export class TawkToWebhookDto {
  @ApiProperty({
    description: 'Tawk.to webhook event type',
    example: 'chat:start',
    enum: ['chat:start', 'chat:end', 'ticket:create'],
  })
  @IsString()
  event: string;

  @ApiPropertyOptional({ description: 'Chat ID' })
  @IsOptional()
  @IsString()
  chatId?: string;

  @ApiPropertyOptional({ description: 'Timestamp (ISO 8601)' })
  @IsOptional()
  @IsString()
  time?: string;

  @ApiPropertyOptional({ description: 'Chat message', type: TawkToMessageDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TawkToMessageDto)
  message?: TawkToMessageDto;

  @ApiPropertyOptional({ description: 'Visitor info', type: TawkToVisitorDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TawkToVisitorDto)
  visitor?: TawkToVisitorDto;

  @ApiPropertyOptional({ description: 'Property info', type: TawkToPropertyDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => TawkToPropertyDto)
  property?: TawkToPropertyDto;
}
