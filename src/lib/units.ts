// Volume conversion. No runtime dependencies, so it can be unit tested with `npm test`.

/** Metres in one foot. Exact by definition. */
export const METRES_PER_FOOT = 0.3048;

/** Cubic metres in one cubic foot: 0.3048 cubed, which is exactly 0.028316846592. */
export const M3_PER_CUFT = METRES_PER_FOOT ** 3;

export function cuftToM3(cuft: number): number {
  return cuft * M3_PER_CUFT;
}

export function m3ToCuft(m3: number): number {
  return m3 / M3_PER_CUFT;
}

const formatters = new Map<number, Intl.NumberFormat>();

/** Fixed decimals with thousands separators, for example 1,234.568. */
export function formatNumber(value: number, digits: number): string {
  let f = formatters.get(digits);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    formatters.set(digits, f);
  }
  return f.format(value);
}

export interface VolumeLine {
  qty: number;
  /** Cubic feet for one unit, or null when no volume is recorded. */
  volumeCuft: number | null;
}

export interface Volume {
  cuft: number;
  m3: number;
}

/** Volume of one line: quantity times the per-unit volume. Null when none is recorded. */
export function lineVolume(line: VolumeLine): Volume | null {
  if (line.volumeCuft === null) return null;
  const cuft = line.qty * line.volumeCuft;
  return { cuft, m3: cuftToM3(cuft) };
}

/**
 * Total volume of several lines. Sums the unrounded cubic feet and converts once, so the total
 * is not affected by rounding of individual lines. Lines without a volume are skipped and counted.
 */
export function totalVolume(lines: VolumeLine[]): Volume & { linesWithoutVolume: number } {
  let cuft = 0;
  let missing = 0;
  for (const line of lines) {
    const v = lineVolume(line);
    if (v) cuft += v.cuft;
    else missing++;
  }
  return { cuft, m3: cuftToM3(cuft), linesWithoutVolume: missing };
}
