import { describe, expect, it } from 'vitest';
import { parseStl } from '../src';
import { binaryStl, unitCubeTriangles, type Triangle } from './fixtures';

// node-stl reports volume in cm^3 (it divides raw mm^3 by 1000). Our volume is raw.
async function loadNodeStl(): Promise<any | null> {
  try {
    const mod = await import('node-stl');
    return (mod as any).default ?? mod;
  } catch {
    return null;
  }
}

describe('parity with node-stl', () => {
  it('agrees on volume within tolerance', async () => {
    const NodeStl = await loadNodeStl();
    if (!NodeStl) {
      // node-stl not installed in this environment; nothing to compare against.
      expect(true).toBe(true);
      return;
    }

    const side = 10;
    const cube = unitCubeTriangles.map(
      (t) => t.map((v) => v.map((c) => c * side)) as Triangle
    );
    const buffer = binaryStl(cube);

    const ours = await parseStl(buffer);
    const theirs = new NodeStl(Buffer.from(new Uint8Array(buffer)), { density: 1.04 });

    // theirs.volume is cm^3, ours is raw mm^3 -> multiply by 1000.
    const theirVolumeRaw = theirs.volume * 1000;
    const rel = Math.abs(ours.volume - theirVolumeRaw) / theirVolumeRaw;
    expect(rel).toBeLessThan(0.02);
    expect(ours.volume).toBeCloseTo(side ** 3, 3);
  });
});
