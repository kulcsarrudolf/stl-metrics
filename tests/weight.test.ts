import { describe, expect, it } from 'vitest';
import { computeWeight, parseStl } from '../src';
import { binaryStl, unitCubeTriangles } from './fixtures';

describe('computeWeight', () => {
  it('treats mm units as 1 (1 mm^3 * 1.24 g/cm^3)', () => {
    // 1 mm^3 = 0.001 cm^3 -> 0.00124 g.
    expect(computeWeight(1, { density: 1.24, unitScale: 'mm' })).toBeCloseTo(0.00124, 9);
  });

  it('treats cm units correctly (1 cm^3 * 1.24 g/cm^3)', () => {
    expect(computeWeight(1, { density: 1.24, unitScale: 'cm' })).toBeCloseTo(1.24, 9);
  });

  it('accepts a numeric mm-per-unit scale', () => {
    // unitScale 10 => 1 raw unit = 1 cm.
    expect(computeWeight(1, { density: 2, unitScale: 10 })).toBeCloseTo(2, 9);
  });

  it('rejects invalid scales', () => {
    expect(() => computeWeight(1, { density: 1, unitScale: 0 })).toThrow();
  });
});

describe('parseStl weight integration', () => {
  it('adds weight when density + unitScale are supplied', async () => {
    const m = await parseStl(binaryStl(unitCubeTriangles), { density: 1.24, unitScale: 'mm' });
    expect(m.weight).toBeCloseTo(0.00124, 9);
  });

  it('omits weight otherwise', async () => {
    const m = await parseStl(binaryStl(unitCubeTriangles));
    expect(m.weight).toBeUndefined();
  });

  it('requires both density and unitScale together', async () => {
    await expect(parseStl(binaryStl(unitCubeTriangles), { density: 1.24 })).rejects.toThrow(
      /both/i,
    );
  });
});
