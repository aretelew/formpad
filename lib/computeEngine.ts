import { ComputeEngine, isExpression, isFunction, isSymbol, type Expression } from '@cortex-js/compute-engine';
import { scanParens } from './brackets';
import { lacksVariable, resolveCalculus, rewriteCalculus } from './calculus';
import { DESMOS_FUNCTIONS } from './desmosFunctions';

let _ce: ComputeEngine | null = null;

function numVal(arg: Expression): number | null {
  const v = arg.N().valueOf();
  return typeof v === 'number' && isFinite(v) ? v : null;
}

function getCE(): ComputeEngine {
  if (!_ce) {
    _ce = new ComputeEngine();
    // By default N() rounds anything under 10⁻¹⁰ to 0, so e^{-25} showed 0
    // rather than 1.39×10⁻¹¹, and integrands lost their tails.
    _ce.tolerance = 0;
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

  // solve(equation, variable): the real roots, as a list of numbers. The CE
  // solves linear, quadratic and some trig equations; for others it finds no
  // roots, which is an error rather than a claim that there are none.
  ce.declare('solve', {
    signature: '(any, any) -> any',
    lazy: true,
    evaluate: ([equation, variable]: readonly Expression[]) => {
      if (!isSymbol(variable)) return ce.error('expected-symbol');
      const solved = equation.canonical.solve(variable.symbol);
      // For one variable, solve gives its roots as expressions.
      const roots: Expression[] = [];
      for (const root of Array.isArray(solved) ? solved : []) if (isExpression(root)) roots.push(root.N());
      if (!roots.length) return ce.error('unsolved');
      // Like Desmos with complex mode off: only real roots, so x²=−1 has none.
      return ce.box(['List', ...roots.filter((root) => typeof root.valueOf() === 'number')]);
    },
  });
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

    const rewritten = rewriteCalculus(rewritePercentOf(rewriteFactorials(latex)));
    // An empty placeholder (`x^{ }`, a bound of Σ) means the row is still being typed.
    if (/\{\s*\}/.test(rewritten) || lacksVariable(rewritten)) return null;
    let expr = ce.parse(rewritten);
    if (!expr.isValid) return null;
    const known = Object.keys(variables).filter((name) => expr.unknowns.includes(name));
    if (known.length) expr = expr.subs(Object.fromEntries(known.map((name) => [name, ce.number(variables[name])])));
    expr = resolveCalculus(ce, expr);

    // `.N()` is unreliable on symbolic expressions (CE 0.55.6 drops the root
    // in √(c·x), so `\sqrt{x}` came out as `x`), and on its own it turns
    // 10^{-10} into 0. Keep symbolic results exact; evaluate closed
    // expressions first, then approximate.
    const result = expr.unknowns.length ? expr.evaluate() : expr.evaluate().N();
    // A function that failed, such as a solve the CE couldn't do.
    if (!result.isValid) return null;
    const val = result.valueOf();

    if (typeof val === 'number') {
      if (!isFinite(val)) return 'Undefined';
      return { display: formatNumber(val), value: val };
    }

    // A list of numbers, such as solve's roots: [2, −2].
    const items = isFunction(result) && result.operator === 'List' ? result.ops.map((item) => item.valueOf()) : null;
    if (items?.every((item): item is number => typeof item === 'number' && isFinite(item))) {
      return { display: `\\left[${items.map(formatNumber).join(',\\ ')}\\right]`, value: null };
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
