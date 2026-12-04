interface WindowBucket {
  timestamps: number[];
}

const globalForRate = globalThis as unknown as {
  __waigdRateLimits?: Map<string, WindowBucket>;
};

const buckets =
  globalForRate.__waigdRateLimits ??
  (globalForRate.__waigdRateLimits = new Map<string, WindowBucket>());

export function checkRateLimit(
  ip: string,
  maxRequests = 20,
  windowMs = 10 * 60 * 1000
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const bucket = buckets.get(ip) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(ip, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  bucket.timestamps.push(now);
  buckets.set(ip, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}
