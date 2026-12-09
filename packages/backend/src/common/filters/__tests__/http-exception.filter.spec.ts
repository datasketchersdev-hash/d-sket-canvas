import { HttpExceptionFilter } from '../http-exception.filter';
import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { BusinessException } from '../../errors/business.exception';
import { ErrorCode } from '../../errors/error-codes';

jest.mock('@sentry/nestjs', () => ({
  captureException: jest.fn(),
  setUser: jest.fn(),
}));

const mockJson = jest.fn();
const mockStatus = jest.fn().mockReturnValue({ json: mockJson });
const mockHeadersSent = false;

const makeHost = (
  url = '/test',
  method = 'GET',
  user: { id: string; email: string } | undefined = undefined,
) => ({
  switchToHttp: () => ({
    getResponse: () => ({ status: mockStatus, headersSent: mockHeadersSent }),
    getRequest: () => ({
      url,
      method,
      headers: {},
      user,
    }),
  }),
});

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    jest.clearAllMocks();
  });

  it('returns 413 for an oversized JSON request rejected by the HTTP adapter', () => {
    const parserError = Object.assign(new Error('request entity too large'), {
      type: 'entity.too.large',
      status: 413,
    });
    filter.catch(parserError, makeHost() as any);

    expect(mockStatus).toHaveBeenCalledWith(413);
    expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({
      statusCode: 413,
      errorCode: ErrorCode.VALIDATION_ERROR,
    }));
  });

  // ── BusinessException ─────────────────────────────────────────────────────

  describe('BusinessException', () => {
    it('returns typed errorCode and correct status', () => {
      filter.catch(
        new BusinessException(ErrorCode.FOLDER_NOT_FOUND, 'Folder not found', 404),
        makeHost() as any,
      );

      expect(mockStatus).toHaveBeenCalledWith(404);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 404,
          errorCode: ErrorCode.FOLDER_NOT_FOUND,
          message: 'Folder not found',
        }),
      );
    });

    it('carries extra fields through to the response', () => {
      filter.catch(
        new BusinessException(ErrorCode.CREDIT_INSUFFICIENT, 'Not enough credits', 402, {
          required: 10,
          current: 3,
        }),
        makeHost() as any,
      );

      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({
          errorCode: ErrorCode.CREDIT_INSUFFICIENT,
          required: 10,
          current: 3,
        }),
      );
    });
  });

  // ── HttpException fallback mapping (#106) ─────────────────────────────────

  describe('HttpException STATUS_TO_ERROR_CODE (#106)', () => {
    it('404 → NOT_FOUND (not CANVAS_NOT_FOUND)', () => {
      filter.catch(new HttpException('Not found', HttpStatus.NOT_FOUND), makeHost() as any);

      expect(mockStatus).toHaveBeenCalledWith(404);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.NOT_FOUND }),
      );
    });

    it('403 → ACCESS_DENIED (not CANVAS_ACCESS_DENIED)', () => {
      filter.catch(new HttpException('Forbidden', HttpStatus.FORBIDDEN), makeHost() as any);

      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.ACCESS_DENIED }),
      );
    });

    it('409 → CONFLICT', () => {
      filter.catch(new HttpException('Conflict', HttpStatus.CONFLICT), makeHost() as any);

      expect(mockStatus).toHaveBeenCalledWith(409);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.CONFLICT }),
      );
    });

    it('401 → UNAUTHORIZED', () => {
      filter.catch(new HttpException('Unauthorized', HttpStatus.UNAUTHORIZED), makeHost() as any);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.UNAUTHORIZED }),
      );
    });

    it('400 → VALIDATION_ERROR', () => {
      filter.catch(new HttpException('Bad request', HttpStatus.BAD_REQUEST), makeHost() as any);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.VALIDATION_ERROR }),
      );
    });

    it('429 → RATE_LIMIT_EXCEEDED', () => {
      filter.catch(
        new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS),
        makeHost() as any,
      );
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ErrorCode.RATE_LIMIT_EXCEEDED }),
      );
    });

    it('captures 5xx HttpException with request context', () => {
      const exception = new HttpException('upstream failed', HttpStatus.BAD_GATEWAY);

      filter.catch(exception, makeHost('/api/v1/upstream', 'GET') as any);

      expect(Sentry.captureException).toHaveBeenCalledWith(new Error('HTTP request failed (502)'), {
        extra: { url: '/api/v1/upstream', method: 'GET' },
      });
    });

    it('does not capture 4xx HttpException', () => {
      filter.catch(new HttpException('Bad request', HttpStatus.BAD_REQUEST), makeHost() as any);

      expect(Sentry.captureException).not.toHaveBeenCalled();
    });
  });

  // ── Error shape ───────────────────────────────────────────────────────────

  describe('Response shape', () => {
    it('always includes timestamp, path, method', () => {
      filter.catch(new HttpException('Err', 400), makeHost('/api/v1/foo', 'POST') as any);

      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({
          timestamp: expect.any(String),
          path: '/api/v1/foo',
          method: 'POST',
        }),
      );
    });

    it('skips response when headers already sent', () => {
      const host = {
        switchToHttp: () => ({
          getResponse: () => ({ headersSent: true }),
          getRequest: () => ({ url: '/', method: 'GET', headers: {}, user: undefined }),
        }),
      };

      expect(() => filter.catch(new HttpException('Err', 400), host as any)).not.toThrow();
      expect(mockStatus).not.toHaveBeenCalled();
    });
  });

  // ── Unhandled Error ───────────────────────────────────────────────────────

  describe('Unhandled Error', () => {
    it('returns 500 with INTERNAL_ERROR for plain Error', () => {
      filter.catch(new Error('db crash'), makeHost() as any);

      expect(mockStatus).toHaveBeenCalledWith(500);
      expect(mockJson).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 500,
          errorCode: ErrorCode.INTERNAL_ERROR,
        }),
      );
    });

    it('reports errors without account context, exception text, capability tokens or query values', () => {
      const error = new Error('synthetic upstream detail');
      const user = { id: 'user-1', email: 'user@example.invalid' };

      filter.catch(error, makeHost('/api/v1/canvas/share/fixture-token?code=fixture-code', 'GET', user) as any);

      expect(Sentry.setUser).not.toHaveBeenCalled();
      expect(Sentry.captureException).toHaveBeenCalledWith(new Error('HTTP request failed (500)'), {
        extra: { url: '/api/v1/canvas/share/[redacted]', method: 'GET' },
      });
      expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({ path: '/api/v1/canvas/share/[redacted]' }));
    });

    it('returns 500 for unknown exception types', () => {
      filter.catch('raw string exception', makeHost('/api/v1/raw', 'PATCH') as any);

      expect(mockStatus).toHaveBeenCalledWith(500);
      expect(Sentry.captureException).toHaveBeenCalledWith(new Error('HTTP request failed (500)'), {
        extra: { url: '/api/v1/raw', method: 'PATCH' },
      });
    });
  });
});
