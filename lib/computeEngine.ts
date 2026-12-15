import { ComputeEngine, isSymbol, type Expression } from '@cortex-js/compute-engine';
import { scanParens } from './brackets';
import { DESMOS_FUNCTIONS } from './desmosFunctions';
import { isUnfinishedCall } from './functionHints';

let _ce: ComputeEngine | null = null;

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

// Results in radians, shown in the current angle unit.
function toAngleUnit(ce: ComputeEngine, radians: number): number {
  return ce.angularUnit === 'deg' ? (radians * 180) / Math.PI : radians;
}

function registerCustomFunctions(ce: ComputeEngine): void {
  for (const [name, fn] of Object.entries(DESMOS_FUNCTIONS)) {
    ce.declare(name, {
      signature: `(${fn.params}) -> number`,
      evaluate: (args: readonly Expression[]) => {
        const values = args.map(numVal);
        // undefined leaves the call symbolic: round(x) stays round(x).
        if (!values.every((v): v is number => v !== null)) return undefined;
        const result = fn.evaluate(...values);
        return ce.number(fn.returnsAngle ? toAngleUnit(ce, result) : result);
      },
    });
  }

  // τ = 2π.
  ce.assign('tau', ce.box(['Multiply', 2, 'Pi']).N());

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

// Every read of the user's LaTeX goes through the same rewrites.
function parse(latex: string): Expression {
  return getCE().parse(rewritePercentOf(rewriteFactorials(latex)));
}

// Empty slots MathQuill leaves while typing: `\frac{1}{}`, `\sqrt{}`, `\left(\right)`.
const EMPTY_GROUP = /\{\s*\}/g;
const EMPTY_BRACKETS = /\\left(\(|\[|\|)\s*\\right(\)|\]|\|)/g;

// Whether unreadable `latex` fails only because it isn't finished: filling
// its empty slots, or adding a number at the end, makes it valid.
function readableOnceFinished(latex: string): boolean {
  const filled = latex.replace(EMPTY_GROUP, '{1}').replace(EMPTY_BRACKETS, '\\left$1 1\\right$2');
  return parse(filled).isValid || parse(`${filled}1`).isValid;
}

/**
 * Evaluates `latex`. Returns 'Undefined' for a valid expression with no
 * value (1/0); 'Unfinished' for one still being typed (`2+`, `\frac{1}{}`,
 * `\operatorname{nCr}` without its arguments); and null for one no further
 * typing could make readable (`2+*3`, `2)`).
 */
export function evaluateLatex(
  latex: string,
  angleMode: 'RAD' | 'DEG',
  variables: Variables = {},
): Evaluation | 'Undefined' | 'Unfinished' | null {
  try {
    if (isUnfinishedCall(latex)) return 'Unfinished';
    const ce = getCE();

    ce.angularUnit = angleMode === 'DEG' ? 'deg' : 'rad';

    let expr = parse(latex);
    if (!expr.isValid) return readableOnceFinished(latex) ? 'Unfinished' : null;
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
