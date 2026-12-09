import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

// ─── Schema ───────────────────────────────────────────────────────────────────

export const LoginSchema = z.object({
  email: z.string().email({ message: 'Please provide a valid email address' }),
  password: z.string().min(8, { message: 'Password must be at least 8 characters long' }),
});

// ─── DTO ──────────────────────────────────────────────────────────────────────

export class LoginDto extends createZodDto(LoginSchema) {}
