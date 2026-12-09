import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule } from '@nestjs/config';
import { Canvas } from '../../entities/canvas.entity';
import { ShareLink } from '../../entities/share-link.entity';
import { OgImageService } from './og-image.service';
import { OgImageController } from './og-image.controller';
import { SitemapController } from './sitemap.controller';
import {
  OG_IMAGE_CANVAS_REPOSITORY,
  OG_IMAGE_SHARE_LINK_REPOSITORY,
  TypeOrmOgImageCanvasRepository,
  TypeOrmOgImageShareLinkRepository,
} from './repositories';

@Module({
  imports: [TypeOrmModule.forFeature([Canvas, ShareLink]), ConfigModule],
  controllers: [OgImageController, SitemapController],
  providers: [
    OgImageService,
    { provide: OG_IMAGE_CANVAS_REPOSITORY, useClass: TypeOrmOgImageCanvasRepository },
    { provide: OG_IMAGE_SHARE_LINK_REPOSITORY, useClass: TypeOrmOgImageShareLinkRepository },
  ],
  exports: [OgImageService],
})
export class OgImageModule {}
