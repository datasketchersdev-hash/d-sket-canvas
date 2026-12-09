import { Injectable, Logger, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { FindOptionsWhere, IsNull, DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { createHash } from 'crypto';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharp = require('sharp');
import { BusinessException, ErrorCode } from '../../common/errors';
import { withAdvisoryLock } from '../../common/db/advisory-lock';
import { PlanLimitService } from '../subscription/plan-limit.service';
import { File, FileType, FileStatus, FileMetadata } from '../../entities/file.entity';
import {
  Thumbnail,
  ThumbnailSize,
  ThumbnailFormat,
  THUMBNAIL_DIMENSIONS,
} from '../../entities/thumbnail.entity';
import { StorageService } from '../../common/storage/storage.service';
import { MetricsService } from '../../common/metrics/metrics.service';
import {
  UploadFileDto,
  ListFilesQueryDto,
  FileResponseDto,
  FileListResponseDto,
  ThumbnailResponseDto,
  UploadResponseDto,
} from './dto';
import {
  FILE_REPOSITORY,
  THUMBNAIL_REPOSITORY,
  IFileRepository,
  IThumbnailRepository,
} from './repositories';

/**
 * Allowed image MIME types
 */
const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/bmp',
  'image/tiff',
];

/**
 * Allowed video MIME types
 */
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg', 'video/quicktime'];

/**
 * Allowed audio MIME types
 */
const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/webm'];

/**
 * Allowed document MIME types
 */
const ALLOWED_DOCUMENT_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/markdown',
];

/**
 * Maximum file size (50MB)
 */
const MAX_FILE_SIZE = 50 * 1024 * 1024;

/**
 * FileService handles file upload, storage, and management
 */
@Injectable()
export class FileService {
  private readonly logger = new Logger(FileService.name);

  constructor(
    @Inject(FILE_REPOSITORY)
    private readonly fileRepository: IFileRepository,
    @Inject(THUMBNAIL_REPOSITORY)
    private readonly thumbnailRepository: IThumbnailRepository,
    private readonly storageService: StorageService,
    private readonly planLimitService: PlanLimitService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly metricsService: MetricsService,
  ) {}

  /**
   * Upload a file
   */
  async uploadFile(
    file: Express.Multer.File,
    userId: string,
    dto: UploadFileDto,
  ): Promise<UploadResponseDto> {
    // Validate file
    this.validateFile(file);

    // Plan limit features fetched outside transaction (read-only)
    const features = await this.planLimitService.getFeatures(userId);

    // Calculate hash for deduplication (CPU-only, before lock)
    const hash = this.calculateHash(file.buffer);

    // Check for duplicate (no lock needed — same user, idempotent result)
    const existingFile = await this.findByHash(hash, userId);
    if (existingFile) {
      this.logger.log(`File already exists: ${existingFile.id}`);
      return {
        file: this.toResponseDto(existingFile),
        isDuplicate: true,
        url: await this.getFileUrl(existingFile),
        storageKey: existingFile.path,
      };
    }

    // Determine file type and generate path (cheap, no DB I/O)
    const fileType = this.getFileType(file.mimetype);
    const ext = this.getExtension(file.originalname);
    const filename = `${crypto.randomUUID()}${ext}`;
    const storagePath = `uploads/${userId}/${filename}`;

    // #636 + #1081: 스토리지 한도 체크와 PENDING 레코드 생성을 같은 pessimistic_write
    // 트랜잭션 안에서 수행해 TOCTOU 제거. 한도를 통과한 즉시 PENDING 레코드를 삽입하면
    // 동시 요청이 같은 사용자의 한도를 동시에 통과할 수 없다 (SUM에 PENDING도 포함되므로).
    // 스토리지 업로드(외부 I/O)는 트랜잭션 밖에서 수행.
    let pendingFileId: string | undefined;

    if (features.maxStorageMb !== -1) {
      await this.dataSource.transaction(async manager => {
        const repo = manager.getRepository(File);
        try {
          // #1181: advisory lock — setLock + SUM aggregate PG 거부 방지
          // ("FOR UPDATE is not allowed with aggregate functions")
          const usedBytes = await withAdvisoryLock(manager, `file:upload:${userId}`, () =>
            repo
              .createQueryBuilder('file')
              .select('COALESCE(SUM(file.size), 0)', 'total')
              .where('file.userId = :userId', { userId })
              .andWhere('file.deletedAt IS NULL')
              .getRawOne<{ total: string }>(),
          );
          const usedMb = parseInt(usedBytes?.total || '0', 10) / (1024 * 1024);
          const fileSizeMb = file.size / (1024 * 1024);
          if (usedMb + fileSizeMb > features.maxStorageMb) {
            throw new BusinessException(
              ErrorCode.PLAN_STORAGE_LIMIT,
              `스토리지 한도(${features.maxStorageMb}MB)를 초과합니다. Pro로 업그레이드하세요.`,
              403,
              {
                limitMb: features.maxStorageMb,
                usedMb: Math.round(usedMb),
                fileSizeMb: Math.round(fileSizeMb),
              },
            );
          }

          // #1081: Insert PENDING record inside the lock so subsequent concurrent
          // requests include this file's size in their quota SUM, preventing
          // double-booking of storage between the check and the actual upload.
          const pendingEntity = repo.create({
            filename,
            originalName: dto.filename || file.originalname,
            mimeType: file.mimetype,
            type: fileType,
            size: file.size,
            path: storagePath,
            hash,
            userId,
            canvasId: dto.canvasId || null,
            status: FileStatus.PENDING,
            metadata: {},
          });
          const saved = await repo.save(pendingEntity);
          pendingFileId = saved.id;
        } catch (error) {
          if (error instanceof BusinessException) throw error;
          this.logger.error(
            `Storage quota check failed for user ${userId}: ${error instanceof Error ? error.message : error}`,
          );
          // #1010: DB 장애 시 업로드는 허용하되 메트릭으로 알림 (한도 체크 우회보다 업로드 차단이 더 나쁨)
          this.metricsService.recordStorageQuotaCheckBypass(userId);
        }
      });
    }

    // Upload to storage (외부 I/O — 트랜잭션 밖)
    let _uploadResult: Awaited<ReturnType<typeof this.storageService.uploadBuffer>>;
    try {
      _uploadResult = await this.storageService.uploadBuffer(file.buffer, {
        key: storagePath,
        mimeType: file.mimetype,
      });
    } catch (uploadErr) {
      // Cleanup PENDING record if upload fails so it doesn't block quota permanently
      if (pendingFileId) {
        await this.fileRepository
          .delete(pendingFileId)
          .catch(delErr =>
            this.logger.error(
              `Failed to delete PENDING record ${pendingFileId} after upload failure: ${delErr}`,
            ),
          );
      }
      throw uploadErr;
    }

    // Extract image dimensions if applicable
    let width: number | undefined;
    let height: number | undefined;
    let metadata: FileMetadata = {};

    if (fileType === FileType.IMAGE) {
      const dimensions = await this.extractImageDimensions(file.buffer);
      width = dimensions?.width;
      height = dimensions?.height;
      const format = file.mimetype.split('/')[1];
      metadata = format ? { format } : {};
    }

    let savedFile: File;
    if (pendingFileId) {
      // #1081: Update the PENDING record to COMPLETED with final metadata
      // Use save() instead of update() so TypeORM handles the JSONB metadata column correctly
      const pendingRecord = await this.fileRepository.findOne({ where: { id: pendingFileId } });
      if (pendingRecord) {
        pendingRecord.status = FileStatus.COMPLETED;
        pendingRecord.width = width ?? null;
        pendingRecord.height = height ?? null;
        pendingRecord.metadata = metadata;
        savedFile = await this.fileRepository.save(pendingRecord);
      } else {
        // Fallback: PENDING record lost — create a new COMPLETED record
        this.logger.warn(
          `PENDING record ${pendingFileId} not found after upload, creating COMPLETED record`,
        );
        savedFile = await this.fileRepository.save(
          this.fileRepository.build({
            filename,
            originalName: dto.filename || file.originalname,
            mimeType: file.mimetype,
            type: fileType,
            size: file.size,
            path: storagePath,
            hash,
            userId,
            canvasId: dto.canvasId || null,
            width: width ?? null,
            height: height ?? null,
            status: FileStatus.COMPLETED,
            metadata,
          }),
        );
      }
    } else {
      // No quota check (unlimited plan) — create record directly
      const fileEntity = this.fileRepository.build({
        filename,
        originalName: dto.filename || file.originalname,
        mimeType: file.mimetype,
        type: fileType,
        size: file.size,
        path: storagePath,
        hash,
        userId,
        canvasId: dto.canvasId || null,
        width: width ?? null,
        height: height ?? null,
        status: FileStatus.COMPLETED,
        metadata,
      });
      try {
        savedFile = await this.fileRepository.save(fileEntity);
      } catch (error) {
        this.logger.error(
          `File record save failed for user ${userId}: ${error instanceof Error ? error.message : error}`,
        );
        // #467: Await the storage cleanup so we confirm the orphaned object is removed
        try {
          await this.storageService.delete(storagePath);
          this.logger.log(`Cleaned up orphaned storage file after DB save failure: ${storagePath}`);
        } catch (delErr) {
          this.logger.error(
            `Failed to cleanup orphaned storage file ${storagePath} after DB save failure: ${delErr instanceof Error ? delErr.message : delErr}`,
          );
        }
        throw new BadRequestException('파일 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      }
    }
    this.logger.log(`File uploaded: ${savedFile.id}`);

    // Generate thumbnails for images (async, don't wait)
    if (fileType === FileType.IMAGE) {
      this.generateThumbnails(savedFile, file.buffer).catch(error => {
        this.logger.error(`Failed to generate thumbnails: ${error.message}`);
      });
    }

    return {
      file: this.toResponseDto(savedFile),
      isDuplicate: false,
      // #896: Generate fresh 7-day URL — uploadResult.url uses 1h TTL from storage layer
      url: await this.getFileUrl(savedFile),
      storageKey: storagePath,
    };
  }

  /**
   * Get file by ID
   */
  async getFile(id: string, userId: string): Promise<FileResponseDto> {
    const file = await this.fileRepository.findOne({
      where: { id, userId, deletedAt: IsNull() },
      relations: ['thumbnails'],
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    return this.toResponseDto(file);
  }

  /**
   * List user's files
   */
  async listFiles(userId: string, query: ListFilesQueryDto): Promise<FileListResponseDto> {
    const page = query.page || 1;
    const limit = Math.min(query.limit || 20, 100);
    const skip = (page - 1) * limit;

    const where: FindOptionsWhere<File> = {
      userId,
      deletedAt: IsNull(),
    };

    if (query.canvasId) {
      where.canvasId = query.canvasId;
    }

    if (query.type) {
      where.type = query.type as FileType;
    }

    if (query.mimeType) {
      where.mimeType = query.mimeType;
    }

    const [files, total] = await this.fileRepository.findAndCount({
      where,
      relations: ['thumbnails'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return {
      items: files.map(f => this.toResponseDto(f)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Delete file
   */
  async deleteFile(id: string, userId: string): Promise<void> {
    const file = await this.fileRepository.findOne({
      where: { id, userId, deletedAt: IsNull() },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    // Soft delete
    file.deletedAt = new Date();
    await this.fileRepository.save(file);

    // Delete from storage (async)
    this.storageService.delete(file.path).catch(error => {
      this.logger.error(`Failed to delete from storage: ${error.message}`);
    });

    this.logger.log(`File deleted: ${id}`);
  }

  /**
   * Get download URL for file
   */
  async getDownloadUrl(
    id: string,
    userId: string,
    expiresIn = 3600,
  ): Promise<{ url: string; expiresAt: Date }> {
    const file = await this.fileRepository.findOne({
      where: { id, userId, deletedAt: IsNull() },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const url = await this.storageService.getSignedUrl(file.path, expiresIn);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    return { url, expiresAt };
  }

  /**
   * Get thumbnail for file
   */
  async getThumbnail(
    fileId: string,
    userId: string,
    size: ThumbnailSize = ThumbnailSize.MEDIUM,
  ): Promise<ThumbnailResponseDto> {
    const file = await this.fileRepository.findOne({
      where: { id: fileId, userId, deletedAt: IsNull() },
    });

    if (!file) {
      throw new NotFoundException('File not found');
    }

    const thumbnail = await this.thumbnailRepository.findOne({
      where: { fileId, size },
    });

    if (!thumbnail) {
      throw new NotFoundException('Thumbnail not found');
    }

    const url = await this.storageService.getSignedUrl(thumbnail.path, 3600);

    return {
      id: thumbnail.id,
      size: thumbnail.size,
      width: thumbnail.width,
      height: thumbnail.height,
      format: thumbnail.format,
      fileSize: thumbnail.fileSize,
      url,
    };
  }

  /**
   * Generate WebP thumbnails for an image file using Sharp.
   * Each thumbnail is resized with `fit: 'inside'` to preserve aspect ratio,
   * uploaded to storage, and its metadata persisted in the thumbnails table.
   */
  private async generateThumbnails(file: File, buffer: Buffer): Promise<void> {
    for (const size of Object.values(ThumbnailSize)) {
      try {
        const dimensions = THUMBNAIL_DIMENSIONS[size];
        const thumbnailPath = `thumbnails/${file.userId}/${file.id}/${size}.webp`;

        const resizedBuffer: Buffer = await sharp(buffer)
          .resize(dimensions.width, dimensions.height, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80 })
          .toBuffer();

        await this.storageService.uploadBuffer(resizedBuffer, {
          key: thumbnailPath,
          contentType: 'image/webp',
          isPublic: false,
        });

        const meta = await sharp(resizedBuffer).metadata();

        const thumbnailEntity = this.thumbnailRepository.build({
          fileId: file.id,
          size,
          path: thumbnailPath,
          width: meta.width ?? dimensions.width,
          height: meta.height ?? dimensions.height,
          format: ThumbnailFormat.WEBP,
          fileSize: resizedBuffer.length,
          generatedAt: new Date(),
        });

        await this.thumbnailRepository.save(thumbnailEntity);
        this.logger.log(
          `Thumbnail generated: ${file.id} - ${size} (${resizedBuffer.length} bytes)`,
        );
      } catch (error) {
        this.logger.error(
          `Failed to generate thumbnail ${size} for file ${file.id}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }
  }

  /**
   * Validate uploaded file
   */
  private validateFile(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException(
        `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      );
    }

    const allowedTypes = [
      ...ALLOWED_IMAGE_TYPES,
      ...ALLOWED_VIDEO_TYPES,
      ...ALLOWED_AUDIO_TYPES,
      ...ALLOWED_DOCUMENT_TYPES,
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      throw new BadRequestException(`File type not allowed: ${file.mimetype}`);
    }
  }

  /**
   * Calculate SHA-256 hash of file content
   */
  private calculateHash(buffer: Buffer): string {
    return createHash('sha256').update(buffer).digest('hex');
  }

  /**
   * Find file by hash (for deduplication)
   */
  private async findByHash(hash: string, userId: string): Promise<File | null> {
    return this.fileRepository.findOne({
      where: { hash, userId, deletedAt: IsNull() },
      relations: ['thumbnails'],
    });
  }

  /**
   * Get file type from MIME type
   */
  private getFileType(mimeType: string): FileType {
    if (ALLOWED_IMAGE_TYPES.includes(mimeType)) {
      return FileType.IMAGE;
    }
    if (ALLOWED_VIDEO_TYPES.includes(mimeType)) {
      return FileType.VIDEO;
    }
    if (ALLOWED_AUDIO_TYPES.includes(mimeType)) {
      return FileType.AUDIO;
    }
    if (ALLOWED_DOCUMENT_TYPES.includes(mimeType)) {
      return FileType.DOCUMENT;
    }
    return FileType.OTHER;
  }

  /**
   * Get file extension from filename
   */
  private getExtension(filename: string): string {
    const parts = filename.split('.');
    return parts.length > 1 ? `.${parts.pop()}` : '';
  }

  /**
   * Extract image dimensions
   */
  private async extractImageDimensions(
    _buffer: Buffer,
  ): Promise<{ width: number; height: number } | null> {
    return null;
  }

  /**
   * Get file URL
   */
  private async getFileUrl(file: File): Promise<string> {
    // #896: Use 7-day TTL so URLs stored in canvas nodes remain valid longer.
    // FE should use GET /storage/resolve/:key for permanent access beyond TTL.
    return this.storageService.getSignedUrl(file.path, 604_800);
  }

  /**
   * Convert entity to response DTO
   */
  private toResponseDto(file: File): FileResponseDto {
    return {
      id: file.id,
      filename: file.filename,
      originalName: file.originalName,
      mimeType: file.mimeType,
      type: file.type,
      size: Number(file.size),
      width: file.width || undefined,
      height: file.height || undefined,
      duration: file.duration || undefined,
      status: file.status,
      metadata: file.metadata,
      canvasId: file.canvasId || undefined,
      storageKey: file.path,
      thumbnails: file.thumbnails?.map(t => ({
        id: t.id,
        size: t.size,
        width: t.width,
        height: t.height,
        format: t.format,
        fileSize: t.fileSize,
      })),
      createdAt: file.createdAt,
      updatedAt: file.updatedAt,
    };
  }
}
