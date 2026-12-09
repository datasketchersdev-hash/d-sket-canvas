import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';
import type { ZodSchema } from 'zod';

@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodSchema) {}

  transform(value: unknown) {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const issues = result.error.issues ?? [];
      throw new BadRequestException({
        message: 'Validation failed',
        errors: issues.map((e) => ({
          field: (e.path as (string | number)[]).join('.'),
          message: (e as { message: string }).message,
        })),
      });
    }
    return result.data;
  }
}
