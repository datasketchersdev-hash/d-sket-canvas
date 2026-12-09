import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schemas ─────────────────────────────────────────────────────────────────

export const RefreshTokenSchema = z.object({
  refreshToken: z.string(),
});

// ─── Input DTO ────────────────────────────────────────────────────────────────

export class RefreshTokenDto extends createZodDto(RefreshTokenSchema) {}

export class LogoutDto extends createZodDto(RefreshTokenSchema.partial()) {}

// ─── Response DTOs (no validation needed) ────────────────────────────────────

export class TokensDto {
  accessToken: string;
  refreshToken: string;
}

export class AuthResponseDto extends TokensDto {
  user: {
    id: string;
    email: string;
    name: string;
    avatar?: string | null;
  };
}
