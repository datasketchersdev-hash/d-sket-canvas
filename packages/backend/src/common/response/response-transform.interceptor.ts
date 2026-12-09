import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
  SetMetadata,
  CustomDecorator,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { isSSERequest } from '../sse/sse-request.util';

/**
 * Metadata keys
 */
export const SPARSE_FIELDSET_KEY = 'sparse_fieldset';
export const STRIP_NULLS_KEY = 'strip_nulls';

/**
 * @SparseFieldset Decorator
 *
 * Enable field selection for a route.
 * Clients can use ?fields=id,name,email to select specific fields.
 *
 * @param allowedFields - Optional list of allowed fields to select
 *
 * @example
 * ```typescript
 * @SparseFieldset(['id', 'name', 'email', 'avatar'])
 * @Get('users')
 * getUsers() { ... }
 * ```
 */
export const SparseFieldset = (allowedFields?: string[]): CustomDecorator<string> =>
  SetMetadata(
    SPARSE_FIELDSET_KEY,
    allowedFields === undefined ? { enabled: true } : { enabled: true, allowedFields },
  );

/**
 * @StripNulls Decorator
 *
 * Strip null/undefined values from response.
 *
 * @example
 * ```typescript
 * @StripNulls()
 * @Get('config')
 * getConfig() { ... }
 * ```
 */
export const StripNulls = (): CustomDecorator<string> => SetMetadata(STRIP_NULLS_KEY, true);

/**
 * Field selection configuration
 */
interface FieldsetConfig {
  enabled: boolean;
  allowedFields?: string[];
}

/**
 * Strip null and undefined values from an object recursively
 *
 * @param obj - Object to strip
 * @param maxDepth - Maximum recursion depth
 * @returns Object without null/undefined values
 */
function stripNullValues<T>(obj: T, maxDepth: number = 10): T {
  if (maxDepth <= 0 || obj === null || obj === undefined) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj
      .map(item => stripNullValues(item, maxDepth - 1))
      .filter(item => item !== null && item !== undefined) as T;
  }

  if (typeof obj === 'object' && !(obj instanceof Date)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== null && value !== undefined) {
        result[key] = stripNullValues(value, maxDepth - 1);
      }
    }
    return result as T;
  }

  return obj;
}

/**
 * Select specific fields from an object
 *
 * @param obj - Source object
 * @param fields - Fields to select
 * @param allowedFields - Optional whitelist of allowed fields
 * @returns Object with only selected fields
 */
function selectFields<T extends Record<string, unknown>>(
  obj: T,
  fields: string[],
  allowedFields?: string[],
): Partial<T> {
  // Filter fields by allowed list if provided
  const validFields = allowedFields ? fields.filter(f => allowedFields.includes(f)) : fields;

  const result: Partial<T> = {};

  for (const field of validFields) {
    // Support nested field selection (e.g., "user.name")
    if (field.includes('.')) {
      const parts = field.split('.');
      let source: Record<string, unknown> = obj;
      let target: Record<string, unknown> = result as Record<string, unknown>;

      for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i];
        if (!part) break;
        if (source[part] === undefined) break;

        if (target[part] === undefined) {
          target[part] = {};
        }
        source = source[part] as Record<string, unknown>;
        target = target[part] as Record<string, unknown>;
      }

      const lastPart = parts[parts.length - 1];
      if (!lastPart) continue;
      if (source[lastPart] !== undefined) {
        target[lastPart] = source[lastPart];
      }
    } else if (obj[field] !== undefined) {
      result[field as keyof T] = obj[field] as T[keyof T];
    }
  }

  return result;
}

/**
 * Apply field selection to response data
 *
 * @param data - Response data
 * @param fields - Fields to select
 * @param config - Field selection configuration
 * @returns Transformed data
 */
function applyFieldSelection<T>(data: T, fields: string[], config: FieldsetConfig): T {
  if (!config.enabled || fields.length === 0) {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map(item => {
      if (typeof item === 'object' && item !== null && !Array.isArray(item)) {
        return selectFields(item as Record<string, unknown>, fields, config.allowedFields);
      }
      return item;
    }) as T;
  }

  if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
    return selectFields(data as Record<string, unknown>, fields, config.allowedFields) as T;
  }

  return data;
}

/**
 * Response Transform Interceptor
 *
 * Transforms API responses with:
 * - Null/undefined value stripping (optional)
 * - Sparse fieldsets (field selection via ?fields=...)
 *
 * @example
 * ```typescript
 * // Apply globally
 * app.useGlobalInterceptors(new ResponseTransformInterceptor());
 *
 * // GET /api/v1/users?fields=id,name,email
 * // Returns only { id, name, email } for each user
 * ```
 */
@Injectable()
export class ResponseTransformInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ResponseTransformInterceptor.name);

  constructor(private readonly reflector?: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();

    // Skip SSE endpoints - they handle their own response format
    if (isSSERequest(request)) {
      return next.handle();
    }

    // Get field selection from query params
    const fieldsParam = request.query.fields as string | undefined;
    const fields = fieldsParam ? fieldsParam.split(',').map(f => f.trim()) : [];

    // Get metadata from decorators
    const fieldsetConfig = this.reflector?.getAllAndOverride<FieldsetConfig>(SPARSE_FIELDSET_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) || { enabled: true };

    const stripNulls =
      this.reflector?.getAllAndOverride<boolean>(STRIP_NULLS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || false;

    return next.handle().pipe(
      map(data => {
        if (data === undefined || data === null) {
          return data;
        }

        let result = data;

        // Apply field selection if fields are specified
        if (fields.length > 0 && fieldsetConfig.enabled) {
          result = applyFieldSelection(result, fields, fieldsetConfig);
          this.logger.debug(`Applied field selection: ${fields.join(', ')}`);
        }

        // Strip null/undefined values if enabled
        if (stripNulls) {
          result = stripNullValues(result);
          this.logger.debug('Stripped null values from response');
        }

        return result;
      }),
    );
  }
}

/**
 * Standard API Response Wrapper
 *
 * Wraps responses in a standard format with metadata.
 */
export interface StandardResponse<T> {
  success: boolean;
  data: T;
  meta?: {
    timestamp: string;
    requestId?: string;
    fields?: string[];
  };
}

/**
 * Standard Response Interceptor
 *
 * Wraps all responses in a standard format.
 */
@Injectable()
export class StandardResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<StandardResponse<unknown>> {
    const request = context.switchToHttp().getRequest<Request>();
    const requestId = request.headers['x-request-id'] as string | undefined;

    const fieldsParam = request.query.fields as string | undefined;
    const fields = fieldsParam ? fieldsParam.split(',').map(f => f.trim()) : undefined;

    return next.handle().pipe(
      map(data => ({
        success: true,
        data,
        meta: {
          timestamp: new Date().toISOString(),
          ...(requestId ? { requestId } : {}),
          ...(fields ? { fields } : {}),
        },
      })),
    );
  }
}
