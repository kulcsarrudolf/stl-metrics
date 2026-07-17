import { computeMetrics } from './core';
import { toArrayBuffer, type StlInput } from './input';
import { computeWeight } from './weight';
import { isWorkerAvailable, runInWorker } from './worker/run-in-worker';
import type { CoreOptions, ParseOptions, StlMetrics } from './types';

/**
 * Parse an STL file and compute its geometric metrics.
 *
 * Works identically in the browser and Node. Accepts an `ArrayBuffer`, a
 * `TypedArray`/`Buffer`, a `Blob`/`File`, a stream, or (in Node) a file path.
 *
 * @example
 * ```ts
 * const metrics = await parseStl(file);                       // raw geometry
 * const withWeight = await parseStl(file, {                   // + estimated grams
 *   density: 1.24, unitScale: 'mm', worker: true,
 * });
 * ```
 */
export async function parseStl(input: StlInput, options: ParseOptions = {}): Promise<StlMetrics> {
  const { density, unitScale } = options;
  if ((density == null) !== (unitScale == null)) {
    throw new Error('Computing weight requires both `density` and `unitScale`');
  }

  const buffer = await toArrayBuffer(input);
  const coreOptions: CoreOptions = {
    centerOfMass: options.centerOfMass !== false,
    watertight: options.watertight !== false,
  };

  let metrics: StlMetrics;
  if (options.worker && isWorkerAvailable()) {
    metrics = await runInWorker(buffer, coreOptions);
  } else {
    metrics = computeMetrics(buffer, coreOptions);
  }

  if (density != null && unitScale != null) {
    metrics.weight = computeWeight(metrics.volume, { density, unitScale });
  }

  return metrics;
}
