// In-memory rate limiter for development
// Production: replace with Redis-based rate limiting
type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const store = new Map<string, RateLimitEntry>();

export type RateLimitConfig = {
  windowMs: number;
  max: number;
};

const LOGIN_CONFIG: RateLimitConfig = {
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
};

const PASSWORD_RESET_CONFIG: RateLimitConfig = {
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3,
};

function checkLimit(key: string, config: RateLimitConfig): {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  retryAfterMs: number;
} {
  const now = Date.now();
  let entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + config.windowMs };
    store.set(key, entry);
  }

  entry.count++;

  if (entry.count > config.max) {
    return {
      allowed: false,
      remaining: 0,
      resetAt: entry.resetAt,
      retryAfterMs: entry.resetAt - now,
    };
  }

  return {
    allowed: true,
    remaining: config.max - entry.count,
    resetAt: entry.resetAt,
    retryAfterMs: 0,
  };
}

export function checkLoginRateLimit(identifier: string) {
  return checkLimit(`login:${identifier}`, LOGIN_CONFIG);
}

export function checkPasswordResetRateLimit(email: string) {
  return checkLimit(`pwreset:${email}`, PASSWORD_RESET_CONFIG);
}

export function resetRateLimit(key: string) {
  store.delete(`login:${key}`);
}
