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
    const tokens = text.split(/\s+/);
    const coords: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      if (tokens[i] === 'vertex') {
        coords.push(+tokens[i + 1], +tokens[i + 2], +tokens[i + 3]);
        i += 3;
      }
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
    const vertexIds = new Map<string, number>();
    const vid = (x: number, y: number, z: number): number => {
      const key = Math.round(x * inv) + ',' + Math.round(y * inv) + ',' + Math.round(z * inv);
      let id = vertexIds.get(key);
      if (id === undefined) {
        id = vertexIds.size;
        vertexIds.set(key, id);
      }
      return id;
    };
    const edgeCounts = new Map<string, number>();
    const addEdge = (i: number, j: number): void => {
      const key = i < j ? i + '_' + j : j + '_' + i;
      edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
    };
    for (let t = 0; t < triangleCount; t++) {
      const o = t * 9;
      const i = vid(positions[o], positions[o + 1], positions[o + 2]);
      const j = vid(positions[o + 3], positions[o + 4], positions[o + 5]);
      const k = vid(positions[o + 6], positions[o + 7], positions[o + 8]);
      addEdge(i, j);
      addEdge(j, k);
      addEdge(k, i);
    }
    let boundary = 0;
    let nonManifold = 0;
    for (const count of edgeCounts.values()) {
      if (count === 1) boundary++;
      else if (count > 2) nonManifold++;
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
