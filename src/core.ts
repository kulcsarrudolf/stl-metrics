import type { CoreOptions, StlMetrics } from './types';

/**
 * Pure, self-contained STL -> metrics computation.
 *
 * IMPORTANT: this function must reference **nothing** from module scope. Every
 * helper is nested inside it. It is serialized with `Function.prototype.toString`
 * and re-instantiated inside a Web Worker / `worker_threads` worker, where module
 * closures do not exist. Keeping it hermetic is what lets the worker path run with
 * zero bundler configuration. See `src/worker/run-in-worker.ts`.
 *
 * It is also the single source of truth for the main-thread (inline) path, so the
 * two paths can never drift.
 */
export function computeMetrics(buffer: ArrayBuffer, options: CoreOptions): StlMetrics {
  const wantCenterOfMass = options.centerOfMass !== false;
  const runWatertight = options.watertight !== false;

  const byteLength = buffer.byteLength;
  const view = new DataView(buffer);

  // --- Format detection -----------------------------------------------------
  // Robust binary detection: the header declares a triangle count at offset 80,
  // and a binary file is exactly 84 + count * 50 bytes. This holds even when the
  // binary payload happens to begin with the ASCII token "solid", which trips up
  // the naive prefix check used by older libraries.
  let format: 'binary' | 'ascii' | null = null;
  if (byteLength >= 84) {
    const declared = view.getUint32(80, true);
    if (84 + declared * 50 === byteLength) format = 'binary';
  }
  if (format === null) {
    const headLen = Math.min(byteLength, 512);
    const head = new TextDecoder().decode(new Uint8Array(buffer, 0, headLen));
    const trimmed = head.replace(/^[\s﻿]+/, '').toLowerCase();
    if (trimmed.startsWith('solid') && (head.includes('facet') || head.includes('vertex'))) {
      format = 'ascii';
    }
  }
  if (format === null) {
    throw new Error('Not a valid STL file: could not detect binary or ASCII format');
  }

  // --- Parse to a flat positions array (9 floats per triangle) ---------------
  let positions: Float32Array;
  if (format === 'binary') {
    const triangleCount = view.getUint32(80, true);
    positions = new Float32Array(triangleCount * 9);
    let off = 84;
    for (let t = 0; t < triangleCount; t++) {
      off += 12; // skip the 3-float facet normal
      const base = t * 9;
      for (let j = 0; j < 9; j++) {
        positions[base + j] = view.getFloat32(off, true);
        off += 4;
      }
      off += 2; // skip the 2-byte attribute count
    }
  } else {
    const text = new TextDecoder().decode(new Uint8Array(buffer));
    // Scan directly for `vertex x y z` lines instead of `text.split(/\s+/)`, which would
    // allocate one substring per whitespace-separated token across the whole file. The regex
    // matches only the `vertex` keyword (word-bounded, so it never fires inside another token)
    // and its three following numbers, coerced with the same unary `+` as before.
    const coords: number[] = [];
    const re = /\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      coords.push(+m[1], +m[2], +m[3]);
    }
    positions = Float32Array.from(coords);
  }

  const triangleCount = (positions.length / 9) | 0;
  if (triangleCount === 0) {
    throw new Error('Not a valid STL file: no triangles found');
  }

  // --- Geometry: volume, area, bounding box, centroid moment -----------------
  let volSum = 0; // signed volume (sum of tetrahedron volumes)
  let area = 0;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  let comX = 0,
    comY = 0,
    comZ = 0; // sum of signedVol * tetraCentroid
  let degenerate = 0;

  for (let t = 0; t < triangleCount; t++) {
    const o = t * 9;
    const ax = positions[o],
      ay = positions[o + 1],
      az = positions[o + 2];
    const bx = positions[o + 3],
      by = positions[o + 4],
      bz = positions[o + 5];
    const cx = positions[o + 6],
      cy = positions[o + 7],
      cz = positions[o + 8];

    if (ax < minX) minX = ax;
    if (bx < minX) minX = bx;
    if (cx < minX) minX = cx;
    if (ay < minY) minY = ay;
    if (by < minY) minY = by;
    if (cy < minY) minY = cy;
    if (az < minZ) minZ = az;
    if (bz < minZ) minZ = bz;
    if (cz < minZ) minZ = cz;
    if (ax > maxX) maxX = ax;
    if (bx > maxX) maxX = bx;
    if (cx > maxX) maxX = cx;
    if (ay > maxY) maxY = ay;
    if (by > maxY) maxY = by;
    if (cy > maxY) maxY = cy;
    if (az > maxZ) maxZ = az;
    if (bz > maxZ) maxZ = bz;
    if (cz > maxZ) maxZ = cz;

    // signed tetrahedron volume = dot(a, cross(b, c)) / 6
    const crossX = by * cz - bz * cy;
    const crossY = bz * cx - bx * cz;
    const crossZ = bx * cy - by * cx;
    const sv = (ax * crossX + ay * crossY + az * crossZ) / 6;
    volSum += sv;

    // triangle area = 0.5 * |(b - a) x (c - a)|
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az;
    const vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const triArea = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
    area += triArea;
    if (triArea === 0) degenerate++;

    // tetrahedron centroid = (a + b + c + origin) / 4
    comX += (sv * (ax + bx + cx)) / 4;
    comY += (sv * (ay + by + cy)) / 4;
    comZ += (sv * (az + bz + cz)) / 4;
  }

  const volume = Math.abs(volSum);
  const sizeX = maxX - minX,
    sizeY = maxY - minY,
    sizeZ = maxZ - minZ;

  // --- Watertight / manifold analysis ---------------------------------------
  const warnings: string[] = [];
  let isWatertight = false;

  if (runWatertight) {
    // Quantize vertices to merge coincident coordinates in a scale-invariant way,
    // then require every undirected edge to be shared by exactly two triangles.
    const maxSize = Math.max(sizeX, sizeY, sizeZ);
    const eps = maxSize > 0 ? maxSize * 1e-6 : 1e-8;
    const inv = 1 / eps;

    // Vertex dedup via an open-addressing hash table held in a typed array. Each slot stores
    // `id + 1` (0 marks an empty slot); the three quantized coordinates live in parallel
    // Int32Arrays indexed by id, so a hash collision is resolved by exact integer comparison
    // (never string equality). Compared with a chained `Map<number, number[]>`, this allocates
    // no per-vertex bucket array and does no Map lookups. Ids are still assigned in first-seen
    // order, identical to the previous implementations.
    const hashOf = (qx: number, qy: number, qz: number): number =>
      ((qx * 73856093) ^ (qy * 19349663) ^ (qz * 83492791)) >>> 0;

    // Size the table so it holds this mesh's vertices (at most 3 * triangleCount, usually far
    // fewer) at a low load factor, avoiding rehashes in the common case.
    let tableBits = 10;
    while (1 << tableBits < triangleCount * 2) tableBits++;
    let tableSize = 1 << tableBits;
    let tableMask = tableSize - 1;
    let table = new Int32Array(tableSize);
    let growAt = (tableSize * 3) >> 2; // rehash past 75% load

    let vertexCap = Math.max(1024, triangleCount);
    let qxs = new Int32Array(vertexCap);
    let qys = new Int32Array(vertexCap);
    let qzs = new Int32Array(vertexCap);
    let vertexCount = 0;

    const rehash = (): void => {
      tableBits++;
      tableSize = 1 << tableBits;
      tableMask = tableSize - 1;
      table = new Int32Array(tableSize);
      growAt = (tableSize * 3) >> 2;
      for (let id = 0; id < vertexCount; id++) {
        let s = hashOf(qxs[id], qys[id], qzs[id]) & tableMask;
        while (table[s] !== 0) s = (s + 1) & tableMask;
        table[s] = id + 1;
      }
    };

    const vid = (x: number, y: number, z: number): number => {
      const qx = Math.round(x * inv);
      const qy = Math.round(y * inv);
      const qz = Math.round(z * inv);
      let slot = hashOf(qx, qy, qz) & tableMask;
      for (;;) {
        const entry = table[slot];
        if (entry === 0) {
          const id = vertexCount++;
          if (id === vertexCap) {
            vertexCap *= 2;
            const gx = new Int32Array(vertexCap);
            gx.set(qxs);
            qxs = gx;
            const gy = new Int32Array(vertexCap);
            gy.set(qys);
            qys = gy;
            const gz = new Int32Array(vertexCap);
            gz.set(qzs);
            qzs = gz;
          }
          qxs[id] = qx;
          qys[id] = qy;
          qzs[id] = qz;
          table[slot] = id + 1;
          if (vertexCount >= growAt) rehash();
          return id;
        }
        const cand = entry - 1;
        if (qxs[cand] === qx && qys[cand] === qy && qzs[cand] === qz) return cand;
        slot = (slot + 1) & tableMask;
      }
    };

    // Collect the three undirected edges of every triangle as (lo, hi) endpoint-id pairs.
    const edgeTotal = triangleCount * 3;
    const eLo = new Int32Array(edgeTotal);
    const eHi = new Int32Array(edgeTotal);
    let e = 0;
    for (let t = 0; t < triangleCount; t++) {
      const o = t * 9;
      const i = vid(positions[o], positions[o + 1], positions[o + 2]);
      const j = vid(positions[o + 3], positions[o + 4], positions[o + 5]);
      const k = vid(positions[o + 6], positions[o + 7], positions[o + 8]);
      eLo[e] = i < j ? i : j;
      eHi[e] = i < j ? j : i;
      e++;
      eLo[e] = j < k ? j : k;
      eHi[e] = j < k ? k : j;
      e++;
      eLo[e] = k < i ? k : i;
      eHi[e] = k < i ? i : k;
      e++;
    }

    // Count how many triangles share each undirected edge. A watertight closed manifold has
    // every edge shared by exactly two triangles.
    let boundary = 0;
    let nonManifold = 0;
    const BASE = 0x4000000; // 2 ** 26
    if (vertexCount <= BASE) {
      // Pack each edge into one float-safe integer `lo * BASE + hi` (exact while ids stay under
      // 2**26) and sort, so identical edges form adjacent runs. Counting run lengths in a single
      // sorted pass is markedly cheaper than a hash map over ~3N edges.
      const keys = new Float64Array(edgeTotal);
      for (let x = 0; x < edgeTotal; x++) keys[x] = eLo[x] * BASE + eHi[x];
      keys.sort();
      let run = 1;
      for (let x = 1; x < edgeTotal; x++) {
        if (keys[x] === keys[x - 1]) {
          run++;
        } else {
          if (run === 1) boundary++;
          else if (run > 2) nonManifold++;
          run = 1;
        }
      }
      if (run === 1) boundary++;
      else if (run > 2) nonManifold++;
    } else {
      // Pathological mesh with >67M unique vertices: the packing would overflow, so fall back
      // to string-keyed counting. Not reachable for any in-memory STL, but kept for safety.
      const edgeCounts = new Map<string, number>();
      for (let x = 0; x < edgeTotal; x++) {
        const key = eLo[x] + '_' + eHi[x];
        edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
      }
      for (const count of edgeCounts.values()) {
        if (count === 1) boundary++;
        else if (count > 2) nonManifold++;
      }
    }
    isWatertight = boundary === 0 && nonManifold === 0;
    if (boundary > 0) warnings.push('boundary (open) edges: ' + boundary);
    if (nonManifold > 0) warnings.push('non-manifold edges: ' + nonManifold);
  } else {
    warnings.push('watertight check skipped');
  }

  if (degenerate > 0) warnings.push('degenerate (zero-area) triangles: ' + degenerate);

  // The solid centroid is only meaningful for a closed solid.
  const centerOfMass =
    wantCenterOfMass && volSum !== 0 && (isWatertight || !runWatertight)
      ? ([comX / volSum, comY / volSum, comZ / volSum] as [number, number, number])
      : null;

  return {
    format,
    triangleCount,
    volume,
    area,
    boundingBox: {
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
      size: [sizeX, sizeY, sizeZ],
    },
    centerOfMass,
    isWatertight,
    warnings,
  };
}
