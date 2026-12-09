import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { StorageService } from '../../../common/storage/storage.service';
import { CanvasStatus } from '../../../entities/canvas.entity';
import { ShareLinkRole } from '../../../entities/share-link.entity';
import { OgImageService } from '../../og-image/og-image.service';
import {
  OG_IMAGE_CANVAS_REPOSITORY,
  OG_IMAGE_SHARE_LINK_REPOSITORY,
} from '../../og-image/repositories';
import { PermissionService } from '../../permission';
import {
  SHARE_LINK_REPOSITORY,
  SHARING_CANVAS_REPOSITORY,
  SHARING_PERMISSION_REPOSITORY,
  SHARING_TEAM_REPOSITORY,
  SHARING_USER_REPOSITORY,
} from '../repositories';
import { SharingService } from '../sharing.service';

describe('Public access to a deleted canvas', () => {
  const canvas = {
    id: 'sample-canvas',
    name: 'Sample canvas',
    description: 'Sample description',
    nodes: [{ id: 'sample-node', text: 'A private note' }],
    edges: [],
    isPublic: true,
    thumbnailUrl: 'og-thumbnails/sample.png',
    status: CanvasStatus.ACTIVE,
  };
  const link = {
    id: 'sample-share',
    token: 'sample-token',
    canvasId: canvas.id,
    canvas,
    isActive: true,
    expiresAt: null,
    passwordHash: null,
    maxUses: null,
    useCount: 0,
    role: ShareLinkRole.VIEWER,
  };

  const canvasRepository = { findOne: jest.fn(), update: jest.fn() };
  const linkRepository = { findOne: jest.fn(), atomicIncrementUseCount: jest.fn() };
  const storage = { getSignedUrl: jest.fn(), uploadBuffer: jest.fn() };
  let sharing: SharingService;
  let og: OgImageService;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        SharingService,
        OgImageService,
        ConfigService,
        EventEmitter2,
        { provide: PermissionService, useValue: {} },
        { provide: SHARING_CANVAS_REPOSITORY, useValue: canvasRepository },
        { provide: SHARE_LINK_REPOSITORY, useValue: linkRepository },
        { provide: SHARING_PERMISSION_REPOSITORY, useValue: {} },
        { provide: SHARING_TEAM_REPOSITORY, useValue: {} },
        { provide: SHARING_USER_REPOSITORY, useValue: {} },
        { provide: OG_IMAGE_CANVAS_REPOSITORY, useValue: canvasRepository },
        { provide: OG_IMAGE_SHARE_LINK_REPOSITORY, useValue: linkRepository },
        { provide: StorageService, useValue: storage },
      ],
    }).compile();
    sharing = module.get(SharingService);
    og = module.get(OgImageService);
  });

  it.each(['getShareViewer', 'accessShareLink', 'verifyShareLinkPassword'] as const)(
    '%s returns the existing not-found response before updating link usage',
    async method => {
      const deletedLink = { ...link, canvas: { ...canvas, status: CanvasStatus.DELETED } };
      if (method === 'verifyShareLinkPassword') {
        linkRepository.findOne.mockResolvedValue({ ...deletedLink, passwordHash: 'example-hash' });
        await expect(sharing.verifyShareLinkPassword(link.token, { password: 'example' })).rejects.toBeInstanceOf(NotFoundException);
      } else {
        linkRepository.findOne.mockResolvedValue(deletedLink);
        await expect(sharing[method](link.token)).rejects.toBeInstanceOf(NotFoundException);
      }
      expect(linkRepository.atomicIncrementUseCount).not.toHaveBeenCalled();
    },
  );

  it('continues serving share data and OG link metadata for an available canvas', async () => {
    linkRepository.findOne.mockResolvedValue(link);
    await expect(sharing.getShareViewer(link.token)).resolves.toMatchObject({ canvasId: canvas.id, nodes: canvas.nodes });
    expect(linkRepository.atomicIncrementUseCount).toHaveBeenCalledWith(link.id, link.maxUses);
    await expect(og.findShareLinkWithCanvas(link.token)).resolves.toMatchObject({ canvas: { name: canvas.name } });
  });

  it('hides the OG metadata for a deleted canvas even while its share link is active', async () => {
    linkRepository.findOne.mockResolvedValue({ ...link, canvas: { ...canvas, status: CanvasStatus.DELETED } });
    await expect(og.findShareLinkWithCanvas(link.token)).resolves.toBeNull();
    expect(linkRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ canvas: expect.objectContaining({ status: true }) }),
    }));
  });

  it.each(['getThumbnailUrl', 'generateBrandedOgImage', 'generateThumbnail'] as const)(
    '%s does not serve or regenerate deleted canvas thumbnails',
    async method => {
      canvasRepository.findOne.mockResolvedValue({ ...canvas, status: CanvasStatus.DELETED });
      await expect(og[method](canvas.id)).rejects.toBeInstanceOf(NotFoundException);
      expect(canvasRepository.findOne).toHaveBeenCalledWith(expect.objectContaining({
        select: expect.objectContaining({ status: true }),
      }));
      expect(storage.getSignedUrl).not.toHaveBeenCalled();
      expect(storage.uploadBuffer).not.toHaveBeenCalled();
      expect(canvasRepository.update).not.toHaveBeenCalled();
    },
  );
});
