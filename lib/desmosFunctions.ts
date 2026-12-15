// The functions we define ourselves, as plain number functions: Desmos
// behaviour the Compute Engine lacks or gets wrong. computeEngine declares
// each one under its name; a call whose arguments aren't all numbers stays
// symbolic.

export type DesmosFunction = {
  /** Parameter types in the Compute Engine's signature syntax: `number, integer?`, `number+`. */
  params: string;
  /** The result is an angle in radians, shown in the current angle unit. */
  returnsAngle?: true;
  evaluate: (...args: number[]) => number;
};

function factorial(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// Γ(x) by the Lanczos approximation (g = 7), good to about 15 digits.
const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];
export function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  const z = x - 1;
  const t = z + 7.5;
  const sum = LANCZOS.slice(1).reduce((s, c, i) => s + c / (z + i + 1), LANCZOS[0]);
  return Math.sqrt(2 * Math.PI) * t ** (z + 0.5) * Math.exp(-t) * sum;
}

// n! as Γ(n+1), like Desmos: 3.5! ≈ 11.63, and negative integers are
// undefined. The built-in Factorial truncates non-integers (3.5! = 24).
function factorialOf(n: number): number {
  if (!Number.isInteger(n)) return gamma(n + 1);
  return n < 0 ? NaN : factorial(n);
}

// nCr and nPr: n! / (n−r)!, also divided by r! for combinations.
const choose = (combinations: boolean) => (n: number, r: number) => {
  if (r < 0 || r > n) return NaN;
  const permutations = factorialOf(n) / factorialOf(n - r);
  return combinations ? permutations / factorialOf(r) : permutations;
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

const one = (evaluate: (x: number) => number): DesmosFunction => ({ params: 'number', evaluate });
const two = (evaluate: (a: number, b: number) => number): DesmosFunction => ({ params: 'number, number', evaluate });
const list = (evaluate: (...values: number[]) => number): DesmosFunction => ({ params: 'number+', evaluate });

/**
 * Keyed by the Compute Engine's name for the function: its own name where we
 * replace a built-in (`Round`, `Sinh`), or the name MathQuill writes where the
 * CE reads no LaTeX for it (`\operatorname{csch}` is the call `csch`).
 */
export const DESMOS_FUNCTIONS: Record<string, DesmosFunction> = {
  // `fact` is factorial for the `(…)!` form; see rewriteFactorials.
  Factorial: one(factorialOf),
  fact: one(factorialOf),
  nCr: two(choose(true)),
  nPr: two(choose(false)),
  // The built-in Round takes one argument; round(value, places) is what the
  // signature help promises.
  Round: { params: 'number, integer?', evaluate: roundTo },

  var: list(sampleVariance),
  stdev: list((...values) => Math.sqrt(sampleVariance(...values))),
  stdevp: list((...values) => Math.sqrt(populationVariance(...values))),
  total: list((...values) => values.reduce((s, v) => s + v, 0)),

  sign: one(Math.sign),
  // Desmos's mod takes the sign of the divisor: mod(-7, 3) = 2.
  mod: two((a, b) => a - b * Math.floor(a / b)),

  // Hyperbolic functions take and give plain numbers, not angles, so sinh(1)
  // is 1.175 in degree mode too, as on Desmos. The CE's own versions convert
  // their argument like sin does.
  Sinh: one(Math.sinh),
  Cosh: one(Math.cosh),
  Tanh: one(Math.tanh),
  Coth: one((x) => 1 / Math.tanh(x)),
  Sech: one((x) => 1 / Math.cosh(x)),
  csch: one((x) => 1 / Math.sinh(x)),
  Arsinh: one(Math.asinh),
  Arcosh: one(Math.acosh),
  Artanh: one(Math.atanh),
  Arcoth: one((x) => Math.atanh(1 / x)),
  Arsech: one((x) => Math.acosh(1 / x)),
  Arcsch: one((x) => Math.asinh(1 / x)),

  // arccot(x) = π/2 − arctan(x), between 0 and π.
  arccot: { params: 'number', returnsAngle: true, evaluate: (x) => Math.PI / 2 - Math.atan(x) },
};
