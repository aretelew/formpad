// Calculus the Compute Engine reads but doesn't finish on its own. Derivatives,
// indefinite integrals, Σ and Π it works out itself; this module gets the
// keypad's LaTeX into a form it reads, and turns limits and definite
// integrals into numbers.

import { isFunction, isSymbol, type ComputeEngine, type Expression } from '@cortex-js/compute-engine';
import { integrate, limit } from './numeric';

// MathQuill writes ∫ with empty bounds even when it has none, and the keypad's
// lim as the letters "lim"; the CE reads ∂/∂x and d²/dx² as fractions.
const REWRITES: [RegExp, string][] = [
  [/\\int_\{\s*\}\^\{\s*\}/g, '\\int '],
  [/(^|[^\\a-zA-Z])lim_/g, '$1\\lim_'],
  [/\\frac\{\\partial\}\{\\partial\s*([a-zA-Z])\}/g, '\\frac{d}{d$1}'],
  [/\\frac\{d\^\{2\}\}\{d([a-zA-Z])\^\{2\}\}/g, '\\frac{d}{d$1}\\frac{d}{d$1}'],
];

export function rewriteCalculus(latex: string): string {
  return REWRITES.reduce((out, [pattern, replacement]) => out.replace(pattern, replacement), latex);
}

/** A derivative with no variable yet (d/d, ∂/∂): the row is still being typed. */
export function lacksVariable(latex: string): boolean {
  return /\\frac\{(?:d|\\partial|d\^\{2\})\}\{(?:d|\\partial|d\^\{2\})\}/.test(latex);
}

/**
 * `expr` with each limit and definite integral replaced by its number. The CE
 * leaves limits unevaluated (and takes them in radians whatever the angle
 * mode), and estimates definite integrals by random sampling.
 */
export function resolveCalculus(ce: ComputeEngine, expr: Expression): Expression {
  if (!isFunction(expr)) return expr;
  const value = NUMERIC[expr.operator]?.(ce, expr.ops) ?? null;
  if (value !== null) return ce.number(value);
  const ops = expr.ops.map((op) => resolveCalculus(ce, op));
  return ops.every((op, i) => op === expr.ops[i]) ? expr : ce.box([expr.operator, ...ops]);
}

// ["Integrate", fn, ["Limits", x, a, b]] as a number; null for an indefinite
// integral (its bounds are Nothing), which the CE does exactly.
function definiteIntegral(ce: ComputeEngine, [fn, limits]: readonly Expression[]): number | null {
  const f = numberFunction(ce, fn);
  const [a, b] = isFunction(limits) ? limits.ops.slice(1).map(numberValue) : [NaN, NaN];
  return f && !Number.isNaN(a) && !Number.isNaN(b) ? integrate(f, a, b) : null;
}

// ["Limit", fn, a] as a number.
function limitOf(ce: ComputeEngine, [fn, point]: readonly Expression[]): number | null {
  const f = numberFunction(ce, fn);
  const a = point ? numberValue(point) : NaN;
  return f && !Number.isNaN(a) ? limit(f, a) : null;
}

// ["Function", body, x] as a plain function of x, in the current angle mode;
// NaN where it has no number. Approximated directly: evaluated exactly first,
// (1+1/x)^x at x = 40000 is a fraction with 180,000 digits.
function numberFunction(ce: ComputeEngine, fn: Expression | undefined): ((x: number) => number) | null {
  if (!isFunction(fn)) return null;
  const [block, variable] = fn.ops;
  if (!isSymbol(variable)) return null;
  // The parser wraps the body in a one-statement Block, which N() doesn't look into.
  const body = isFunction(block) && block.operator === 'Block' && block.nops === 1 ? block.ops[0] : block;
  return (x) => numberValue(body.subs({ [variable.symbol]: ce.number(x) }));
}

const NUMERIC: Record<string, (ce: ComputeEngine, ops: readonly Expression[]) => number | null> = {
  Integrate: definiteIntegral,
  Limit: limitOf,
};

function numberValue(expr: Expression): number {
  const value = expr.N().valueOf();
  return typeof value === 'number' ? value : NaN;
}
