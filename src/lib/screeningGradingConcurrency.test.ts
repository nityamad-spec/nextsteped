import { describe, expect, it, vi } from 'vitest';
import { runWorkerPool } from './screeningResults';

describe('selected screening grading concurrency', () => {
  it.each([1, 2, 5, 10, 20, 50])('uses %i workers without exceeding the selected limit', async (concurrency) => {
    let active = 0;
    let peak = 0;
    const done: number[] = [];
    const releases: Array<() => void> = [];
    const items = Array.from({ length: concurrency + 3 }, (_, i) => i);
    const run = runWorkerPool(items, async item => {
      active++;
      peak = Math.max(peak, active);
      await new Promise<void>(resolve => releases.push(resolve));
      active--;
      done.push(item);
    }, { concurrency });

    await vi.waitFor(() => expect(releases).toHaveLength(concurrency));
    expect(peak).toBe(concurrency);
    while (done.length < items.length) {
      const remaining = items.length - done.length;
      await vi.waitFor(() => expect(releases).toHaveLength(Math.min(concurrency, remaining)));
      const batch = releases.splice(0);
      const previous = done.length;
      batch.forEach(release => release());
      await vi.waitFor(() => expect(done).toHaveLength(previous + batch.length));
    }
    await run;
    expect(peak).toBe(concurrency);
    expect(done.sort((a, b) => a - b)).toEqual(items);
  });
});