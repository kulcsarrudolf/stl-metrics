/** A 3-component vector `[x, y, z]`. */
export type Vec3 = [number, number, number];

/**
 * Model unit expressed as millimetres-per-unit.
 *
 * STL files store raw, unitless numbers. To turn a volume into a weight you must
 * declare what one unit means. Pass a preset (`'mm' | 'cm' | 'm' | 'in'`) or a
 * raw number of millimetres per model unit.
 */
export type UnitScale = 'mm' | 'cm' | 'm' | 'in' | number;

/** Options accepted by {@link parseStl}. */
export interface ParseOptions {
  /**
   * Run parsing off the main thread. Uses a Blob-URL `Worker` in browsers and
   * `worker_threads` in Node, auto-detected. Falls back to inline execution when
   * no worker implementation is available. Default `false`.
   */
  worker?: boolean;
  /**
   * Material density in g/cm^3. When provided together with {@link unitScale},
   * the result includes a `weight` in grams.
   */
  density?: number;
  /**
   * What one model unit represents. Required to compute `weight`. See {@link UnitScale}.
   */
  unitScale?: UnitScale;
  /** Compute the solid centre of mass. Default `true`. */
  centerOfMass?: boolean;
  /** Run the manifold / watertight analysis. Default `true`. */
  watertight?: boolean;
}

/** Geometry-only options passed to the pure compute core. */
export interface CoreOptions {
  centerOfMass: boolean;
  watertight: boolean;
}

/** Axis-aligned bounding box in raw model units. */
export interface BoundingBox {
  min: Vec3;
  max: Vec3;
  /** `max - min` per axis. */
  size: Vec3;
}

/** Result of {@link parseStl}. All geometric values are in raw model units. */
export interface StlMetrics {
  /** How the file was decoded. */
  format: 'binary' | 'ascii';
  /** Number of triangles (facets) in the mesh. */
  triangleCount: number;
  /** Enclosed volume in raw units^3 (absolute value of the signed sum). */
  volume: number;
  /** Total surface area in raw units^2. */
  area: number;
  /** Axis-aligned bounding box. */
  boundingBox: BoundingBox;
  /**
   * Solid centre of mass in raw units, or `null` when the mesh is not watertight
   * (the centroid is only meaningful for a closed solid) or the check was disabled.
   */
  centerOfMass: Vec3 | null;
  /** Whether every edge is shared by exactly two triangles (a closed manifold). */
  isWatertight: boolean;
  /** Non-fatal geometry issues, e.g. `'non-manifold edges: 12'`. */
  warnings: string[];
  /** Estimated mass in grams. Present only when `density` and `unitScale` were given. */
  weight?: number;
}
