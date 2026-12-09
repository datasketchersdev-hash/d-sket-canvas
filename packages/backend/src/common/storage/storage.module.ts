import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StorageService } from './storage.service';
import { StorageController } from './storage.controller';

/**
 * Storage Module
 *
 * Global module providing file storage capabilities.
 * Supports local filesystem and S3-compatible storage.
 * Includes a download controller for serving locally stored files.
 */
@Global()
@Module({
  imports: [ConfigModule],
  controllers: [StorageController],
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
