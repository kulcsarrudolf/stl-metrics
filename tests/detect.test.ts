import { describe, expect, it } from 'vitest';
import { parseStl } from '../src';
import { asciiStl, binaryStl, unitCubeTriangles } from './fixtures';

describe('format detection', () => {
  it('detects ASCII', async () => {
    const m = await parseStl(asciiStl(unitCubeTriangles));
    expect(m.format).toBe('ascii');
  });

  it('detects binary', async () => {
    const m = await parseStl(binaryStl(unitCubeTriangles));
    expect(m.format).toBe('binary');
  });

  it('detects binary even when the header starts with "solid"', async () => {
    // This is exactly the case that fools a naive prefix check.
    const buf = binaryStl(unitCubeTriangles, 'solid this is actually a binary file');
    const m = await parseStl(buf);
    expect(m.format).toBe('binary');
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('throws on non-STL bytes', async () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    await expect(parseStl(junk)).rejects.toThrow(/valid STL/i);
  });
});
