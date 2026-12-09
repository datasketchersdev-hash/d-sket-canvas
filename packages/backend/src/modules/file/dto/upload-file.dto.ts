import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, IsOptional, IsString, MaxLength, Matches } from 'class-validator';
import { Transform } from 'class-transformer';
import * as path from 'path';

/**
 * DTO for file upload request
 */
export class UploadFileDto {
  @ApiPropertyOptional({
    description: 'Canvas ID to associate the file with',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsOptional()
  @IsUUID()
  canvasId?: string;

  @ApiPropertyOptional({
    description: 'Custom filename (optional, uses original if not provided)',
    example: 'my-image.png',
    maxLength: 255,
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  // #327: Strip directory components (path traversal protection)
  @Transform(({ value }) => {
    if (value == null) return value;
    // Remove null bytes, then strip any leading path components
    const sanitized = path.basename(String(value).replace(/\x00/g, ''));
    return sanitized;
  })
  // Reject filenames that still contain path separators or dangerous characters
  @Matches(/^[^/\\]+$/, { message: 'Filename must not contain path separators' })
  filename?: string;
}

/**
 * DTO for creating thumbnail
 */
export class CreateThumbnailDto {
  @ApiProperty({
    description: 'File ID to create thumbnail for',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  fileId: string;
}

/**
 * Query parameters for listing files
 */
export class ListFilesQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by canvas ID',
  })
  @IsOptional()
  @IsUUID()
  canvasId?: string;

  @ApiPropertyOptional({
    description: 'Filter by file type',
    enum: ['image', 'video', 'audio', 'document', 'other'],
  })
  @IsOptional()
  @IsString()
  type?: string;

  @ApiPropertyOptional({
    description: 'Filter by MIME type',
    example: 'image/png',
  })
  @IsOptional()
  @IsString()
  mimeType?: string;

  @ApiPropertyOptional({
    description: 'Page number (1-based)',
    default: 1,
  })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({
    description: 'Items per page',
    default: 20,
  })
  @IsOptional()
  limit?: number;
}
