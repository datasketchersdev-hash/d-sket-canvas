import { HttpException } from '@nestjs/common';
import { ErrorCode } from './error-codes';

/**
 * BusinessException
 *
 * A typed HTTP exception that carries an `errorCode` for i18n translation on the frontend.
 * Use this instead of bare `HttpException` / `ForbiddenException` / etc. when the error
 * should surface a specific, translatable code.
 *
 * @example
 * throw new BusinessException(ErrorCode.CANVAS_ACCESS_DENIED, 'Canvas access denied', 403);
 */
export class BusinessException extends HttpException {
  public readonly errorCode: ErrorCode;

  constructor(
    errorCode: ErrorCode,
    message: string,
    statusCode: number = 400,
    extra?: Record<string, unknown>,
  ) {
    super(
      {
        statusCode,
        message,
        errorCode,
        error: errorCode,
        ...extra,
      },
      statusCode,
    );
    this.errorCode = errorCode;
  }
}
