/** Only retry OCC conflicts and write-rate limits: Convex has rejected these mutations completely. */
export async function retrySeedConflict<T>(operation: () => Promise<T>, options?: { rateLimitDelayMs?: number }): Promise<T> {
  const rateLimitBaseDelay = options?.rateLimitDelayMs ?? 1000;
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isConflict = /Documents read from or written to .*changed while this mutation was being run/s.test(message);
      const isRateLimit = /Too many writes per second/i.test(message);
      const maxAttempts = isRateLimit ? 8 : 5;
      if (attempt >= maxAttempts || (!isConflict && !isRateLimit)) {
        throw error;
      }
      const waitMs = isRateLimit
        ? Math.min(rateLimitBaseDelay * 2 ** Math.min(attempt, 2), 5000)
        : Math.min(100 * 2 ** attempt, 1600);
      console.info(
        isRateLimit
          ? `[Seed] Schreiblimit erreicht; warte ${waitMs} ms und wiederhole Block (${attempt + 1}/${maxAttempts}).`
          : `[Seed] Schreibkonflikt; wiederhole Block (${attempt + 1}/${maxAttempts}).`,
      );
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}
