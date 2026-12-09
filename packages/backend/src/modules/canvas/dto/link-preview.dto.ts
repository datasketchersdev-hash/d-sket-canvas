import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const LinkPreviewQuerySchema = z.object({
  url: z.string().url({ message: 'url must be a valid URL' }),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class LinkPreviewQueryDto extends createZodDto(LinkPreviewQuerySchema) {}

// ─── Response DTO ─────────────────────────────────────────────────────────────

export class LinkPreviewResponseDto {
  url: string;
  title?: string | undefined;
  description?: string | undefined;
  image?: string | undefined;
  favicon?: string | undefined;
  siteName?: string | undefined;
  type?: string | undefined;
}
