import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, IsNull, DataSource } from 'typeorm';
import { MetricsService } from '../../common/metrics/metrics.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

import { FileService } from './file.service';
import { File, FileType, FileStatus } from '../../entities/file.entity';
import { Thumbnail, ThumbnailSize, ThumbnailFormat } from '../../entities/thumbnail.entity';
import { StorageService } from '../../common/storage/storage.service';
import { PlanLimitService } from '../subscription/plan-limit.service';
import { UploadFileDto, ListFilesQueryDto } from './dto';

describe('FileService', () => {
  let service: FileService;
  let fileRepository: jest.Mocked<Repository<File>>;
  let thumbnailRepository: jest.Mocked<Repository<Thumbnail>>;
  let storageService: jest.Mocked<StorageService>;

  const mockUserId = 'user-123';
  const mockFileId = 'file-123';
  const mockCanvasId = 'canvas-123';

  const mockFile = {
    id: mockFileId,
    filename: 'abc123.png',
    originalName: 'test-image.png',
    mimeType: 'image/png',
    type: FileType.IMAGE,
    size: 102400,
    path: 'uploads/user-123/abc123.png',
    hash: 'a1b2c3d4e5f6',
    userId: mockUserId,
    canvasId: mockCanvasId,
    width: 1920,
    height: 1080,
    duration: null,
    status: FileStatus.COMPLETED,
    metadata: { format: 'png' },
    publicUrl: null,
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    thumbnails: [],
  } as Partial<File> as File;

  const mockMulterFile = {
    fieldname: 'file',
    originalname: 'test-image.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: 102400,
    buffer: Buffer.from('fake-image-data'),
    destination: '',
    filename: '',
    path: '',
  } as Express.Multer.File;

  beforeEach(async () => {
    const mockFileRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      findAndCount: jest.fn(),
      find: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    };

    const mockThumbnailRepository = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
    };

    const mockStorageService = {
      uploadBuffer: jest.fn(),
      getSignedUrl: jest.fn(),
      delete: jest.fn(),
    };

    const mockDataSource = {
      transaction: jest
        .fn()
        .mockImplementation(async (fn: (manager: unknown) => Promise<unknown>) =>
          fn({
            getRepository: jest.fn().mockReturnValue(mockFileRepository),
          }),
        ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FileService,
        { provide: getRepositoryToken(File), useValue: mockFileRepository },
        { provide: getRepositoryToken(Thumbnail), useValue: mockThumbnailRepository },
        { provide: StorageService, useValue: mockStorageService },
        { provide: DataSource, useValue: mockDataSource },
        { provide: MetricsService, useValue: { recordStorageQuotaCheckBypass: jest.fn() } },
        {
          provide: PlanLimitService,
          useValue: {
            getFeatures: jest.fn().mockResolvedValue({
              maxCanvasesPerWorkspace: -1,
              maxTeamMembers: -1,
              maxWorkspaces: -1,
              maxStorageMb: -1,
            }),
          },
        },
      ],
    }).compile();

    service = module.get<FileService>(FileService);
    fileRepository = module.get(getRepositoryToken(File));
    thumbnailRepository = module.get(getRepositoryToken(Thumbnail));
    storageService = module.get(StorageService);
  });

  describe('uploadFile', () => {
    const uploadDto: UploadFileDto = {
      canvasId: mockCanvasId,
      filename: 'custom-name.png',
    };

    it('should upload a new file successfully', async () => {
      fileRepository.findOne.mockResolvedValue(null); // No duplicate
      fileRepository.create.mockReturnValue(mockFile);
      fileRepository.save.mockResolvedValue(mockFile);
      storageService.uploadBuffer.mockResolvedValue({
        key: 'uploads/user-123/abc123.png',
        filename: 'abc123.png',
        size: 102400,
        mimeType: 'image/png',
        uploadedAt: new Date(),
        url: 'https://storage.example.com/file.png',
      });
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(mockMulterFile, mockUserId, uploadDto);

      expect(result).toHaveProperty('file');
      expect(result).toHaveProperty('isDuplicate', false);
      expect(result).toHaveProperty('url');
      expect(fileRepository.create).toHaveBeenCalled();
      expect(fileRepository.save).toHaveBeenCalled();
      expect(storageService.uploadBuffer).toHaveBeenCalled();
    });

    it('should return existing file when duplicate detected', async () => {
      const existingFile = { ...mockFile };
      fileRepository.findOne.mockResolvedValue(existingFile);
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(mockMulterFile, mockUserId, uploadDto);

      expect(result.isDuplicate).toBe(true);
      expect(result.file.id).toBe(mockFileId);
      expect(fileRepository.save).not.toHaveBeenCalled();
      expect(storageService.uploadBuffer).not.toHaveBeenCalled();
    });

    it('should throw BadRequestException when no file provided', async () => {
      await expect(service.uploadFile(undefined as any, mockUserId, uploadDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when file size exceeds limit', async () => {
      const largeFile = {
        ...mockMulterFile,
        size: 51 * 1024 * 1024, // 51MB
      };

      await expect(service.uploadFile(largeFile, mockUserId, uploadDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when file type not allowed', async () => {
      const unsupportedFile = {
        ...mockMulterFile,
        mimetype: 'application/x-executable',
      };

      await expect(service.uploadFile(unsupportedFile, mockUserId, uploadDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should handle image file types correctly', async () => {
      fileRepository.findOne.mockResolvedValue(null);
      fileRepository.create.mockReturnValue({ ...mockFile, type: FileType.IMAGE });
      fileRepository.save.mockResolvedValue({ ...mockFile, type: FileType.IMAGE });
      storageService.uploadBuffer.mockResolvedValue({
        key: 'uploads/user-123/abc123.png',
        filename: 'abc123.png',
        size: 102400,
        mimeType: 'image/png',
        uploadedAt: new Date(),
        url: 'https://storage.example.com/file.png',
      });
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(mockMulterFile, mockUserId, uploadDto);

      expect(result.file.type).toBe(FileType.IMAGE);
    });

    it('should handle video file types correctly', async () => {
      const videoFile = {
        ...mockMulterFile,
        mimetype: 'video/mp4',
        originalname: 'test-video.mp4',
      };

      fileRepository.findOne.mockResolvedValue(null);
      fileRepository.create.mockReturnValue({ ...mockFile, type: FileType.VIDEO });
      fileRepository.save.mockResolvedValue({ ...mockFile, type: FileType.VIDEO });
      storageService.uploadBuffer.mockResolvedValue({
        key: 'uploads/user-123/abc123.mp4',
        filename: 'abc123.mp4',
        size: 102400,
        mimeType: 'video/mp4',
        uploadedAt: new Date(),
        url: 'https://storage.example.com/file.mp4',
      });
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(videoFile, mockUserId, uploadDto);

      expect(result.file.type).toBe(FileType.VIDEO);
    });

    it('should handle document file types correctly', async () => {
      const docFile = {
        ...mockMulterFile,
        mimetype: 'application/pdf',
        originalname: 'test-doc.pdf',
      };

      fileRepository.findOne.mockResolvedValue(null);
      fileRepository.create.mockReturnValue({ ...mockFile, type: FileType.DOCUMENT });
      fileRepository.save.mockResolvedValue({ ...mockFile, type: FileType.DOCUMENT });
      storageService.uploadBuffer.mockResolvedValue({
        key: 'uploads/user-123/abc123.pdf',
        filename: 'abc123.pdf',
        size: 102400,
        mimeType: 'application/pdf',
        uploadedAt: new Date(),
        url: 'https://storage.example.com/file.pdf',
      });
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(docFile, mockUserId, uploadDto);

      expect(result.file.type).toBe(FileType.DOCUMENT);
    });

    it('should upload file without canvasId', async () => {
      const dtoWithoutCanvas: UploadFileDto = {};

      fileRepository.findOne.mockResolvedValue(null);
      fileRepository.create.mockReturnValue({ ...mockFile, canvasId: null });
      fileRepository.save.mockResolvedValue({ ...mockFile, canvasId: null });
      storageService.uploadBuffer.mockResolvedValue({
        key: 'uploads/user-123/abc123.png',
        filename: 'abc123.png',
        size: 102400,
        mimeType: 'image/png',
        uploadedAt: new Date(),
        url: 'https://storage.example.com/file.png',
      });
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const result = await service.uploadFile(mockMulterFile, mockUserId, dtoWithoutCanvas);

      expect(result.file.canvasId).toBeUndefined();
    });
  });

  describe('getFile', () => {
    it('should return file by id', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);

      const result = await service.getFile(mockFileId, mockUserId);

      expect(result).toBeDefined();
      expect(result.id).toBe(mockFileId);
      expect(fileRepository.findOne).toHaveBeenCalledWith({
        where: { id: mockFileId, userId: mockUserId, deletedAt: IsNull() },
        relations: ['thumbnails'],
      });
    });

    it('should throw NotFoundException when file not found', async () => {
      fileRepository.findOne.mockResolvedValue(null);

      await expect(service.getFile(mockFileId, mockUserId)).rejects.toThrow(NotFoundException);
    });

    it('should include thumbnails in response', async () => {
      const fileWithThumbnails = {
        ...mockFile,
        thumbnails: [
          {
            id: 'thumb-1',
            size: ThumbnailSize.SMALL,
            width: 150,
            height: 150,
            format: ThumbnailFormat.WEBP,
            fileSize: 5000,
          } as Thumbnail,
        ],
      };
      fileRepository.findOne.mockResolvedValue(fileWithThumbnails);

      const result = await service.getFile(mockFileId, mockUserId);

      expect(result.thumbnails).toHaveLength(1);
      expect(result.thumbnails![0].size).toBe(ThumbnailSize.SMALL);
    });
  });

  describe('listFiles', () => {
    const query: ListFilesQueryDto = {
      page: 1,
      limit: 20,
    };

    it('should return paginated list of files', async () => {
      fileRepository.findAndCount.mockResolvedValue([[mockFile], 1]);

      const result = await service.listFiles(mockUserId, query);

      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);
      expect(result.totalPages).toBe(1);
    });

    it('should filter by canvasId', async () => {
      const queryWithCanvas: ListFilesQueryDto = {
        ...query,
        canvasId: mockCanvasId,
      };
      fileRepository.findAndCount.mockResolvedValue([[mockFile], 1]);

      await service.listFiles(mockUserId, queryWithCanvas);

      expect(fileRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            canvasId: mockCanvasId,
          }),
        }),
      );
    });

    it('should filter by file type', async () => {
      const queryWithType: ListFilesQueryDto = {
        ...query,
        type: FileType.IMAGE,
      };
      fileRepository.findAndCount.mockResolvedValue([[mockFile], 1]);

      await service.listFiles(mockUserId, queryWithType);

      expect(fileRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            type: FileType.IMAGE,
          }),
        }),
      );
    });

    it('should filter by mimeType', async () => {
      const queryWithMime: ListFilesQueryDto = {
        ...query,
        mimeType: 'image/png',
      };
      fileRepository.findAndCount.mockResolvedValue([[mockFile], 1]);

      await service.listFiles(mockUserId, queryWithMime);

      expect(fileRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            mimeType: 'image/png',
          }),
        }),
      );
    });

    it('should handle pagination correctly', async () => {
      const queryPage2: ListFilesQueryDto = {
        page: 2,
        limit: 10,
      };
      fileRepository.findAndCount.mockResolvedValue([[], 0]);

      const result = await service.listFiles(mockUserId, queryPage2);

      expect(fileRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
        }),
      );
    });

    it('should limit maximum items per page to 100', async () => {
      const queryLargeLimit: ListFilesQueryDto = {
        page: 1,
        limit: 200,
      };
      fileRepository.findAndCount.mockResolvedValue([[], 0]);

      await service.listFiles(mockUserId, queryLargeLimit);

      expect(fileRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 100,
        }),
      );
    });

    it('should calculate total pages correctly', async () => {
      fileRepository.findAndCount.mockResolvedValue([[mockFile, mockFile, mockFile], 25]);

      const result = await service.listFiles(mockUserId, { page: 1, limit: 10 });

      expect(result.totalPages).toBe(3);
    });
  });

  describe('deleteFile', () => {
    it('should soft delete file successfully', async () => {
      const fileToDelete = { ...mockFile };
      fileRepository.findOne.mockResolvedValue(fileToDelete);
      fileRepository.save.mockResolvedValue({ ...fileToDelete, deletedAt: new Date() });
      storageService.delete.mockResolvedValue(true);

      await service.deleteFile(mockFileId, mockUserId);

      expect(fileRepository.findOne).toHaveBeenCalledWith({
        where: { id: mockFileId, userId: mockUserId, deletedAt: IsNull() },
      });
      expect(fileRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          deletedAt: expect.any(Date),
        }),
      );
    });

    it('should throw NotFoundException when file not found', async () => {
      fileRepository.findOne.mockResolvedValue(null);

      await expect(service.deleteFile(mockFileId, mockUserId)).rejects.toThrow(NotFoundException);
    });

    it('should call storage service to delete file', async () => {
      const fileToDelete = { ...mockFile };
      fileRepository.findOne.mockResolvedValue(fileToDelete);
      fileRepository.save.mockResolvedValue({ ...fileToDelete, deletedAt: new Date() });
      storageService.delete.mockResolvedValue(true);

      await service.deleteFile(mockFileId, mockUserId);

      expect(storageService.delete).toHaveBeenCalledWith(mockFile.path);
    });

    it('should not throw error when storage deletion fails', async () => {
      const fileToDelete = { ...mockFile };
      fileRepository.findOne.mockResolvedValue(fileToDelete);
      fileRepository.save.mockResolvedValue({ ...fileToDelete, deletedAt: new Date() });
      storageService.delete.mockRejectedValue(new Error('Storage error'));

      await expect(service.deleteFile(mockFileId, mockUserId)).resolves.not.toThrow();
    });
  });

  describe('getDownloadUrl', () => {
    it('should generate presigned URL for file download', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      storageService.getSignedUrl.mockResolvedValue('https://signed.download.url');

      const result = await service.getDownloadUrl(mockFileId, mockUserId);

      expect(result).toHaveProperty('url');
      expect(result).toHaveProperty('expiresAt');
      expect(result.url).toBe('https://signed.download.url');
      expect(storageService.getSignedUrl).toHaveBeenCalledWith(mockFile.path, 3600);
    });

    it('should throw NotFoundException when file not found', async () => {
      fileRepository.findOne.mockResolvedValue(null);

      await expect(service.getDownloadUrl(mockFileId, mockUserId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should support custom expiration time', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const customExpiry = 7200;
      await service.getDownloadUrl(mockFileId, mockUserId, customExpiry);

      expect(storageService.getSignedUrl).toHaveBeenCalledWith(mockFile.path, customExpiry);
    });

    it('should calculate expiration date correctly', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      storageService.getSignedUrl.mockResolvedValue('https://signed.url');

      const beforeTime = Date.now();
      const result = await service.getDownloadUrl(mockFileId, mockUserId, 3600);
      const afterTime = Date.now();

      const expectedExpiry = beforeTime + 3600 * 1000;
      const actualExpiry = result.expiresAt.getTime();

      expect(actualExpiry).toBeGreaterThanOrEqual(expectedExpiry);
      expect(actualExpiry).toBeLessThanOrEqual(afterTime + 3600 * 1000);
    });
  });

  describe('getThumbnail', () => {
    const mockThumbnail = {
      id: 'thumb-123',
      fileId: mockFileId,
      size: ThumbnailSize.MEDIUM,
      path: 'thumbnails/user-123/file-123/medium.webp',
      width: 400,
      height: 400,
      format: ThumbnailFormat.WEBP,
      fileSize: 15000,
      publicUrl: null,
      generatedAt: new Date(),
      createdAt: new Date(),
    } as Partial<Thumbnail> as Thumbnail;

    it('should return thumbnail for file', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      thumbnailRepository.findOne.mockResolvedValue(mockThumbnail);
      storageService.getSignedUrl.mockResolvedValue('https://thumbnail.url');

      const result = await service.getThumbnail(mockFileId, mockUserId, ThumbnailSize.MEDIUM);

      expect(result).toBeDefined();
      expect(result.size).toBe(ThumbnailSize.MEDIUM);
      expect(result.url).toBe('https://thumbnail.url');
    });

    it('should throw NotFoundException when file not found', async () => {
      fileRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getThumbnail(mockFileId, mockUserId, ThumbnailSize.MEDIUM),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException when thumbnail not found', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      thumbnailRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getThumbnail(mockFileId, mockUserId, ThumbnailSize.MEDIUM),
      ).rejects.toThrow(NotFoundException);
    });

    it('should support different thumbnail sizes', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      thumbnailRepository.findOne.mockResolvedValue({
        ...mockThumbnail,
        size: ThumbnailSize.SMALL,
      });
      storageService.getSignedUrl.mockResolvedValue('https://thumbnail.url');

      const result = await service.getThumbnail(mockFileId, mockUserId, ThumbnailSize.SMALL);

      expect(result.size).toBe(ThumbnailSize.SMALL);
    });

    it('should default to MEDIUM size when not specified', async () => {
      fileRepository.findOne.mockResolvedValue(mockFile);
      thumbnailRepository.findOne.mockResolvedValue(mockThumbnail);
      storageService.getSignedUrl.mockResolvedValue('https://thumbnail.url');

      await service.getThumbnail(mockFileId, mockUserId);

      expect(thumbnailRepository.findOne).toHaveBeenCalledWith({
        where: { fileId: mockFileId, size: ThumbnailSize.MEDIUM },
      });
    });
  });
});
