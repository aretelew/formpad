// The functions we define ourselves, as plain number functions: Desmos
// behaviour the Compute Engine lacks or gets wrong. computeEngine declares
// each one under its name; a call whose arguments aren't all numbers stays
// symbolic.

export type DesmosFunction = {
  /** Parameter types in the Compute Engine's signature syntax: `number, integer?`, `number+`. */
  params: string;
  /** LaTeX that calls it, where the CE reads that LaTeX as something else. */
  latex?: string;
  evaluate: (...args: number[]) => number;
};

// Multiplies by 10^places exactly by editing the exponent of the number's
// string form, so 1.005 shifts to 100.5 rather than 100.49999999999999.
function shiftDecimal(value: number, places: number): number {
  const [mantissa, exponent = '0'] = String(value).split('e');
  return Number(`${mantissa}e${Number(exponent) + places}`);
}

// Rounds half away from zero. Negative places round to tens, hundreds…
// Places beyond a double's precision leave the value as it is.
function roundTo(value: number, places = 0): number {
  const shifted = shiftDecimal(Math.abs(value), places);
  if (!Number.isFinite(shifted)) return value;
  return Math.sign(value) * shiftDecimal(Math.round(shifted), -places);
}

// Sample variance divides by n−1, population variance by n.
const variance = (sample: boolean) => (...values: number[]) => {
  const divisor = sample ? values.length - 1 : values.length;
  if (divisor < 1) return NaN;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  return values.reduce((s, v) => s + (v - mean) ** 2, 0) / divisor;
};
const sampleVariance = variance(true);
const populationVariance = variance(false);

const list = (evaluate: (...values: number[]) => number): DesmosFunction => ({ params: 'number+', evaluate });

/**
 * Keyed by the Compute Engine's name for the function: its own name where we
 * replace a built-in (`Round`), or the name MathQuill writes where the CE has
 * none of its own (`\operatorname{stdev}` is the call `stdev`).
 */
export const DESMOS_FUNCTIONS: Record<string, DesmosFunction> = {
  // The built-in Round takes one argument; round(value, places) is what the
  // signature help promises.
  Round: { params: 'number, integer?', evaluate: roundTo },

  stdev: list((...values) => Math.sqrt(sampleVariance(...values))),
  stdevp: list((...values) => Math.sqrt(populationVariance(...values))),
  // The CE reads \operatorname{total} as Σ.
  total: { ...list((...values) => values.reduce((s, v) => s + v, 0)), latex: '\\operatorname{total}' },
};
