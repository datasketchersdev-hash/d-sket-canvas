import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

const defaultSiteOrigin = 'http://localhost:3000';

const publicMetadata = [
  ['robots.txt', 'text/plain; charset=utf-8'],
  ['sitemap.xml', 'application/xml; charset=utf-8'],
] as const;

export function canvasSiteMetadata(): Plugin {
  let config: ResolvedConfig;
  let siteOrigin: string;

  function render(source: string): string {
    return source.replaceAll(defaultSiteOrigin, siteOrigin);
  }

  return {
    name: 'canvas-site-metadata',
    configResolved(resolvedConfig) {
      config = resolvedConfig;
      const url = URL.parse(config.env.VITE_SITE_URL || defaultSiteOrigin);
      if (
        !url ||
        !['http:', 'https:'].includes(url.protocol) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash
      ) {
        throw new Error('VITE_SITE_URL must be an HTTP(S) origin without credentials or a path.');
      }
      siteOrigin = url.origin;
    },
    transformIndexHtml: render,
    configureServer(server) {
      if (siteOrigin === defaultSiteOrigin) return;

      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();

        const pathname = req.url?.split('?')[0];
        const asset = publicMetadata.find(([filename]) => pathname === `/${filename}`);
        if (!asset) return next();

        const [filename, contentType] = asset;
        try {
          const source = await readFile(join(config.publicDir, filename), 'utf8');
          res.setHeader('Content-Type', contentType);
          res.end(req.method === 'HEAD' ? undefined : render(source));
        } catch (error) {
          next(error);
        }
      });
    },
    async generateBundle() {
      if (siteOrigin === defaultSiteOrigin) return;

      for (const [filename] of publicMetadata) {
        const sourcePath = join(config.publicDir, filename);
        this.addWatchFile(sourcePath);
        const source = await readFile(sourcePath, 'utf8');
        this.emitFile({ type: 'asset', fileName: filename, source: render(source) });
      }
    },
  };
}
