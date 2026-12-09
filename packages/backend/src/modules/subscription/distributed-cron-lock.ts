import { randomUUID } from 'crypto';
import type { Logger } from '@nestjs/common';
import type { RedisConfigService } from '../../common/config/redis.config';

const RELEASE_LOCK_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`;

interface DistributedCronLockOptions {
  redisConfigService: RedisConfigService;
  logger: Logger;
  key: string;
  ttlSeconds: number;
  jobName: string;
}

export async function runWithDistributedCronLock<T>(
  options: DistributedCronLockOptions,
  job: () => Promise<T>,
): Promise<T | null> {
  const token = randomUUID();
  const redis = options.redisConfigService.getClient();

  let acquired = false;
  try {
    const result = await redis.set(options.key, token, 'EX', options.ttlSeconds, 'NX');
    if (result !== 'OK') {
      options.logger.warn(`${options.jobName} skipped — distributed lock is held by another pod`);
      return null;
    }

    acquired = true;
    return await job();
  } catch (error) {
    if (!acquired) {
      options.logger.error(
        `${options.jobName} skipped — failed to acquire distributed lock: ${
          error instanceof Error ? error.message : 'Unknown error'
        }`,
      );
      return null;
    }

    throw error;
  } finally {
    if (acquired) {
      await redis.eval(RELEASE_LOCK_SCRIPT, 1, options.key, token).catch((error: unknown) => {
        options.logger.error(
          `${options.jobName} failed to release distributed lock ${options.key}: ${
            error instanceof Error ? error.message : 'Unknown error'
          }`,
        );
      });
    }
  }
}
