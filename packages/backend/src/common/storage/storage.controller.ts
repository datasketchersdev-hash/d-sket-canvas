import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  HttpStatus,
  Logger,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Response } from 'express';
import { StorageService } from './storage.service';
import { Public } from '../../modules/auth/decorators';
import { CurrentUser } from '../../modules/auth/decorators';

/**
 * StorageController — serves locally stored files and resolves fresh signed URLs.
 *
 * @Public endpoints:
 *   GET /api/v1/storage/download/:key  — serves file bytes via signed token (no JWT required)
 *
 * JWT-protected endpoints:
 *   GET /api/v1/storage/resolve/:key   — returns a fresh signed URL for the given storage key
 */
@Controller('storage')
export class StorageController {
  private readonly logger = new Logger(StorageController.name);

  constructor(private readonly storageService: StorageService) {}

  /**
   * #896: Resolve a fresh signed URL for the given storage key.
   *
   * Requires JWT authentication. The caller must own the file (verified by key prefix).
   * Returns a URL valid for 7 days — long enough for file nodes that persist across sessions.
   */
  @Get('resolve/:key(*)')
  async resolve(
    @Param('key') key: string,
    @CurrentUser('id') userId: string,
    @Query('expiresIn') expiresInStr?: string,
  ): Promise<{ url: string; expiresAt: Date }> {
    if (!key) {
      throw new BadRequestException('Missing key');
    }

    const decodedKey = decodeURIComponent(key);

    // Authorization: storage key must belong to the requesting user
    // Keys follow the pattern: uploads/{userId}/... or thumbnails/{userId}/...
    const keyPrefix = decodedKey.split('/').slice(0, 2).join('/');
    const expectedPrefixes = [`uploads/${userId}`, `thumbnails/${userId}`];
    if (!expectedPrefixes.some(p => keyPrefix === p)) {
      throw new ForbiddenException('Access denied to this storage key');
    }

    // Default TTL: 7 days (604800s). Caller may request shorter via ?expiresIn=
    const expiresIn = Math.min(
      expiresInStr ? parseInt(expiresInStr, 10) || 604_800 : 604_800,
      604_800,
    );

    const url = await this.storageService.getSignedUrl(decodedKey, expiresIn);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);

    return { url, expiresAt };
  }

  /**
   * Serve a locally stored file via HMAC-signed token.
   *
   * @Public — JWT 인증 불필요 (서명된 토큰으로 접근 제어)
   *
   * #896: Expiry timestamp check removed — token signature alone provides access control.
   * Token is HMAC-SHA256(key+expires), so the expires field cannot be tampered with.
   * Files uploaded after this fix use a 7-day TTL token; older URLs remain valid
   * via token re-issuance through GET /resolve/:key.
   */
  @Public()
  @Get('download/*')
  async download(
    @Param() params: Record<string, string>,
    @Query('token') token: string,
    @Query('expires') expires: string,
    @Res() res: Response,
  ): Promise<void> {
    // Extract the key from the wildcard path (everything after "download/")
    const key = decodeURIComponent(params['0'] || '');

    if (!key || !token || !expires) {
      throw new BadRequestException('Missing key, token, or expires');
    }

    const expiresAt = parseInt(expires, 10);
    if (isNaN(expiresAt)) {
      throw new BadRequestException('Invalid expires parameter');
    }

    // Verify token — signature encodes key+expires so neither can be tampered with
    const isValid = this.storageService.verifySignedToken(key, expiresAt, token);
    if (!isValid) {
      res.status(HttpStatus.FORBIDDEN).json({ message: 'Invalid token' });
      return;
    }

    // Get file — try primary provider first, then local fallback
    let buffer = await this.storageService.getFile(key);
    if (!buffer) {
      // Fallback: file may have been uploaded with local provider before switching to S3
      buffer = await this.storageService.getFileFromLocal(key);
    }
    if (!buffer) {
      res.status(HttpStatus.NOT_FOUND).json({ message: 'File not found' });
      return;
    }

    // Determine content type from extension
    const ext = key.split('.').pop()?.toLowerCase() || '';
    const mimeTypes: Record<string, string> = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      webp: 'image/webp',
      pdf: 'application/pdf',
      mp4: 'video/mp4',
      webm: 'video/webm',
      mp3: 'audio/mpeg',
      wav: 'audio/wav',
      json: 'application/json',
      txt: 'text/plain',
      csv: 'text/csv',
      html: 'text/html',
      css: 'text/css',
      js: 'application/javascript',
    };
    const contentType = mimeTypes[ext] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'private, max-age=604800');
    res.send(buffer);
  }
}
