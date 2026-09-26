import { Logger } from '@nestjs/common';

const logger = new Logger('afterResponse');

/** Jobs still running; only tracked under NODE_ENV=test so e2e can await them instead of polling. */
const pendingBackgroundJobs = new Set<Promise<void>>();

/**
 * Runs `fn` after the current request has been answered (next macrotask). Failures are
 * logged, never thrown: push and matching must not break the request that triggered them.
 */
export function afterResponse(label: string, fn: () => Promise<unknown>): void {
  const job = new Promise<void>((resolve) => {
    setImmediate(() => {
      Promise.resolve()
        .then(fn)
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          logger.error(`${label}: ${message}`);
        })
        .finally(resolve);
    });
  });
  if (process.env.NODE_ENV === 'test') pendingBackgroundJobs.add(job);
}

/** Test helper: resolves once every scheduled job (and any job they schedule) has settled. */
export async function flushBackgroundJobs(): Promise<void> {
  while (pendingBackgroundJobs.size > 0) {
    const jobs = [...pendingBackgroundJobs];
    pendingBackgroundJobs.clear();
    await Promise.allSettled(jobs);
  }
}
