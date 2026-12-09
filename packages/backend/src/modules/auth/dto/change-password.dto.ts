import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const ChangePasswordSchema = z.object({
  currentPassword: z
    .string()
    .min(1, { message: '현재 비밀번호를 입력해 주세요' }),
  newPassword: z
    .string()
    .min(8, { message: '비밀번호는 최소 8자 이상이어야 합니다' })
    .max(100, { message: '비밀번호는 100자를 초과할 수 없습니다' })
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
      message: '비밀번호는 영문 대/소문자와 숫자를 각각 1자 이상 포함해야 합니다',
    }),
});

export class ChangePasswordDto extends createZodDto(ChangePasswordSchema) {}
