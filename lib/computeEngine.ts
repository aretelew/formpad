import { ComputeEngine, isSymbol, type Expression } from '@cortex-js/compute-engine';
import { scanParens } from './brackets';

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

  // n! as Γ(n+1), like Desmos: 3.5! ≈ 11.63, and negative integers are
  // undefined. The built-in Factorial truncates non-integers (3.5! = 24).
  // `fact` is the same function for the `(…)!` form, see rewriteFactorials.
  const factorialOf = (args: readonly Expression[]) => {
    const n = numVal(args[0]);
    if (n === null) return undefined;
    if (Number.isInteger(n) && n >= 0) return ce.number(factorial(n));
    if (Number.isInteger(n)) return ce.symbol('NaN');
    return ce.box(['Gamma', n + 1]).N();
  };
  ce.declare('Factorial', { signature: '(number) -> number', evaluate: factorialOf });
  ce.declare('fact', { signature: '(number) -> number', evaluate: factorialOf });

  // Symbolic helpers offered by the signature help. Undeclared, the CE reads
  // `simplify(x+x)` as the product simplify·(x+x).
  const symbolic = (op: (arg: Expression) => Expression) => ({
    signature: '(any) -> any',
    lazy: true,
    evaluate: (args: readonly Expression[]) => op(args[0].canonical),
  });
  ce.declare('simplify', symbolic((arg) => arg.simplify()));
  ce.declare('expand', symbolic((arg) => ce.box(['Expand', arg]).evaluate()));
  ce.declare('factor', symbolic((arg) => ce.box(['Factor', arg]).evaluate()));
}

// The CE parses `(-1)!` as −(1!), so a bracketed group followed by "!" is
// rewritten as a call, `\operatorname{fact}\left(-1\right)`, before parsing.
function rewriteFactorials(latex: string): string {
  let out = latex;
  for (;;) {
    const pair = scanParens(out).pairs.find((p) => out[p.end] === '!');
    if (!pair) return out;
    out = `${out.slice(0, pair.open)}\\operatorname{fact}${out.slice(pair.open, pair.end)}${out.slice(pair.end + 1)}`;
  }
}

// Desmos's "a % of b" is a/100 · b.
function rewritePercentOf(latex: string): string {
  return latex.replace(/\\%\s*(?:\\operatorname\{of\}|of)/g, '\\%\\cdot ');
}

// Numbers are shown as Desmos shows them: up to 10 significant digits, and
// "a×10^b" (mantissa up to 9 digits) at or above 10^9 or below 10^-3, where
// printing every digit would suggest precision the double doesn't have.
export function formatNumber(value: number): string {
  // Round first, so 999999999.99 counts as the 1×10^9 it prints as.
  const rounded = Number(value.toPrecision(10));
  if (rounded === 0) return '0';
  const abs = Math.abs(rounded);
  if (abs >= 1e9 || abs < 1e-3) {
    const [mantissa, exponent] = value.toExponential(8).split('e');
    return `${parseFloat(mantissa)}\\times10^{${Number(exponent)}}`;
  }
  return String(rounded);
}

export type Evaluation = {
  /** LaTeX to show after "=". */
  display: string;
  /** The value, for `ans` and variables; null for a symbolic result. */
  value: number | null;
};

/** Values to substitute, keyed by the CE's symbol name (`a`, `x_1`, `ans`). */
export type Variables = Record<string, number>;

/** The symbol `latex` names, if it is free to define: `x_{1}` → `x_1`, but not `e` or `\pi`. */
export function symbolName(latex: string): string | null {
  const expr = getCE().parse(latex);
  return isSymbol(expr) && expr.unknowns.includes(expr.symbol) ? expr.symbol : null;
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

/**
 * Evaluates `latex`. Returns 'Undefined' for a valid expression with no
 * value (1/0), and null for one the CE can't read (`1+`).
 */
export function evaluateLatex(
  latex: string,
  angleMode: 'RAD' | 'DEG',
  variables: Variables = {},
): Evaluation | 'Undefined' | null {
  try {
    const ce = getCE();

    ce.angularUnit = angleMode === 'DEG' ? 'deg' : 'rad';

    let expr = ce.parse(rewritePercentOf(rewriteFactorials(latex)));
    if (!expr.isValid) return null;
    const known = Object.keys(variables).filter((name) => expr.unknowns.includes(name));
    if (known.length) expr = expr.subs(Object.fromEntries(known.map((name) => [name, ce.number(variables[name])])));

    // `.N()` is unreliable on symbolic expressions (CE 0.55.6 drops the root
    // in √(c·x), so `\sqrt{x}` came out as `x`), and on its own it turns
    // 10^{-10} into 0. Keep symbolic results exact; evaluate closed
    // expressions first, then approximate.
    const result = expr.unknowns.length ? expr.evaluate() : expr.evaluate().N();
    const val = result.valueOf();

    if (typeof val === 'number') {
      if (!isFinite(val)) return 'Undefined';
      return { display: formatNumber(val), value: val };
    }

    // Like Desmos with complex mode off (its default): no real value, no result.
    if (!expr.unknowns.length && typeof result.im === 'number' && result.im !== 0) return 'Undefined';

    // For non-numeric results (symbolic), return the LaTeX representation
    const latex_out = toKatexLatex(result.latex);
    if (latex_out && latex_out !== 'Undefined' && latex_out !== 'NaN' && !latex_out.includes('infty')) {
      return { display: latex_out, value: null };
    }

    return 'Undefined';
  } catch {
    return null;
  }
}
