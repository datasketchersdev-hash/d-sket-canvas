import { createHash } from 'node:crypto';

export function blacklistKey(token: string): string {
  return 'blacklist:' + createHash('sha256').update(token).digest('hex');
}
