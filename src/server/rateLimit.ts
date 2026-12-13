import type { NextFunction, Request, Response } from 'express';

interface RateEntry {
  count: number;
  resetAt: number;
}

function pruneExpiredEntries(store: Map<string, RateEntry>, now: number) {
  if (store.size <= 5000) return;
  for (const [entryKey, val] of store.entries()) {
    if (now > val.resetAt) store.delete(entryKey);
  }
}

export function createRateLimiter(options: { windowMs: number; max: number; keyPrefix: string }) {
  const store = new Map<string, RateEntry>();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
    const now = Date.now();
    // Express resolves req.ip safely from the socket or configured trust proxy hop
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;
    const existing = store.get(key);

    if (!existing || now > existing.resetAt) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      pruneExpiredEntries(store, now);
      return next();
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retryAfterSec, 1)));
      return res.status(429).json({
        error: 'Too many requests. Please wait a few minutes before submitting again.',
      });
    }

    existing.count += 1;
    return next();
  };
}

export function createEmailCooldownLimiter(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  extractEmail: (req: Request) => string;
}) {
  const store = new Map<string, RateEntry>();

  return function emailCooldownMiddleware(req: Request, res: Response, next: NextFunction) {
    const rawEmail = options.extractEmail(req).trim().toLowerCase();
    if (!rawEmail) {
      return next();
    }

    const now = Date.now();
    const key = `${options.keyPrefix}:${rawEmail}`;
    const existing = store.get(key);

    if (!existing || now > existing.resetAt) {
      store.set(key, { count: 1, resetAt: now + options.windowMs });
      pruneExpiredEntries(store, now);
      return next();
    }

    if (existing.count >= options.max) {
      const retryAfterSec = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retryAfterSec, 1)));
      return res.status(429).json({
        error: 'A confirmation for this email was recently sent. Please wait before trying again.',
      });
    }

    existing.count += 1;
    return next();
  };
}
