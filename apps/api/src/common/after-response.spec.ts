import { Logger } from '@nestjs/common';
import { afterResponse, flushBackgroundJobs } from './after-response.js';

describe('afterResponse', () => {
  let logError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logError = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
  });
  afterEach(() => {
    logError.mockRestore();
  });

  it('runs the job after the current tick', async () => {
    const order: string[] = [];
    afterResponse('job', async () => {
      order.push('job');
    });
    order.push('sync');
    await Promise.resolve();
    expect(order).toEqual(['sync']);
    await flushBackgroundJobs();
    expect(order).toEqual(['sync', 'job']);
  });

  it('logs errors (sync or async) instead of throwing', async () => {
    afterResponse('async-fail', async () => {
      throw new Error('boom');
    });
    afterResponse('sync-fail', () => {
      throw new Error('bang');
    });
    await expect(flushBackgroundJobs()).resolves.toBeUndefined();
    expect(logError).toHaveBeenCalledWith('async-fail: boom');
    expect(logError).toHaveBeenCalledWith('sync-fail: bang');
  });

  it('flushBackgroundJobs waits for slow jobs, including jobs they schedule', async () => {
    let done = 0;
    afterResponse('slow', async () => {
      await new Promise((r) => setTimeout(r, 20));
      done++;
      afterResponse('nested', async () => {
        done++;
      });
    });
    await flushBackgroundJobs();
    expect(done).toBe(2);
  });

  it('flushBackgroundJobs resolves immediately when nothing is pending', async () => {
    await expect(flushBackgroundJobs()).resolves.toBeUndefined();
  });
});
