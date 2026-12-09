import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';
import { FileType, FileStatus, FileMetadata } from '../../../entities/file.entity';
import { ThumbnailSize, ThumbnailFormat } from '../../../entities/thumbnail.entity';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const ThumbnailResponseSchema = z.object({
  id: z.string(),
  size: z.nativeEnum(ThumbnailSize),
  width: z.number(),
  height: z.number(),
  format: z.nativeEnum(ThumbnailFormat),
  fileSize: z.number(),
  url: z.string().optional(),
});

export const FileResponseSchema = z.object({
  id: z.string(),
  filename: z.string(),
  originalName: z.string(),
  mimeType: z.string(),
  type: z.nativeEnum(FileType),
  size: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  duration: z.number().optional(),
  status: z.nativeEnum(FileStatus),
  url: z.string().optional(),
  storageKey: z.string().optional(),
  thumbnails: z.array(ThumbnailResponseSchema).optional(),
  metadata: z.any(),
  canvasId: z.string().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

export const FileListResponseSchema = z.object({
  items: z.array(FileResponseSchema),
  total: z.number(),
  page: z.number(),
  limit: z.number(),
  totalPages: z.number(),
});

export const UploadResponseSchema = z.object({
  file: FileResponseSchema,
  isDuplicate: z.boolean(),
  url: z.string().optional(),
  storageKey: z.string().optional(),
});

export const PresignedUrlResponseSchema = z.object({
  url: z.string(),
  expiresAt: z.date(),
});

// ─── Response DTOs ────────────────────────────────────────────────────────────

/**
 * Thumbnail response DTO
 */
export class ThumbnailResponseDto extends createZodDto(ThumbnailResponseSchema) {}

/**
 * File response DTO
 */
export class FileResponseDto extends createZodDto(FileResponseSchema) {
  // metadata is typed as FileMetadata
  declare metadata: FileMetadata;
}

/**
 * Paginated file list response
 */
export class FileListResponseDto extends createZodDto(FileListResponseSchema) {}

/**
 * Upload response DTO
 */
export class UploadResponseDto extends createZodDto(UploadResponseSchema) {}

/**
 * Presigned URL response DTO
 */
export class PresignedUrlResponseDto extends createZodDto(PresignedUrlResponseSchema) {}
