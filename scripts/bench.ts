/**
 * Micro-benchmark for `computeMetrics`, focused on the watertight / manifold pass.
 *
 * Generates a synthetic **binary** STL in memory (a grid of disjoint tetrahedra, so the
 * mesh is genuinely watertight and every edge is shared by exactly two triangles) and times
 * the compute kernel in three modes:
 *
 *   - full:            watertight + centre of mass (the default, heaviest path)
 *   - no-watertight:   `watertight: false` (skips the second pass and its two maps)
 *   - no-centerOfMass: `centerOfMass: false`
 *
 * Run with:  node scripts/bench.ts [triangleCount] [iterations]
 * (Node >= 22.6 strips the TypeScript types natively; no extra tooling required.)
 */
import { computeMetrics } from '../src/core.ts';
import type { CoreOptions } from '../src/types.ts';

/** Build a binary STL `ArrayBuffer` of ~`targetTriangles` triangles as disjoint tetrahedra. */
function makeBinaryStl(targetTriangles: number): ArrayBuffer {
  const tetCount = Math.max(1, Math.ceil(targetTriangles / 4));
  const triangleCount = tetCount * 4;

  // Unit tetrahedron: 4 vertices, 4 triangular faces (each edge shared by exactly 2 faces).
  const V = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const FACES = [
    [0, 2, 1],
    [0, 1, 3],
    [0, 3, 2],
    [1, 2, 3],
  ];

  const byteLength = 84 + triangleCount * 50;
  const buf = new ArrayBuffer(byteLength);
  const view = new DataView(buf);
  view.setUint32(80, triangleCount, true);

  // Lay tets out on a cubic grid with generous spacing so no vertices coincide across tets.
  const side = Math.ceil(Math.cbrt(tetCount));
  const spacing = 4;
  let off = 84;
  let placed = 0;
  for (let gx = 0; gx < side && placed < tetCount; gx++) {
    for (let gy = 0; gy < side && placed < tetCount; gy++) {
      for (let gz = 0; gz < side && placed < tetCount; gz++) {
        const ox = gx * spacing;
        const oy = gy * spacing;
        const oz = gz * spacing;
        for (const [a, b, c] of FACES) {
          off += 12; // leave the facet normal as zeros
          for (const vi of [a, b, c]) {
            view.setFloat32(off, V[vi][0] + ox, true);
            view.setFloat32(off + 4, V[vi][1] + oy, true);
            view.setFloat32(off + 8, V[vi][2] + oz, true);
            off += 12;
          }
          off += 2; // attribute byte count
        }
        placed++;
      }
    }
  }
  return buf;
}

function time(buffer: ArrayBuffer, options: CoreOptions, iters: number): number {
  // Warmup.
  for (let i = 0; i < 3; i++) computeMetrics(buffer, options);
  const start = performance.now();
  for (let i = 0; i < iters; i++) computeMetrics(buffer, options);
  return (performance.now() - start) / iters;
}

function main(): void {
  const targetTriangles = Number(process.argv[2] ?? 600_000);
  const iters = Number(process.argv[3] ?? 10);

  const buffer = makeBinaryStl(targetTriangles);
  const triangleCount = new DataView(buffer).getUint32(80, true);

  const modes: Array<[string, CoreOptions]> = [
    ['full (watertight + com)', { centerOfMass: true, watertight: true }],
    ['no-watertight', { centerOfMass: true, watertight: false }],
    ['no-centerOfMass', { centerOfMass: false, watertight: true }],
  ];

  // Sanity: the synthetic mesh must actually be watertight, else we are not benchmarking
  // the intended (heavy) code path.
  const sample = computeMetrics(buffer, { centerOfMass: true, watertight: true });
  if (!sample.isWatertight) {
    throw new Error('bench mesh is not watertight; fix the generator');
  }

  console.log(`triangles: ${triangleCount.toLocaleString()}  iters: ${iters}\n`);
  for (const [name, options] of modes) {
    const ms = time(buffer, options, iters);
    const tps = triangleCount / (ms / 1000);
    console.log(
      `${name.padEnd(26)} ${ms.toFixed(1).padStart(8)} ms   ${(tps / 1e6).toFixed(1)} M tri/s`,
    );
  }
}

main();
