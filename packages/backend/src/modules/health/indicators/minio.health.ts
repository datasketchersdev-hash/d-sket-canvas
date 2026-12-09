import { Injectable, Logger } from '@nestjs/common';
import { HealthIndicator, HealthIndicatorResult, HealthCheckError } from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3';

/**
 * MinIO (S3-compatible) Health Indicator
 *
 * Verifies connectivity to the object storage by performing a HeadBucket
 * request. Falls back gracefully when STORAGE_PROVIDER is not 's3'.
 */
@Injectable()
export class MinioHealthIndicator extends HealthIndicator {
  private readonly logger = new Logger(MinioHealthIndicator.name);
  private readonly isS3Provider: boolean;
  private readonly s3Client: S3Client | null;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    super();

    this.isS3Provider = (this.configService.get<string>('STORAGE_PROVIDER') ?? 'local') === 's3';

    if (this.isS3Provider) {
      const endpoint = this.configService.get<string>('S3_ENDPOINT') ?? '';
      const region = this.configService.get<string>('S3_REGION') ?? 'us-east-1';
      const accessKeyId = this.configService.get<string>('S3_ACCESS_KEY') ?? '';
      const secretAccessKey = this.configService.get<string>('S3_SECRET_KEY') ?? '';
      const useSSL = this.configService.get<string>('S3_USE_SSL') === 'true';

      this.s3Client = new S3Client({
        region,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true, // MinIO requires path-style URLs
        tls: useSSL,
        ...(endpoint ? { endpoint } : {}),
      });

      this.bucket = this.configService.get<string>('S3_BUCKET') ?? '';
    } else {
      this.s3Client = null;
      this.bucket = '';
    }
  }

  /**
   * Check MinIO/S3 health
   *
   * - If STORAGE_PROVIDER != 's3': returns healthy (local storage, nothing to ping)
   * - If STORAGE_PROVIDER == 's3': performs HeadBucket to verify connectivity
   */
  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    if (!this.isS3Provider || !this.s3Client) {
      return this.getStatus(key, true, {
        provider: 'local',
        message: 'Local storage — no remote check needed',
      });
    }

    const startTime = Date.now();

    try {
      await this.s3Client.send(new HeadBucketCommand({ Bucket: this.bucket }));

      const responseTime = Date.now() - startTime;

      return this.getStatus(key, true, {
        provider: 's3',
        bucket: this.bucket,
        responseTime: `${responseTime}ms`,
      });
    } catch (error) {
      const responseTime = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      this.logger.error(`MinIO health check failed: ${errorMessage}`);

      throw new HealthCheckError(
        'MinIO health check failed',
        this.getStatus(key, false, {
          provider: 's3',
          bucket: this.bucket,
          responseTime: `${responseTime}ms`,
          error: errorMessage,
        }),
      );
    }
  }
}
