import type { UnitScale } from './types';

/** Millimetres per model unit for each preset. */
const UNIT_TO_MM: Record<Exclude<UnitScale, number>, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

function mmPerUnit(unitScale: UnitScale): number {
  if (typeof unitScale === 'number') {
    if (!(unitScale > 0))
      throw new Error('unitScale must be a positive number of millimetres per unit');
    return unitScale;
  }
  const mm = UNIT_TO_MM[unitScale];
  if (mm === undefined) throw new Error(`Unknown unitScale: ${String(unitScale)}`);
  return mm;
}

/**
 * Estimate mass in grams from a raw (unitless) volume.
 *
 * @param volumeRaw Volume in raw model units^3, e.g. `StlMetrics.volume`.
 * @param opts.density Material density in g/cm^3.
 * @param opts.unitScale What one model unit represents (see {@link UnitScale}).
 */
export function computeWeight(
  volumeRaw: number,
  opts: { density: number; unitScale: UnitScale },
): number {
  const scale = mmPerUnit(opts.unitScale);
  const volumeMm3 = volumeRaw * scale * scale * scale;
  const volumeCm3 = volumeMm3 / 1000;
  return volumeCm3 * opts.density;
}
