/** Only retry OCC failures: Convex has rolled back these mutations completely. */
export async function retrySeedConflict<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (attempt >= 5 || !/Documents read from or written to .*changed while this mutation was being run/s.test(message)) {
        throw error;
      }
      console.info(`[Seed] Schreibkonflikt; wiederhole Block (${attempt + 1}/5).`);
      await new Promise((resolve) => setTimeout(resolve, Math.min(100 * 2 ** attempt, 1600)));
    }
  }
}
