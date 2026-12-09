import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ImportService } from './import.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { assertSafeUrl } from '../../common/utils/ssrf.utils';
import {
  ImportOptionsDto,
  ImportFromJsonDto,
  ImportFromUrlDto,
  ValidateImportDto,
  ImportResultDto,
  ValidationResultDto,
  ImportHistoryListDto,
} from './dto';

/** 캔버스 파일 import 최대 크기. multer limits + 방어적 재검증에서 동일하게 사용. */
const MAX_IMPORT_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_IMPORT_FILE_SIZE_LABEL = '10MB';

/**
 * Import Controller
 *
 * Handles canvas import operations from various sources and formats.
 * All routes require JWT authentication.
 */
// #715: Explicit class-level guard
@ApiTags('Import')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard)
@Controller()
@ApiExtraModels(ImportOptionsDto, ImportFromJsonDto, ImportFromUrlDto, ValidateImportDto)
export class ImportController {
  constructor(private readonly importService: ImportService) {}

  /**
   * Import from multipart file upload
   */
  @Post('canvas/:id/import')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_IMPORT_FILE_SIZE_BYTES,
      },
      fileFilter: (req, file, cb) => {
        const allowedMimes = ['application/json', 'text/plain', 'application/xml', 'text/xml'];
        const allowedExts = ['.json', '.canvas', '.excalidraw', '.drawio', '.xml'];

        const nameParts = file.originalname.toLowerCase().split('.');
        // 확장자가 없는 파일(점이 없거나 이름 자체가 점으로 시작하는 경우) 거부
        if (nameParts.length < 2) {
          return cb(
            new BadRequestException(
              'Invalid file type. Allowed: .json, .canvas, .excalidraw, .drawio, .xml',
            ),
            false,
          );
        }
        const ext = nameParts.pop();
        const isAllowedExt = allowedExts.some(e => e === `.${ext}`);
        const isAllowedMime = allowedMimes.includes(file.mimetype);

        if (isAllowedExt || isAllowedMime) {
          cb(null, true);
        } else {
          cb(
            new BadRequestException(
              'Invalid file type. Allowed: .json, .canvas, .excalidraw, .drawio, .xml',
            ),
            false,
          );
        }
      },
    }),
  )
  @ApiOperation({
    summary: 'Import from file',
    description:
      'Imports canvas data from an uploaded file. Supports JSON Canvas, Excalidraw, and Draw.io formats.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Target canvas UUID',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'File to import (.json, .canvas, .excalidraw, .drawio)',
        },
        mergeStrategy: {
          type: 'string',
          enum: ['replace', 'merge', 'append'],
          description: 'How to merge with existing content',
          default: 'replace',
        },
      },
    },
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Import successful',
    type: ImportResultDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid file or format',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Internal server error during import',
  })
  async importFromFile(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() options: ImportOptionsDto,
  ): Promise<ImportResultDto> {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    // 방어적 파일 크기 재검증 (multer limits 우회 방지)
    if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
      throw new BadRequestException(`File size exceeds ${MAX_IMPORT_FILE_SIZE_LABEL} limit`);
    }

    // 방어적 MIME 타입 재검증
    const allowedMimes = ['application/json', 'text/plain', 'application/xml', 'text/xml'];
    const allowedExts = ['.json', '.canvas', '.excalidraw', '.drawio', '.xml'];
    const nameParts = file.originalname.toLowerCase().split('.');
    const ext = nameParts.length >= 2 ? `.${nameParts.pop()}` : '';
    if (!allowedExts.includes(ext) && !allowedMimes.includes(file.mimetype)) {
      throw new BadRequestException(
        'Invalid file type. Allowed: .json, .canvas, .excalidraw, .drawio, .xml',
      );
    }

    return this.importService.importFromFile(id, userId, file, options);
  }

  /**
   * Import from JSON body
   */
  @Post('canvas/:id/import/json')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Import from JSON',
    description:
      'Imports canvas data from JSON in the request body. Auto-detects format (JSON Canvas, Excalidraw, etc.).',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Target canvas UUID',
  })
  @ApiBody({ type: ImportFromJsonDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Import successful',
    type: ImportResultDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid JSON data',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Internal server error during import',
  })
  async importFromJson(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ImportFromJsonDto,
  ): Promise<ImportResultDto> {
    return this.importService.importFromJSON(id, userId, dto.data, dto);
  }

  /**
   * Import from URL
   */
  @Post('canvas/:id/import/url')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Import from URL',
    description: 'Fetches canvas data from a URL and imports it. URL must return valid JSON.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Target canvas UUID',
  })
  @ApiBody({ type: ImportFromUrlDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Import successful',
    type: ImportResultDto,
  })
  @ApiResponse({
    status: HttpStatus.BAD_REQUEST,
    description: 'Invalid URL or failed to fetch',
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  @ApiResponse({
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    description: 'Internal server error during import',
  })
  async importFromUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ImportFromUrlDto,
  ): Promise<ImportResultDto> {
    // #970: SSRF protection — validate URL scheme, block private/metadata hosts,
    // enforce 5s timeout before any network access.
    const parsed = await assertSafeUrl(dto.url);

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      let response: Response;
      try {
        response = await fetch(parsed.toString(), { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        throw new BadRequestException(`Failed to fetch from URL: ${response.status}`);
      }

      const data = await response.json();
      return this.importService.importFromJSON(id, userId, data, dto);
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Failed to import from URL: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  /**
   * Get import history for a canvas
   */
  @Get('canvas/:id/import/history')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Get import history',
    description: 'Returns the import history for a canvas, showing all previous import operations.',
  })
  @ApiParam({
    name: 'id',
    type: 'string',
    format: 'uuid',
    description: 'Canvas UUID',
  })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Import history retrieved',
    type: ImportHistoryListDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  @ApiResponse({
    status: HttpStatus.NOT_FOUND,
    description: 'Canvas not found or no access',
  })
  async getImportHistory(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') userId: string,
  ): Promise<ImportHistoryListDto> {
    return this.importService.getImportHistory(id, userId);
  }

  /**
   * Validate import data without importing
   */
  @Post('canvas/import/validate')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validate import data',
    description:
      'Validates import data without actually importing it. Returns validation errors and a preview of the import result.',
  })
  @ApiBody({ type: ValidateImportDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Validation result',
    type: ValidationResultDto,
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized - missing or invalid JWT token',
  })
  async validateImport(@Body() dto: ValidateImportDto): Promise<ValidationResultDto> {
    return this.importService.validateImport(dto.data, dto.format);
  }
}
