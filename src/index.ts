export { parseStl } from './parse';
export { computeWeight } from './weight';
export { computeMetrics } from './core';
export { isWorkerAvailable } from './worker/run-in-worker';

export type { StlInput } from './input';
export type {
  BoundingBox,
  CoreOptions,
  ParseOptions,
  StlMetrics,
  UnitScale,
  Vec3,
} from './types';
