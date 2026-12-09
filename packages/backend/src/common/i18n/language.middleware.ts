import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { parseAcceptLanguage } from './language.util';
import type { EmailLanguage } from '../email/email.service';

declare module 'express' {
  interface Request {
    /** Resolved language from Accept-Language header or user preferences. */
    language: EmailLanguage;
  }
}

/**
 * LanguageMiddleware
 *
 * Parses the incoming Accept-Language header and attaches a resolved
 * EmailLanguage value to req.language for downstream use.
 *
 * Priority (highest → lowest):
 *   1. User profile language (set by caller after auth)
 *   2. Accept-Language header (parsed here)
 *   3. Default 'ko'
 */
@Injectable()
export class LanguageMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    req.language = parseAcceptLanguage(req.headers['accept-language']);
    next();
  }
}
