import { HttpException, HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface AttemptBucket {
  count: number;
  windowStart: number;
  lockedUntil: number | null;
}

const DEFAULT_MAX_EMAIL_FAILURES = 5;
const DEFAULT_MAX_IP_FAILURES = 20;
const DEFAULT_LOCK_TTL_SECONDS = 900;
const PRUNE_THRESHOLD = 500;

/** Excepción HTTP 429 con el tiempo restante de espera en segundos. */
export class LoginLockedException extends HttpException {
  constructor(readonly retryAfterSeconds: number) {
    super(
      {
        code: 'TOO_MANY_REQUESTS',
        message: `Demasiados intentos fallidos. Espera ${retryAfterSeconds} segundos antes de volver a intentar.`,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Controla intentos fallidos de login por correo y por IP en memoria.
 * - Tras 5 fallos seguidos en una cuenta, bloquea temporalmente solo esa cuenta.
 * - Un login exitoso reinicia el contador de esa cuenta.
 * - Un umbral mayor por IP frena ataques multi-cuenta sin afectar usuarios legítimos tras 5 fallos ajenos.
 */
@Injectable()
export class LoginRateLimiterService {
  private readonly buckets = new Map<string, AttemptBucket>();
  private readonly maxEmailFailures: number;
  private readonly maxIpFailures: number;
  private readonly lockMs: number;

  constructor(@Optional() config?: ConfigService) {
    this.maxEmailFailures = positiveInt(config?.get<string>('AUTH_MAX_FAILURES_BY_EMAIL'), DEFAULT_MAX_EMAIL_FAILURES);
    this.maxIpFailures = positiveInt(config?.get<string>('AUTH_MAX_FAILURES_BY_IP'), DEFAULT_MAX_IP_FAILURES);
    this.lockMs = positiveInt(config?.get<string>('AUTH_LOCK_TTL_SECONDS'), DEFAULT_LOCK_TTL_SECONDS) * 1000;
  }

  assertAllowed(email: string, ip: string | null): void {
    const now = Date.now();
    this.pruneIfNeeded(now);

    const emailLock = this.activeLockUntil(`email:${this.normalize(email)}`, now);
    const ipLock = ip ? this.activeLockUntil(`ip:${ip}`, now) : null;
    const lockedUntil = Math.max(emailLock ?? 0, ipLock ?? 0);

    if (lockedUntil > now) {
      throw new LoginLockedException(Math.max(1, Math.ceil((lockedUntil - now) / 1000)));
    }
  }

  recordFailure(email: string, ip: string | null): void {
    const now = Date.now();
    this.increment(`email:${this.normalize(email)}`, this.maxEmailFailures, now);
    if (ip) this.increment(`ip:${ip}`, this.maxIpFailures, now);
  }

  resetEmail(email: string): void {
    this.buckets.delete(`email:${this.normalize(email)}`);
  }

  private normalize(email: string): string {
    return email.trim().toLowerCase();
  }

  private activeBucket(key: string, now: number): AttemptBucket | null {
    const bucket = this.buckets.get(key);
    if (!bucket) return null;

    const expired =
      bucket.lockedUntil !== null ? now >= bucket.lockedUntil : now - bucket.windowStart >= this.lockMs;
    if (expired) {
      this.buckets.delete(key);
      return null;
    }
    return bucket;
  }

  private activeLockUntil(key: string, now: number): number | null {
    const bucket = this.activeBucket(key, now);
    return bucket?.lockedUntil ?? null;
  }

  private increment(key: string, limit: number, now: number): void {
    const existing = this.activeBucket(key, now);
    if (!existing) {
      this.buckets.set(key, {
        count: 1,
        windowStart: now,
        lockedUntil: 1 >= limit ? now + this.lockMs : null,
      });
      return;
    }

    existing.count += 1;
    if (existing.count >= limit && existing.lockedUntil === null) {
      existing.lockedUntil = now + this.lockMs;
    }
  }

  private pruneIfNeeded(now: number): void {
    if (this.buckets.size < PRUNE_THRESHOLD) return;
    for (const key of this.buckets.keys()) {
      this.activeBucket(key, now);
    }
  }
}
