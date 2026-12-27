type AttemptWindow = { count: number; resetAt: number };

// In-memory fixed window per key, per instance.
export function createAttemptLimiter(options: {
  limit: number;
  windowMs: number;
  maxKeys: number;
}) {
  const windows = new Map<string, AttemptWindow>();
  return {
    hit(key: string, nowMs: number): boolean {
      for (const [k, w] of windows) if (w.resetAt <= nowMs) windows.delete(k);

      let entry = windows.get(key);
      if (!entry) {
        // Map iterates in insertion order, so the first key is the oldest.
        while (windows.size >= options.maxKeys) {
          const oldest = windows.keys().next().value;
          if (oldest === undefined) break;
          windows.delete(oldest);
        }
        entry = { count: 0, resetAt: nowMs + options.windowMs };
        windows.set(key, entry);
      }
      entry.count += 1;
      return entry.count <= options.limit;
    },
  };
}

// Safe only on Vercel, which overwrites x-forwarded-for.
export function forwardedClientIp(forwardedFor: string | null): string {
  return forwardedFor?.split(',')[0]?.trim() || 'unknown';
}
