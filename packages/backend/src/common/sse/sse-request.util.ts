import { Request } from 'express';

/**
 * Returns true if the request expects a Server-Sent Events stream.
 * Centralises the Accept-header check that was duplicated across 4 middleware/interceptors.
 */
export function isSSERequest(req: Request): boolean {
  const accept = req.headers.accept ?? '';
  return accept.includes('text/event-stream');
}
