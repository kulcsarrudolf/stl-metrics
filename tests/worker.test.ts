import { describe, expect, it } from 'vitest';
import { isWorkerAvailable, parseStl } from '../src';
import { binaryStl, unitCubeTriangles } from './fixtures';

describe('worker offload', () => {
  it('is available in Node (worker_threads)', () => {
    expect(isWorkerAvailable()).toBe(true);
  });

  it('produces the same result as inline execution', async () => {
    const inline = await parseStl(binaryStl(unitCubeTriangles), { worker: false });
    const worker = await parseStl(binaryStl(unitCubeTriangles), { worker: true });
    expect(worker).toEqual(inline);
    expect(worker.volume).toBeCloseTo(1, 6);
  });

  it('propagates errors from the worker', async () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    await expect(parseStl(junk, { worker: true })).rejects.toThrow(/valid STL/i);
  });
});
