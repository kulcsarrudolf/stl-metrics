import { describe, expect, it } from 'vitest';
import { parseStl } from '../src';
import {
  asciiStl,
  binaryStl,
  nonManifoldTriangles,
  octahedron,
  openCubeTriangles,
  unitCubeTriangles,
} from './fixtures';

describe('unit cube metrics', () => {
  for (const [label, make] of [
    ['ascii', () => asciiStl(unitCubeTriangles)],
    ['binary', () => binaryStl(unitCubeTriangles)],
  ] as const) {
    it(`computes exact metrics (${label})`, async () => {
      const m = await parseStl(make());
      expect(m.format).toBe(label);
      expect(m.triangleCount).toBe(12);
      expect(m.volume).toBeCloseTo(1, 6);
      expect(m.area).toBeCloseTo(6, 6);
      expect(m.boundingBox.min).toEqual([0, 0, 0]);
      expect(m.boundingBox.max).toEqual([1, 1, 1]);
      expect(m.boundingBox.size).toEqual([1, 1, 1]);
      expect(m.isWatertight).toBe(true);
      expect(m.warnings).toEqual([]);
      expect(m.centerOfMass).not.toBeNull();
      expect(m.centerOfMass![0]).toBeCloseTo(0.5, 6);
      expect(m.centerOfMass![1]).toBeCloseTo(0.5, 6);
      expect(m.centerOfMass![2]).toBeCloseTo(0.5, 6);
    });
  }
});

describe('non-watertight mesh', () => {
  it('flags open meshes and nulls the centroid', async () => {
    const m = await parseStl(asciiStl(openCubeTriangles));
    expect(m.isWatertight).toBe(false);
    expect(m.centerOfMass).toBeNull();
    expect(m.warnings.some((w) => w.includes('boundary'))).toBe(true);
  });

  it('flags non-manifold edges (an edge shared by three triangles)', async () => {
    for (const [label, make] of [
      ['ascii', () => asciiStl(nonManifoldTriangles)],
      ['binary', () => binaryStl(nonManifoldTriangles)],
    ] as const) {
      const m = await parseStl(make());
      expect(m.isWatertight, label).toBe(false);
      expect(m.warnings, label).toContain('non-manifold edges: 1');
    }
  });
});

describe('octahedron tolerance', () => {
  it('matches the analytic volume and area', async () => {
    const m = await parseStl(binaryStl(octahedron(1)));
    // |x|+|y|+|z| <= 1 has volume 4/3 and area 4*sqrt(3).
    expect(m.volume).toBeCloseTo(4 / 3, 4);
    expect(m.area).toBeCloseTo(4 * Math.sqrt(3), 4);
    expect(m.isWatertight).toBe(true);
  });
});

describe('scaling', () => {
  it('reports raw units (side-10 cube -> volume 1000)', async () => {
    const scaled = unitCubeTriangles.map(
      (t) => t.map((v) => v.map((c) => c * 10)) as (typeof unitCubeTriangles)[number],
    );
    const m = await parseStl(binaryStl(scaled));
    expect(m.volume).toBeCloseTo(1000, 3);
    expect(m.area).toBeCloseTo(600, 3);
  });
});
