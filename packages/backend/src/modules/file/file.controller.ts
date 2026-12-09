import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../../entities/user.entity';
import { FileService } from './file.service';
import {
  UploadFileDto,
  ListFilesQueryDto,
  FileResponseDto,
  FileListResponseDto,
  UploadResponseDto,
  PresignedUrlResponseDto,
  ThumbnailResponseDto,
} from './dto';
import { ThumbnailSize } from '../../entities/thumbnail.entity';

/**
 * FileController handles file upload and management endpoints
 */
@ApiTags('Files')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller('files')
export class FileController {
  constructor(private readonly fileService: FileService) {}

  /**
   * Upload a file
   */
  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 50 * 1024 * 1024, // 50MB
      },
    }),
  )
  @ApiOperation({
    summary: 'Upload a file',
    description: 'Upload an image, video, audio, or document file',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'File to upload',
        },
        canvasId: {
          type: 'string',
          format: 'uuid',
          description: 'Optional canvas ID to associate with',
        },
        filename: {
          type: 'string',
          description: 'Optional custom filename',
        },
      },
      required: ['file'],
    },
  })
  @ApiResponse({
    status: HttpStatus.CREATED,
    description: 'File uploaded successfully',
    type: UploadResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid file or file type not allowed',
  })
  @ApiResponse({
    status: HttpStatus.CONFLICT,
    description: 'File already exists (deduplication)',
  })
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: User,
    @Body() dto: UploadFileDto,
  ): Promise<UploadResponseDto> {
    return this.fileService.uploadFile(file, user.id, dto);
  }

  /**
   * List user's files
   */
  @Get()
  @ApiOperation({
    summary: 'List files',
    description: "Get a paginated list of user's files",
  })
  @ApiQuery({ name: 'canvasId', required: false, type: String })
  @ApiQuery({
    name: 'type',
    required: false,
    enum: ['image', 'video', 'audio', 'document', 'other'],
  })
  @ApiQuery({ name: 'mimeType', required: false, type: String })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Files retrieved successfully',
    type: FileListResponseDto,
  })
  async listFiles(
    @CurrentUser() user: User,
    @Query() query: ListFilesQueryDto,
  ): Promise<FileListResponseDto> {
    return this.fileService.listFiles(user.id, query);
  }

  /**
   * Get file by ID
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Get file',
    description: 'Get file details by ID',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'File retrieved successfully',
    type: FileResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'File not found',
  })
  async getFile(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<FileResponseDto> {
    return this.fileService.getFile(id, user.id);
  }

  /**
   * Get download URL
   */
  @Get(':id/download')
  @ApiOperation({
    summary: 'Get download URL',
    description: 'Get a presigned URL for downloading the file',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({
    name: 'expiresIn',
    required: false,
    type: Number,
    description: 'URL expiration in seconds (default: 3600)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Download URL generated',
    type: PresignedUrlResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'File not found',
  })
  async getDownloadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Query('expiresIn') expiresIn?: string,
  ): Promise<PresignedUrlResponseDto> {
    // #550: Validate expiresIn — query params arrive as strings; parse and clamp to safe range.
    const MIN_EXPIRES = 60; // 1 minute
    const MAX_EXPIRES = 604800; // 7 days
    let expiresInSecs = 3600; // default 1 hour
    if (expiresIn !== undefined) {
      expiresInSecs = parseInt(expiresIn, 10);
      if (
        !Number.isFinite(expiresInSecs) ||
        expiresInSecs < MIN_EXPIRES ||
        expiresInSecs > MAX_EXPIRES
      ) {
        throw new BadRequestException(
          `expiresIn must be between ${MIN_EXPIRES} and ${MAX_EXPIRES} seconds`,
        );
      }
    }
    const result = await this.fileService.getDownloadUrl(id, user.id, expiresInSecs);
    return {
      url: result.url,
      expiresAt: result.expiresAt,
    };
  }

  /**
   * Get thumbnail
   */
  @Get(':id/thumbnail')
  @ApiOperation({
    summary: 'Get thumbnail',
    description: 'Get thumbnail for an image file',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiQuery({
    name: 'size',
    required: false,
    enum: ThumbnailSize,
    description: 'Thumbnail size (default: medium)',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Thumbnail retrieved',
    type: ThumbnailResponseDto,
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'File or thumbnail not found',
  })
  async getThumbnail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @Query('size') size?: ThumbnailSize,
  ): Promise<ThumbnailResponseDto> {
    return this.fileService.getThumbnail(id, user.id, size);
  }

  /**
   * Delete file
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Delete file',
    description: 'Soft delete a file',
  })
  @ApiParam({ name: 'id', type: String, format: 'uuid' })
  @ApiResponse({
    status: HttpStatus.NO_CONTENT,
    description: 'File deleted successfully',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'File not found',
  })
  async deleteFile(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
  ): Promise<void> {
    await this.fileService.deleteFile(id, user.id);
  }
}
