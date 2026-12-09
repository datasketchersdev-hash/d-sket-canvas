export interface ParsedRedisUrl {
  host: string;
  port: number;
  password: string;
  db: number;
}

export function parseRedisUrl(value: string | undefined): Partial<ParsedRedisUrl> {
  if (!value) {
    return {};
  }

  try {
    const url = new URL(value);
    if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
      return {};
    }

    const dbPath = url.pathname.replace(/^\//, '');
    return {
      ...(url.hostname ? { host: url.hostname } : {}),
      ...(url.port ? { port: parseInt(url.port, 10) } : {}),
      ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
      ...(dbPath ? { db: parseInt(dbPath, 10) } : {}),
    };
  } catch {
    return {};
  }
}
