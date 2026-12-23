// Long sums and products, worked out in decimals by compiling them to JavaScript.
// The Compute Engine adds a sum up as one exact fraction, whose digits grow with
// every term: seconds for some thousands of terms, for a fraction too long to
// show. In plain numbers a million terms take some milliseconds.

import { CancellationError, compile, type ComputeEngine, type Expression, type MathJsonExpression as Json } from '@cortex-js/compute-engine';

// How far off each step in JavaScript may be, as a part of its result.
const ROUNDING = 2 ** -53;
// How many digits are shown (formatNumber, in computeEngine.ts).
const DIGITS = 10;

/** The decimal of an `expr` with sums or products in it; null where rounding might change a digit that is shown. */
export function compiledSum(ce: ComputeEngine, expr: Expression): Expression | null {
  if (!expr.has(['Sum', 'Product'])) return null;
  const bound = errorOf(expr.json, new Set());
  if (bound === null) return null;
  const value = run(expr);
  if (value === null) return null;
  const roundings = run(ce.box(bound));
  if (roundings === null) return null;
  const [low, high] = [value - roundings * ROUNDING, value + roundings * ROUNDING];
  return low.toPrecision(DIGITS) === high.toPrecision(DIGITS) ? ce.number(value) : null;
}

// The compiled loop checks the engine's time limit as it goes.
function run(expr: Expression): number | null {
  try {
    const value = compile(expr, { fallback: false }).run?.();
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  } catch (error) {
    if (error instanceof CancellationError) throw error;
    return null;
  }
}

const abs = (x: Json): Json => ['Abs', x];
const plus = (...terms: Json[]): Json => ['Add', ...terms.filter((term) => term !== 0)];
// 0 stays 0 whatever it multiplies: what is exact adds no error, even where a slope is infinite.
const times = (...factors: Json[]): Json => factors.includes(0) ? 0 : ['Multiply', ...factors];
// The least size `x` may have, which is `off` by so much: nothing divided by it has a value where that is 0.
const least = (x: Json, off: Json): Json => off === 0 ? abs(x) : ['Max', 0, plus(abs(x), times(-ROUNDING, off))];
/** That `off` as a part of `x`. */
const part = (x: Json, off: Json): Json => off === 0 ? 0 : ['Divide', off, least(x, off)];

/**
 * How far off `json` may be once JavaScript has worked it out, in ROUNDINGs: how far
 * off its parts are, times how fast it changes with them, plus its own. Itself an
 * expression, with no value where a step overflows or may divide by 0. Null for a
 * function not listed here. `letters` are the ones sums run over: whole numbers, so exact.
 */
function errorOf(json: Json, letters: ReadonlySet<string>): Json | null {
  if (typeof json === 'number') return Number.isSafeInteger(json) ? 0 : abs(json);
  if (typeof json === 'string') return letters.has(json) ? 0 : json === 'Pi' || json === 'ExponentialE' ? json : null;
  if (!Array.isArray(json)) return 'num' in json ? abs(json) : null;

  const [op, ...args] = json as [string, ...Json[]];
  if (op === 'Sum' || op === 'Product') {
    const [term, ...limits] = args;
    const off = errorOf(term, new Set([...letters, ...limits.map((limit) => (limit as [string, string])[1])]));
    if (off === null) return null;
    const total = (each: Json): Json => ['Sum', each, ...limits];
    // Every term added rounds the sum so far.
    if (op === 'Sum') return plus(total(off), times(total(1), total(abs(term))));
    // On its way a product may also get too small for JavaScript, near e^-700, and lose digits there.
    const reach = total(abs(['Ln', abs(term)]));
    return times(abs(json), plus(total(plus(1, part(term, off))), ['Power', 'ExponentialE', plus(reach, -700)]));
  }

  const offs = args.map((arg) => errorOf(arg, letters));
  if (!offs.every((off) => off !== null)) return null;
  const [x, y] = args, [dx, dy] = offs;
  const power = (exponent: Json, off: Json) =>
    times(abs(json), plus(times(abs(exponent), part(x, dx)), times(abs(['Ln', abs(x)]), off), 1));
  // An angle is rounded once more when it is turned into radians.
  const angle = plus(dx, abs(x));
  switch (op) {
    case 'Negate':
    case 'Abs': return dx;
    case 'Add': return plus(...offs, abs(json));
    case 'Multiply': return plus(...offs.map((off, i) => times(off, ...args.filter((_, j) => j !== i).map(abs))), abs(json));
    case 'Rational':
    case 'Divide': return plus(times(['Divide', 1, least(y, dy)], dx), times(abs(json), plus(part(y, dy), 1)));
    case 'Power':
      // A whole power divides by nothing: its base may be 0.
      if (typeof y === 'number' && y > 1) return plus(times(y, ['Power', plus(abs(x), times(ROUNDING, dx)), y - 1], dx), abs(json));
      return power(y, dy);
    case 'Sqrt': return power(0.5, 0);
    case 'Root': return power(['Divide', 1, y], abs(['Divide', 1, y]));
    case 'Ln': return plus(part(x, dx), abs(json));
    case 'Sin': return plus(times(abs(['Cos', x]), angle), abs(json));
    case 'Cos': return plus(times(abs(['Sin', x]), angle), abs(json));
    case 'Tan': return plus(['Divide', angle, ['Power', least(['Cos', x], angle), 2]], abs(json));
    default: return null;
  }
}
