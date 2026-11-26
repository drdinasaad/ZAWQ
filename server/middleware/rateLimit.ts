import type { NextFunction, Request, Response } from 'express';

export interface RateLimitWindowEntry {
  count: number;
  resetAt: number;
}

export class InMemoryRateLimitStore {
  private readonly buckets = new Map<string, RateLimitWindowEntry>();
  private readonly maxBuckets: number;

  constructor(maxBuckets = 10_000) {
    this.maxBuckets = maxBuckets;
  }

  increment(key: string, windowMs: number, nowMs: number): RateLimitWindowEntry {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAt) {
      if (!existing && this.buckets.size >= this.maxBuckets) {
        this.pruneExpired(nowMs);
      }
      const created: RateLimitWindowEntry = {
        count: 1,
        resetAt: nowMs + windowMs,
      };
      this.buckets.set(key, created);
      return created;
    }

    existing.count += 1;
    return existing;
  }

  pruneExpired(nowMs: number): void {
    for (const [key, entry] of this.buckets.entries()) {
      if (nowMs >= entry.resetAt) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size >= this.maxBuckets) {
      // Evict oldest insertion entries if still full
      const toRemove = this.buckets.size - Math.floor(this.maxBuckets * 0.8);
      let removed = 0;
      for (const key of this.buckets.keys()) {
        this.buckets.delete(key);
        removed += 1;
        if (removed >= toRemove) break;
      }
    }
  }

  reset(): void {
    this.buckets.clear();
  }
}

/**
 * Validates optional TRUST_PROXY_HOPS configuration.
 * Keeps Express trust proxy disabled (false) unless explicitly configured
 * to a positive integer hop count (1..5).
 */
export function parseTrustProxyHops(rawEnv: string | undefined = process.env.TRUST_PROXY_HOPS): number | false {
  if (!rawEnv) return false;
  const trimmed = rawEnv.trim();
  if (!trimmed || trimmed === '0' || trimmed.toLowerCase() === 'false') {
    return false;
  }
  if (!/^\d+$/.test(trimmed)) {
    return false;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 5) {
    return false;
  }
  return parsed;
}

/**
 * Derives a safe IP identifier from Express's req.ip / socket address.
 * Never trusts raw X-Forwarded-For headers when Express trust proxy is disabled.
 */
export function getSafeClientIp(req: Request): string {
  const raw =
    (typeof req.ip === 'string' && req.ip.trim()) ||
    (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress.trim()) ||
    'unknown';
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw;
}

export interface RateLimiterOptions {
  bucketPrefix: string;
  windowMs: number;
  max: number;
  keyGenerator: (req: Request) => string;
  store?: InMemoryRateLimitStore;
  now?: () => number;
}

export function createRateLimitMiddleware(options: RateLimiterOptions) {
  const store = options.store ?? new InMemoryRateLimitStore();
  const now = options.now ?? (() => Date.now());

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const nowMs = now();
    const rawKey = options.keyGenerator(req) || 'unknown';
    const fullKey = `${options.bucketPrefix}:${rawKey}`;
    const entry = store.increment(fullKey, options.windowMs, nowMs);

    if (entry.count > options.max) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        messageEn: 'Too many requests. Please wait a moment and try again.',
        messageAr: 'تم تجاوز الحد المسموح من الطلبات مؤقتاً. يرجى الانتظار قليلاً والمحاولة مجدداً.',
        retryAfterSeconds,
      });
      return;
    }

    next();
  };
}
