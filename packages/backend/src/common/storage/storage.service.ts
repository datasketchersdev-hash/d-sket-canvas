import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import type { S3Client } from '@aws-sdk/client-s3';

/**
 * Storage provider type
 */
export enum StorageProvider {
  LOCAL = 'local',
  S3 = 's3',
}

/**
 * Storage file metadata
 */
export interface StorageFileMetadata {
  /** Unique file key/path */
  key: string;
  /** Original filename */
  filename: string;
  /** File size in bytes */
  size: number;
  /** MIME type */
  mimeType: string;
  /** Upload timestamp */
  uploadedAt: Date;
  /** Expiration timestamp (for temporary files) */
  expiresAt?: Date;
  /** Public URL (if available) */
  url?: string;
}

/**
 * Upload options
 */
export interface UploadOptions {
  /** File key/path (required for S3) */
  key?: string;
  /** Directory/prefix for the file */
  directory?: string;
  /** File expiration in seconds (default: 24 hours, undefined for permanent) */
  expiresIn?: number;
  /** Custom filename (optional, random UUID if not provided) */
  filename?: string;
  /** Content type / MIME type */
  contentType?: string;
  /** Alias for contentType */
  mimeType?: string;
  /** Whether the file should be publicly accessible */
  isPublic?: boolean;
}

/**
 * Presigned upload options
 */
export interface UploadUrlOptions {
  /** Content type / MIME type */
  contentType?: string;
  /** URL expiration in seconds (default: 15 minutes) */
  expiresIn?: number;
}

/**
 * Download URL options
 */
export interface DownloadUrlOptions {
  /** URL expiration in seconds (default: 1 hour) */
  expiresIn?: number;
  /** Force download with specific filename */
  downloadFilename?: string;
}

/**
 * S3 Configuration
 */
interface S3Config {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  useSSL: boolean;
}

/**
 * Storage Service
 *
 * Provides file storage functionality with support for:
 * - Local filesystem storage
 * - S3-compatible storage (AWS S3, MinIO)
 *
 * Features:
 * - Automatic cleanup of expired files
 * - Signed URL generation for secure downloads
 * - Configurable via environment variables
 * - S3 and MinIO compatible
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly provider: StorageProvider;
  private readonly localStoragePath: string;
  private readonly baseUrl: string;
  /** Optional CDN origin (e.g. https://cdn.d-sket.dev) — rewrites public S3 asset URLs */
  private readonly cdnUrl: string;
  private s3Client: S3Client | null = null;
  private s3Config: S3Config | null = null;

  constructor(private readonly configService: ConfigService) {
    // Config value is validated to be a valid StorageProvider enum value
    this.provider =
      (this.configService.get<string>('STORAGE_PROVIDER') as StorageProvider) ||
      StorageProvider.LOCAL;
    this.localStoragePath =
      this.configService.get<string>('STORAGE_LOCAL_PATH') || path.join(process.cwd(), 'storage');
    this.baseUrl =
      this.configService.get<string>('STORAGE_BASE_URL') || 'http://localhost:3000/api/v1/storage';
    // CDN origin for public S3 assets (optional, e.g. https://cdn.d-sket.dev)
    this.cdnUrl = (this.configService.get<string>('CDN_URL') || '').replace(/\/$/, '');

    // Load S3 configuration
    if (this.provider === StorageProvider.S3) {
      const requiredS3Vars = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY'];
      const missingVars = requiredS3Vars.filter(key => !this.configService.get<string>(key));
      if (missingVars.length > 0) {
        throw new Error(
          `S3 storage provider requires missing environment variables: ${missingVars.join(', ')}`,
        );
      }

      this.s3Config = {
        endpoint: this.configService.get<string>('S3_ENDPOINT')!,
        bucket: this.configService.get<string>('S3_BUCKET')!,
        region: this.configService.get<string>('S3_REGION') || 'us-east-1',
        accessKeyId: this.configService.get<string>('S3_ACCESS_KEY')!,
        secretAccessKey: this.configService.get<string>('S3_SECRET_KEY')!,
        useSSL: this.configService.get<string>('S3_USE_SSL') === 'true',
      };
    }

    // Ensure local storage directory exists (for both providers as fallback)
    this.ensureLocalStorageDir();

    this.logger.log(`Storage service initialized with provider: ${this.provider}`);
  }

  async onModuleInit(): Promise<void> {
    // Fail fast if STORAGE_SECRET is not set — required for signed URL generation
    const storageSecret = this.configService.get<string>('STORAGE_SECRET');
    if (!storageSecret) {
      throw new Error(
        'STORAGE_SECRET environment variable is not set. ' +
          'Set a strong random secret to enable signed storage URLs.',
      );
    }

    // Initialize S3 client if S3 provider is configured
    if (this.provider === StorageProvider.S3 && this.s3Config) {
      await this.initializeS3Client();
    }
  }

  /**
   * Initialize S3 client
   * Uses dynamic import to avoid requiring @aws-sdk/client-s3 if not using S3
   */
  private async initializeS3Client(): Promise<void> {
    try {
      // Dynamic import to avoid requiring aws-sdk when using local storage
      const { S3Client } = await import('@aws-sdk/client-s3');

      const config: {
        region: string;
        credentials: { accessKeyId: string; secretAccessKey: string };
        endpoint?: string;
        forcePathStyle?: boolean;
      } = {
        region: this.s3Config!.region,
        credentials: {
          accessKeyId: this.s3Config!.accessKeyId,
          secretAccessKey: this.s3Config!.secretAccessKey,
        },
      };

      // For MinIO or custom S3-compatible endpoints
      if (this.s3Config!.endpoint) {
        config.endpoint = this.s3Config!.endpoint;
        config.forcePathStyle = true; // Required for MinIO
      }

      this.s3Client = new S3Client(config);
      this.logger.log(
        `S3 client initialized with endpoint: ${this.s3Config!.endpoint || 'AWS S3'}`,
      );
    } catch (error) {
      this.logger.warn(`Failed to initialize S3 client: ${error}. Falling back to local storage.`);
      // S3 client not available, will fallback to local
    }
  }

  /**
   * Upload a file from buffer
   * @param buffer - File buffer
   * @param options - Upload options
   * @returns File metadata
   */
  async uploadBuffer(buffer: Buffer, options: UploadOptions = {}): Promise<StorageFileMetadata> {
    const {
      key: providedKey,
      directory = 'uploads',
      expiresIn,
      filename,
      contentType,
      mimeType,
      isPublic = false,
    } = options;

    const actualMimeType = contentType || mimeType || 'application/octet-stream';
    const fileExt = this.getExtensionFromContentType(actualMimeType);
    const generatedFilename = filename || `${crypto.randomUUID()}${fileExt}`;
    const key = providedKey || `${directory}/${generatedFilename}`;
    const now = new Date();
    const expiresAt = expiresIn ? new Date(now.getTime() + expiresIn * 1000) : undefined;

    let url: string | undefined;

    if (this.provider === StorageProvider.S3 && this.s3Client) {
      url = await this.uploadToS3(key, buffer, actualMimeType, isPublic);
    } else {
      await this.uploadToLocal(key, buffer);
      url = await this.getSignedUrl(key, 3600);
    }

    const metadata: StorageFileMetadata = {
      key,
      filename: generatedFilename,
      size: buffer.length,
      mimeType: actualMimeType,
      uploadedAt: now,
      url,
      ...(expiresAt ? { expiresAt } : {}),
    };

    this.logger.debug(`File uploaded: ${key} (${buffer.length} bytes)`);
    return metadata;
  }

  /**
   * Upload a file from stream or path
   * @param filePath - Source file path
   * @param options - Upload options
   * @returns File metadata
   */
  async uploadFile(filePath: string, options: UploadOptions = {}): Promise<StorageFileMetadata> {
    const buffer = await fs.promises.readFile(filePath);

    // Auto-detect content type if not provided
    const contentType = options.contentType || options.mimeType || this.getMimeType(filePath);

    return this.uploadBuffer(buffer, {
      ...options,
      contentType,
      filename: options.filename || path.basename(filePath),
    });
  }

  /**
   * Get a file as buffer
   * @param key - File key
   * @returns File buffer or null if not found
   */
  async getFile(key: string): Promise<Buffer | null> {
    if (this.provider === StorageProvider.S3 && this.s3Client) {
      return this.getFromS3(key);
    }
    return this.getFromLocal(key);
  }

  /**
   * Generate a signed URL for a file (alias for getDownloadUrl)
   * @param key - File key
   * @param expiresIn - URL expiration in seconds (default: 1 hour)
   * @returns Signed URL
   */
  async getSignedUrl(key: string, expiresIn = 3600): Promise<string> {
    return this.getDownloadUrl(key, { expiresIn });
  }

  /**
   * Generate a presigned PUT URL for direct browser uploads.
   * Supported only for S3 provider (including MinIO).
   *
   * @param key - Object key/path
   * @param options - Upload options
   * @returns Presigned PUT URL
   */
  async getUploadUrl(key: string, options: UploadUrlOptions = {}): Promise<string> {
    const { contentType = 'application/octet-stream', expiresIn = 900 } = options;

    if (this.provider !== StorageProvider.S3 || !this.s3Client || !this.s3Config) {
      throw new Error('Direct upload URL is only supported for S3 storage provider');
    }

    return this.getS3UploadUrl(key, contentType, expiresIn);
  }

  /**
   * Generate a download URL for a file
   * @param key - File key
   * @param options - URL options
   * @returns Signed download URL
   */
  async getDownloadUrl(key: string, options: DownloadUrlOptions = {}): Promise<string> {
    const { expiresIn = 3600, downloadFilename } = options;

    if (this.provider === StorageProvider.S3 && this.s3Client) {
      return this.getS3SignedUrl(key, expiresIn, downloadFilename);
    }

    // For local storage, generate a signed URL with token
    return this.getLocalSignedUrl(key, expiresIn, downloadFilename);
  }

  /**
   * Delete a file
   * @param key - File key
   * @returns Whether deletion was successful
   */
  async delete(key: string): Promise<boolean> {
    return this.deleteFile(key);
  }

  /**
   * Delete a file
   * @param key - File key
   * @returns Whether deletion was successful
   */
  async deleteFile(key: string): Promise<boolean> {
    try {
      if (this.provider === StorageProvider.S3 && this.s3Client) {
        return await this.deleteFromS3(key);
      }
      return await this.deleteFromLocal(key);
    } catch (error) {
      this.logger.warn(`Failed to delete file ${key}: ${error}`);
      return false;
    }
  }

  /**
   * Check if a file exists
   * @param key - File key
   * @returns Whether file exists
   */
  async fileExists(key: string): Promise<boolean> {
    if (this.provider === StorageProvider.S3 && this.s3Client) {
      return this.existsInS3(key);
    }
    return this.existsInLocal(key);
  }

  /**
   * Clean up expired files
   * @returns Number of files deleted
   */
  async cleanupExpiredFiles(): Promise<number> {
    let deletedCount = 0;

    if (this.provider === StorageProvider.LOCAL) {
      const directories = ['exports', 'imports', 'thumbnails', 'uploads'];

      for (const dir of directories) {
        const dirPath = path.join(this.localStoragePath, dir);
        try {
          const files = await fs.promises.readdir(dirPath);
          for (const file of files) {
            const filePath = path.join(dirPath, file);
            const stats = await fs.promises.stat(filePath);

            // Delete files older than 24 hours
            const ageMs = Date.now() - stats.mtime.getTime();
            if (ageMs > 86400 * 1000) {
              await fs.promises.unlink(filePath);
              deletedCount++;
            }
          }
        } catch {
          // Directory might not exist
        }
      }
    }

    // S3 lifecycle policies should handle cleanup for S3 storage

    if (deletedCount > 0) {
      this.logger.log(`Cleaned up ${deletedCount} expired files`);
    }

    return deletedCount;
  }

  /**
   * Validate a signed download token
   * @param key - File key
   * @param token - Signed token
   * @param expires - Expiration timestamp
   * @returns Whether token is valid
   */
  validateSignedToken(key: string, token: string, expires: number): boolean {
    if (Date.now() > expires) {
      return false;
    }
    const expectedToken = this.generateSignedToken(key, expires);
    return token === expectedToken;
  }

  // ==================== S3 Methods ====================

  private async uploadToS3(
    key: string,
    buffer: Buffer,
    contentType: string,
    isPublic: boolean,
  ): Promise<string> {
    try {
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');

      // #132: Set Cache-Control based on file type
      // Thumbnails/exports: short cache (1h). Uploads: long cache (30d).
      const isExportOrThumbnail = key.startsWith('exports/') || key.startsWith('thumbnails/');
      const cacheControl = isExportOrThumbnail ? 'public, max-age=3600' : 'public, max-age=2592000';

      const command = new PutObjectCommand({
        Bucket: this.s3Config!.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        ACL: isPublic ? 'public-read' : 'private',
        CacheControl: cacheControl,
      });

      await this.s3Client!.send(command);

      if (isPublic) {
        // Return CDN URL if configured, otherwise fall back to direct S3 endpoint
        if (this.cdnUrl) {
          return `${this.cdnUrl}/${key}`;
        }
        const endpoint =
          this.s3Config!.endpoint || `https://s3.${this.s3Config!.region}.amazonaws.com`;
        return `${endpoint}/${this.s3Config!.bucket}/${key}`;
      }

      // Return signed URL for private files
      return this.getS3SignedUrl(key, 3600);
    } catch (error) {
      this.logger.error(`Failed to upload to S3: ${error}`);
      // Fallback to local storage
      await this.uploadToLocal(key, buffer);
      return this.getLocalSignedUrl(key, 3600);
    }
  }

  private async getFromS3(key: string): Promise<Buffer | null> {
    try {
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new GetObjectCommand({
        Bucket: this.s3Config!.bucket,
        Key: key,
      });

      const response = await this.s3Client!.send(command);
      const bodyContents = await this.streamToBuffer(
        (response as { Body: AsyncIterable<Uint8Array> }).Body,
      );
      return bodyContents;
    } catch (error: unknown) {
      if (
        (error as { name?: string; Code?: string }).name === 'NoSuchKey' ||
        (error as { name?: string; Code?: string }).Code === 'NoSuchKey'
      ) {
        return null;
      }
      this.logger.error(`Failed to get file from S3: ${error}`);
      return null;
    }
  }

  private async deleteFromS3(key: string): Promise<boolean> {
    try {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new DeleteObjectCommand({
        Bucket: this.s3Config!.bucket,
        Key: key,
      });

      await this.s3Client!.send(command);
      this.logger.debug(`File deleted from S3: ${key}`);
      return true;
    } catch (error) {
      this.logger.error(`Failed to delete from S3: ${error}`);
      return false;
    }
  }

  private async existsInS3(key: string): Promise<boolean> {
    try {
      const { HeadObjectCommand } = await import('@aws-sdk/client-s3');

      const command = new HeadObjectCommand({
        Bucket: this.s3Config!.bucket,
        Key: key,
      });

      await this.s3Client!.send(command);
      return true;
    } catch {
      return false;
    }
  }

  private async getS3SignedUrl(
    key: string,
    expiresIn: number,
    downloadFilename?: string,
  ): Promise<string> {
    try {
      const { GetObjectCommand } = await import('@aws-sdk/client-s3');
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');

      const params: { Bucket: string; Key: string; ResponseContentDisposition?: string } = {
        Bucket: this.s3Config!.bucket,
        Key: key,
      };

      if (downloadFilename) {
        params.ResponseContentDisposition = `attachment; filename="${downloadFilename}"`;
      }

      const command = new GetObjectCommand(params);
      const url = await getSignedUrl(this.s3Client!, command, { expiresIn });
      return url;
    } catch (error) {
      this.logger.error(`Failed to generate S3 signed URL: ${error}`);
      // Fallback to local URL
      return this.getLocalSignedUrl(key, expiresIn, downloadFilename);
    }
  }

  private async getS3UploadUrl(
    key: string,
    contentType: string,
    expiresIn: number,
  ): Promise<string> {
    try {
      const { PutObjectCommand } = await import('@aws-sdk/client-s3');
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');

      const command = new PutObjectCommand({
        Bucket: this.s3Config!.bucket,
        Key: key,
        ContentType: contentType,
      });

      const url = await getSignedUrl(this.s3Client!, command, { expiresIn });
      return url;
    } catch (error) {
      this.logger.error(`Failed to generate S3 upload URL: ${error}`);
      throw error;
    }
  }

  private async streamToBuffer(stream: AsyncIterable<Uint8Array>): Promise<Buffer> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of stream) {
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  // ==================== Local Storage Methods ====================

  private ensureLocalStorageDir(): void {
    const directories = [
      this.localStoragePath,
      path.join(this.localStoragePath, 'exports'),
      path.join(this.localStoragePath, 'imports'),
      path.join(this.localStoragePath, 'thumbnails'),
      path.join(this.localStoragePath, 'templates'),
      path.join(this.localStoragePath, 'uploads'),
    ];

    for (const dir of directories) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  private async uploadToLocal(key: string, buffer: Buffer): Promise<void> {
    const fullPath = path.join(this.localStoragePath, key);
    const dir = path.dirname(fullPath);

    // Ensure directory exists
    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }

    await fs.promises.writeFile(fullPath, buffer);
  }

  /**
   * Public accessor for local file retrieval — used as fallback when
   * files were uploaded with local provider before switching to S3.
   */
  async getFileFromLocal(key: string): Promise<Buffer | null> {
    return this.getFromLocal(key);
  }

  private async getFromLocal(key: string): Promise<Buffer | null> {
    try {
      const fullPath = path.join(this.localStoragePath, key);
      return await fs.promises.readFile(fullPath);
    } catch {
      return null;
    }
  }

  private async deleteFromLocal(key: string): Promise<boolean> {
    try {
      const fullPath = path.join(this.localStoragePath, key);
      await fs.promises.unlink(fullPath);
      this.logger.debug(`File deleted: ${key}`);
      return true;
    } catch {
      return false;
    }
  }

  private async existsInLocal(key: string): Promise<boolean> {
    const fullPath = path.join(this.localStoragePath, key);
    try {
      await fs.promises.access(fullPath);
      return true;
    } catch {
      return false;
    }
  }

  private getLocalSignedUrl(key: string, expiresIn: number, downloadFilename?: string): string {
    const expiresAt = Date.now() + expiresIn * 1000;
    const token = this.generateSignedToken(key, expiresAt);

    let url = `${this.baseUrl}/download/${encodeURIComponent(key)}?token=${token}&expires=${expiresAt}`;
    if (downloadFilename) {
      url += `&filename=${encodeURIComponent(downloadFilename)}`;
    }
    return url;
  }

  /**
   * Verify a signed token for local storage download URLs.
   */
  verifySignedToken(key: string, expiresAt: number, token: string): boolean {
    const expected = this.generateSignedToken(key, expiresAt);
    return expected === token;
  }

  private generateSignedToken(key: string, expiresAt: number): string {
    const secret = this.configService.get<string>('STORAGE_SECRET');
    if (!secret) {
      throw new Error(
        'STORAGE_SECRET environment variable is not set. ' +
          'Set a strong random secret to enable signed storage URLs.',
      );
    }
    const data = `${key}:${expiresAt}`;
    return crypto.createHmac('sha256', secret).update(data).digest('hex');
  }

  private getExtensionFromContentType(contentType: string): string {
    const mimeToExt: Record<string, string> = {
      'application/json': '.json',
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'image/gif': '.gif',
      'image/webp': '.webp',
      'image/svg+xml': '.svg',
      'image/bmp': '.bmp',
      'image/tiff': '.tiff',
      'video/mp4': '.mp4',
      'video/webm': '.webm',
      'video/ogg': '.ogv',
      'audio/mpeg': '.mp3',
      'audio/wav': '.wav',
      'audio/ogg': '.ogg',
      'application/pdf': '.pdf',
      'text/plain': '.txt',
      'text/markdown': '.md',
      'application/xml': '.xml',
    };
    return mimeToExt[contentType] || '';
  }

  private getMimeType(filePath: string): string {
    const ext = path.extname(filePath).toLowerCase();
    const extToMime: Record<string, string> = {
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.svg': 'image/svg+xml',
      '.bmp': 'image/bmp',
      '.tiff': 'image/tiff',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.ogv': 'video/ogg',
      '.mp3': 'audio/mpeg',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.pdf': 'application/pdf',
      '.txt': 'text/plain',
      '.md': 'text/markdown',
      '.xml': 'application/xml',
    };
    return extToMime[ext] || 'application/octet-stream';
  }
}
