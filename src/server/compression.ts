import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import type { NextFunction, Request, Response } from 'express';

const COMPRESSIBLE_CONTENT_TYPE_RE =
  /^(?:text\/|application\/(?:javascript|json|xml|ld\+json|manifest\+json)|image\/svg\+xml)/i;

const SIDECAR_MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
};

function selectEncoding(acceptEncodingHeader: string | string[] | undefined): 'br' | 'gzip' | null {
  const raw = Array.isArray(acceptEncodingHeader)
    ? acceptEncodingHeader.join(',')
    : acceptEncodingHeader || '';
  const lower = raw.toLowerCase();
  if (!lower) return null;
  // Prefer Brotli if explicitly supported without q=0
  if (/\bbr\b(?!\s*;\s*q=0(?:\.0+)?\b)/.test(lower)) return 'br';
  if (/\bgzip\b(?!\s*;\s*q=0(?:\.0+)?\b)/.test(lower)) return 'gzip';
  return null;
}

/**
 * Compresses dynamic text/HTML/JSON/Markdown responses (>= 1024 bytes) using Node built-in zlib
 * without fragile stream wrapping or external npm dependencies.
 */
export function createResponseCompressionMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'HEAD' || req.headers.range) {
      return next();
    }

    const encoding = selectEncoding(req.headers['accept-encoding']);
    if (!encoding) {
      return next();
    }

    const originalEnd = res.end.bind(res);
    const originalSend = res.send.bind(res);

    const tryCompressAndSend = (chunk: unknown): Buffer | null => {
      if (res.headersSent) return null;
      if (res.statusCode === 204 || res.statusCode === 304) return null;
      if (res.getHeader('Content-Encoding')) return null;

      const contentType = String(res.getHeader('Content-Type') || '');
      if (!COMPRESSIBLE_CONTENT_TYPE_RE.test(contentType)) return null;

      let buf: Buffer | null = null;
      if (Buffer.isBuffer(chunk)) {
        buf = chunk;
      } else if (typeof chunk === 'string') {
        buf = Buffer.from(chunk, 'utf-8');
      }
      if (!buf || buf.length < 1024) return null;

      const compressed =
        encoding === 'br'
          ? zlib.brotliCompressSync(buf, {
              params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
            })
          : zlib.gzipSync(buf, { level: 6 });

      res.setHeader('Content-Encoding', encoding);
      res.removeHeader('Content-Length');
      res.setHeader('Content-Length', String(compressed.length));
      res.vary('Accept-Encoding');
      return compressed;
    };

    res.send = ((body?: unknown) => {
      if (typeof body === 'string' || Buffer.isBuffer(body)) {
        if (!res.getHeader('Content-Type') && typeof body === 'string') {
          res.type('html');
        }
        const compressed = tryCompressAndSend(body);
        if (compressed) {
          return originalEnd(compressed);
        }
      }
      return originalSend(body as never);
    }) as Response['send'];

    res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
      if (typeof chunk === 'string' || Buffer.isBuffer(chunk)) {
        const compressed = tryCompressAndSend(chunk);
        if (compressed) {
          if (typeof encodingOrCb === 'function') {
            return (originalEnd as (data: Buffer, callback: () => void) => Response)(
              compressed,
              encodingOrCb as () => void
            );
          }
          if (typeof cb === 'function') {
            return (originalEnd as (data: Buffer, callback: () => void) => Response)(
              compressed,
              cb as () => void
            );
          }
          return originalEnd(compressed);
        }
      }
      return originalEnd(chunk as never, encodingOrCb as never, cb as never);
    }) as Response['end'];

    next();
  };
}

/**
 * Serves pre-compressed .br / .gz sidecar files from dist/ for immutable hashed JS/CSS/asset files.
 */
export function createPrecompressedStaticMiddleware(distDir: string) {
  const resolvedDist = path.resolve(distDir);
  return (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || req.headers.range) {
      return next();
    }

    const reqPath = (req.path || '').split('?')[0];
    const ext = path.extname(reqPath).toLowerCase();
    const mimeType = SIDECAR_MIME_TYPES[ext];
    if (!mimeType) {
      return next();
    }

    const encoding = selectEncoding(req.headers['accept-encoding']);
    if (!encoding) {
      return next();
    }

    const relPath = decodeURIComponent(reqPath).replace(/^\/+/, '');
    if (!relPath || relPath.includes('..')) {
      return next();
    }

    const rawFile = path.resolve(resolvedDist, relPath);
    if (!rawFile.startsWith(resolvedDist + path.sep)) {
      return next();
    }

    const sidecarExt = encoding === 'br' ? '.br' : '.gz';
    const sidecarFile = `${rawFile}${sidecarExt}`;

    if (!fs.existsSync(sidecarFile)) {
      return next();
    }

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Encoding', encoding);
    res.vary('Accept-Encoding');
    if (reqPath.startsWith('/assets/')) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else if (reqPath.startsWith('/models/')) {
      res.setHeader('Cache-Control', 'public, max-age=2592000');
    }
    return res.sendFile(sidecarFile);
  };
}
