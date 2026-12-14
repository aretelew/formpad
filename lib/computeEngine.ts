import { ComputeEngine, type Expression } from '@cortex-js/compute-engine';

let _ce: ComputeEngine | null = null;

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// Multiplies by 10^places exactly by editing the exponent of the number's
// string form, so 1.005 shifts to 100.5 rather than 100.49999999999999.
function shiftDecimal(value: number, places: number): number {
  const [mantissa, exponent = '0'] = String(value).split('e');
  return Number(`${mantissa}e${Number(exponent) + places}`);
}

// Rounds half away from zero, like the built-in Round.
// Places beyond a double's precision leave the value as it is.
function roundTo(value: number, places: number): number {
  const shifted = shiftDecimal(Math.abs(value), places);
  if (!Number.isFinite(shifted)) return value;
  return Math.sign(value) * shiftDecimal(Math.round(shifted), -places);
}

function numVal(arg: Expression): number | null {
  const v = arg.N().valueOf();
  return typeof v === 'number' && isFinite(v) ? v : null;
}

function getCE(): ComputeEngine {
  if (!_ce) {
    _ce = new ComputeEngine();
    registerCustomFunctions(_ce);
  }
  return _ce;
}

function registerCustomFunctions(ce: ComputeEngine): void {
  // nCr and nPr: n! / (n−r)!, also divided by r! for combinations. They are
  // unknown to the CE, so parsing them auto-declares them, after which
  // ce.declare() throws; ce.assign() can still overwrite them.
  const choose = (combinations: boolean) => (args: readonly Expression[]) => {
    const [n, r] = args.map(numVal);
    if (n === null || r === null || r < 0 || r > n) return ce.symbol('NaN');
    const permutations = factorial(n) / factorial(n - r);
    return ce.number(combinations ? permutations / factorial(r) : permutations);
  };
  ce.assign('nCr', choose(true));
  ce.assign('nPr', choose(false));

  // The built-in Round takes one argument; redeclare it so round(value, places)
  // works as the signature help promises. Round is a library function, not an
  // auto-declared symbol, so ce.declare() can replace it whatever the order.
  // Negative places round to tens, hundreds… A non-numeric argument returns
  // undefined, which leaves round(x) symbolic like the built-in did.
  ce.declare('Round', {
    signature: '(number, integer?) -> number',
    evaluate: (args: readonly Expression[]) => {
      const value = numVal(args[0]);
      const places = args[1] === undefined ? 0 : numVal(args[1]);
      if (value === null || places === null) return undefined;
      return ce.number(roundTo(value, places));
    },
  });

  // stdev (sample, divides by n−1) and stdevp (population, divides by n).
  const standardDeviation = (sample: boolean) => ({
    signature: '(number+) -> number',
    evaluate: (args: readonly Expression[]) => {
      const vals = args.map(numVal).filter((v): v is number => v !== null);
      const divisor = sample ? vals.length - 1 : vals.length;
      if (divisor < 1) return ce.symbol('NaN');
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / divisor;
      return ce.number(Math.sqrt(variance));
    },
  });
  ce.declare('stdev', standardDeviation(true));
  ce.declare('stdevp', standardDeviation(false));
}

// Compute Engine serializes some constants with its own commands, which KaTeX
// rejects. The space keeps a preceding command intact (`\pi e`, not `\pie`).
const CE_LATEX_COMMANDS: [RegExp, string][] = [
  [/\\exponentialE(?![a-zA-Z])/g, 'e'],
  [/\\imaginaryI(?![a-zA-Z])/g, 'i'],
];

function toKatexLatex(latex: string): string {
  return CE_LATEX_COMMANDS.reduce(
    (out, [pattern, symbol]) =>
      out.replace(pattern, (_, offset: number) => (/[a-zA-Z]$/.test(out.slice(0, offset)) ? ' ' : '') + symbol),
    latex
  );
}

export function tryComputeEngine(
  latex: string,
  angleMode: 'RAD' | 'DEG'
): string | null {
  try {
    const ce = getCE();

    ce.angularUnit = angleMode === 'DEG' ? 'deg' : 'rad';

    const expr = ce.parse(latex);
    if (!expr.isValid) return null;

    // `.N()` is unreliable on symbolic expressions (CE 0.55.6 drops the root
    // in √(c·x), so `\sqrt{x}` came out as `x`). Keep symbolic results exact
    // and only approximate closed expressions.
    const result = expr.unknowns.length ? expr.evaluate() : expr.N();
    const val = result.valueOf();

    if (typeof val === 'number') {
      if (!isFinite(val)) return 'Undefined';
      // Trim floating-point noise: up to 10 significant digits
      const formatted = parseFloat(val.toPrecision(10));
      return String(formatted);
    }

    // For non-numeric results (symbolic), return the LaTeX representation
    const latex_out = toKatexLatex(result.latex);
    if (latex_out && latex_out !== 'Undefined' && latex_out !== 'NaN' && !latex_out.includes('infty')) {
      return latex_out;
    }

    return 'Undefined';
  } catch {
    return null;
  }
}
