import type { ConfigService } from '@nestjs/config';

export function arePaymentsEnabled(config: ConfigService): boolean {
  const enabled = config.get<string | boolean>('PAYMENTS_ENABLED', true);
  return enabled !== false && enabled !== 'false';
}
