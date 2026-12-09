import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import * as Sentry from '@sentry/nestjs';
import { isRecord, isStringOrStringArray, toSafeString } from '../guards/type-guards';
import { BusinessException } from '../errors/business.exception';
import { ErrorCode } from '../errors/error-codes';
import { safeRequestPath } from '../utils/safe-request-path';

export interface ErrorResponse {
  statusCode: number;
  message: string | string[];
  error: string;
  errorCode?: string;
  timestamp: string;
  path: string;
  method: string;
  requestId?: string;
  [key: string]: unknown;
}

/**
 * Maps HTTP status codes to generic ErrorCode values as a fallback
 * when the exception is not a BusinessException.
 *
 * Domain-specific services should throw BusinessException with a typed ErrorCode
 * (e.g. FOLDER_NOT_FOUND, WORKSPACE_ACCESS_DENIED) instead of relying on this map.
 * (#106)
 */
const STATUS_TO_ERROR_CODE: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.ACCESS_DENIED, // was CANVAS_ACCESS_DENIED (#106)
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND, // was CANVAS_NOT_FOUND (#106)
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT, // new (#106)
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.VALIDATION_ERROR,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RATE_LIMIT_EXCEEDED,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ErrorCode.VALIDATION_ERROR,
  [HttpStatus.BAD_REQUEST]: ErrorCode.VALIDATION_ERROR,
  [HttpStatus.INTERNAL_SERVER_ERROR]: ErrorCode.INTERNAL_ERROR,
};

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const path = safeRequestPath(request.originalUrl ?? request.url);

    let status: number;
    let message: string | string[];
    let error: string;
    let errorCode: string | undefined;
    let extra: Record<string, unknown> = {};

    if (exception instanceof BusinessException) {
      // Typed business error — errorCode is always set
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse() as Record<string, unknown>;
      message = isStringOrStringArray(exceptionResponse.message)
        ? exceptionResponse.message
        : exception.message;
      error = exception.errorCode;
      errorCode = exception.errorCode;

      // Carry through any extra fields (e.g. requiredCredits, currentBalance)
      const {
        statusCode: _s,
        message: _m,
        errorCode: _e,
        error: _err,
        ...rest
      } = exceptionResponse;
      extra = rest;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (isRecord(exceptionResponse)) {
        message = isStringOrStringArray(exceptionResponse.message)
          ? exceptionResponse.message
          : exception.message;
        // error 필드가 비어있거나 없는 경우 exception.name으로 폴백
        const rawError = toSafeString(exceptionResponse.error, '');
        error = rawError || exception.name || 'HttpException';

        // Preserve errorCode if already set on the raw response (e.g. manually built HttpException)
        if (typeof exceptionResponse.errorCode === 'string') {
          errorCode = exceptionResponse.errorCode;
        } else {
          errorCode = STATUS_TO_ERROR_CODE[status];
        }

        // Carry through any extra fields from raw HttpException
        const {
          statusCode: _s,
          message: _m,
          error: _err,
          errorCode: _ec,
          ...rest
        } = exceptionResponse;
        extra = rest as Record<string, unknown>;
      } else {
        message = exception.message || 'An error occurred';
        error = exception.name || 'HttpException';
        errorCode = STATUS_TO_ERROR_CODE[status];
      }
    } else if (exception instanceof Error && isRecord(exception) &&
      exception.type === 'entity.too.large' && exception.status === HttpStatus.PAYLOAD_TOO_LARGE) {
      status = HttpStatus.PAYLOAD_TOO_LARGE;
      message = 'Request body exceeds the allowed size';
      error = 'Payload Too Large';
      errorCode = ErrorCode.VALIDATION_ERROR;
    } else if (exception instanceof Error) {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'Internal server error';
      error = 'InternalServerError';
      errorCode = ErrorCode.INTERNAL_ERROR;
    } else {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = 'Internal server error';
      error = 'UnknownError';
      errorCode = ErrorCode.INTERNAL_ERROR;
    }

    if (status >= 500) {
      // Provider errors and database exceptions can repeat input and credentials.
      Sentry.captureException(new Error(`HTTP request failed (${status})`), {
        extra: { url: path, method: request.method },
      });
    }

    const errorResponse: ErrorResponse = {
      statusCode: status,
      message,
      error,
      ...(errorCode ? { errorCode } : {}),
      ...extra,
      timestamp: new Date().toISOString(),
      path,
      method: request.method,
      ...((request.headers['x-request-id'] as string | undefined)
        ? { requestId: request.headers['x-request-id'] as string }
        : {}),
    };

    // Log 4xx at warn level (client errors), 5xx at error level (server errors)
    const logLine = `${request.method} ${path} - ${status}`;
    if (status >= 500) {
      this.logger.error(logLine);
    } else {
      this.logger.warn(logLine);
    }

    // Check if headers have already been sent (e.g., SSE streams)
    if (response.headersSent) {
      this.logger.warn(
        `Cannot send error response - headers already sent for ${request.method} ${path}`,
      );
      return;
    }

    response.status(status).json(errorResponse);
  }
}
