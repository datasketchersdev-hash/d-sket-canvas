import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MulterModule } from '@nestjs/platform-express';
import { ConfigModule } from '@nestjs/config';
import { FileController } from './file.controller';
import { FileService } from './file.service';
import { File } from '../../entities/file.entity';
import { Thumbnail } from '../../entities/thumbnail.entity';
import { StorageModule } from '../../common/storage/storage.module';
import { SubscriptionModule } from '../subscription/subscription.module';
import { MetricsModule } from '../../common/metrics/metrics.module';
import {
  FILE_REPOSITORY,
  THUMBNAIL_REPOSITORY,
  TypeOrmFileRepository,
  TypeOrmThumbnailRepository,
} from './repositories';

/**
 * File Module
 *
 * This module handles all file-related functionality including:
 * - File upload and storage
 * - File metadata management
 * - Thumbnail generation
 * - File deduplication via SHA-256 hash
 * - Presigned URL generation for secure downloads
 *
 * @remarks
 * Supported file types:
 * - Images: JPEG, PNG, GIF, WebP, SVG, BMP, TIFF
 * - Videos: MP4, WebM, OGG, QuickTime
 * - Audio: MP3, WAV, OGG, WebM
 * - Documents: PDF, Word, Excel, Plain text, Markdown
 *
 * Maximum file size: 50MB
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([File, Thumbnail]),
    MulterModule.register({
      limits: {
        fileSize: 50 * 1024 * 1024, // 50MB
      },
    }),
    StorageModule,
    SubscriptionModule,
    MetricsModule,
  ],
  controllers: [FileController],
  providers: [
    FileService,
    { provide: FILE_REPOSITORY, useClass: TypeOrmFileRepository },
    { provide: THUMBNAIL_REPOSITORY, useClass: TypeOrmThumbnailRepository },
  ],
  exports: [FileService],
})
export class FileModule {}
