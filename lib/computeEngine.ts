import { ComputeEngine, type Expression } from '@cortex-js/compute-engine';

let _ce: ComputeEngine | null = null;

function factorial(n: number): number {
  if (n < 0 || !Number.isInteger(n)) return NaN;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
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
  // nCr and nPr: n! / (n−r)!, also divided by r! for combinations. assign(),
  // unlike declare(), can overwrite the symbols CE auto-declares when parsing.
  const choose = (combinations: boolean) => (args: readonly Expression[]) => {
    const [n, r] = args.map(numVal);
    if (n === null || r === null || r < 0 || r > n) return ce.symbol('NaN');
    const permutations = factorial(n) / factorial(n - r);
    return ce.number(combinations ? permutations / factorial(r) : permutations);
  };
  ce.assign('nCr', choose(true));
  ce.assign('nPr', choose(false));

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
