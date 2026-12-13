const buckets = new Map<string, { count: number; resetAt: number }>();

function clientKey(request: Request): string {
  // Cloudflare overwrites CF-Connecting-IP at its edge. Do not trust the
  // first X-Forwarded-For value: clients can often supply that header.
  const forwarded = request.headers.get('cf-connecting-ip')?.trim();
  return forwarded && forwarded.length <= 64 ? forwarded : 'local';
}

export function resetRateLimit(request: Request, namespace: string): void {
  buckets.delete(`${namespace}:${clientKey(request)}`);
}

export function consumeRateLimit(
  request: Request,
  namespace: string,
  limit: number,
  windowMs: number
): { limited: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const key = `${namespace}:${clientKey(request)}`;
  let bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  bucket.count += 1;

  // Bound memory use if a process receives many unique client addresses.
  if (buckets.size > 5000) {
    for (const [entryKey, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(entryKey);
    }
    if (buckets.size > 10000) {
      const oldest = [...buckets.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
      for (const [entryKey] of oldest.slice(0, buckets.size - 8000)) buckets.delete(entryKey);
    }
  }

  return {
    limited: bucket.count > limit,
    retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
  };
}

let activeUploadRequests = 0;

/** Limits memory-heavy multipart processing to one request per server process. */
export function acquireUploadSlot(): (() => void) | null {
  if (activeUploadRequests >= 1) return null;
  activeUploadRequests += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeUploadRequests = Math.max(0, activeUploadRequests - 1);
  };
}
