// What the calculator adds to the Compute Engine.

import { isExpression, isFunction, isString, isSymbol, type ComputeEngine, type Expression, type MathJsonExpression } from '@cortex-js/compute-engine';
import { DESMOS_FUNCTIONS, LIST_PARAMS } from './desmosFunctions';
import { askGiac } from './giac/client';
import { hasDecimal } from './exactForm';
import { FUNCTION_ENTRIES } from './functionProducts';
import { isMatrix } from './matrices';
import type { NumberSystem } from './modes';
import { byValue, readSolution, rootExpression, solveCommands, SOLVE_FAILURES, type Complex, type SolveFailure, type Solution } from './giac/solve';

// A solve() with no roots to give evaluates to an error the CE carries
// through whatever contains it (solve(…)+1) to the result's errors: PENDING
// while it waits for Giac, or the reason it failed. solveStatus reads them.
const PENDING = 'formpad-giac-pending';
const FAILED = 'formpad-solve-failed:';
const failedSolve = (ce: ComputeEngine, reason: SolveFailure) => ce.error(`${FAILED}${reason}`);

/**
 * Whether a solve in a result's `errors` is still waiting for Giac
 * ('pending'), and if not, why the first that failed did; null for neither.
 */
export function solveStatus(errors: readonly Expression[]): 'pending' | SolveFailure | null {
  const messages = errors.flatMap((error) => (isFunction(error) && isString(error.op1) ? [error.op1.string] : []));
  if (messages.includes(PENDING)) return 'pending';
  for (const message of messages) {
    const reason = SOLVE_FAILURES.find((failure) => message === `${FAILED}${failure}`);
    if (reason) return reason;
  }
  return null;
}

// A list argument stands for its items: stdev([1,2,3]) is stdev(1,2,3).
function spreadLists(args: readonly Expression[]): Expression[] {
  return args.flatMap((arg) => (isFunction(arg) && arg.operator === 'List' ? [...arg.ops] : [arg]));
}

function numVal(arg: Expression): number | null {
  const v = arg.N().valueOf();
  return typeof v === 'number' && isFinite(v) ? v : null;
}

/**
 * Adds what the calculator offers beyond the Compute Engine's own library:
 * Desmos's functions, τ, the symbolic helpers and solve, whose roots are in
 * the number system `numbers` gives at the time.
 */
export function extendEngine(ce: ComputeEngine, numbers: () => NumberSystem): void {
  // Desmos's functions, with LaTeX for those the CE would read as another.
  const entries = Object.entries(DESMOS_FUNCTIONS).flatMap(([name, fn]) =>
    fn.latex ? [{ name, latexTrigger: fn.latex, kind: 'function' as const }] : []
  );
  // The CE reads \operatorname{total} as Σ.
  entries.push({ name: 'total', latexTrigger: '\\operatorname{total}', kind: 'function' });
  entries.push({ name: 'RowReduce', latexTrigger: '\\operatorname{rref}', kind: 'function' });
  const { latexSyntax } = ce;
  if (!latexSyntax?.addEntries) throw new Error('The Compute Engine has no LaTeX dictionary to extend.');
  latexSyntax.addEntries([
    ...FUNCTION_ENTRIES,
    ...entries,
    // x% is x/100, exactly: the CE's own percent gives the decimal 0.5 for 50%.
    // A number right before % only reaches this in braces (lib/inputLatex.ts).
    {
      kind: 'postfix',
      latexTrigger: '\\%',
      precedence: 740,
      parse: (_parser: unknown, operand: MathJsonExpression): MathJsonExpression => ['Divide', operand, 100],
    },
  ]);

  for (const [name, fn] of Object.entries(DESMOS_FUNCTIONS)) {
    ce.declare(name, {
      signature: `(${fn.params}) -> number`,
      evaluate: (args: readonly Expression[]) => {
        const values = spreadLists(args).map(numVal);
        // undefined leaves the call symbolic: round(x) stays round(x).
        if (!values.every((v): v is number => v !== null)) return undefined;
        return ce.number(fn.evaluate(...values));
      },
    });
  }

  // total(values) is their sum, by the CE, so it is exact where they are:
  // total(1/2, 1/3) is 5/6.
  ce.declare('total', {
    signature: `(${LIST_PARAMS}) -> number`,
    evaluate: (args: readonly Expression[]) => ce.function('Add', spreadLists(args)).evaluate(),
  });

  // The CE reads any ^T as a transpose. Only a matrix has one: of anything else
  // it is a power, 2^T. Which it is shows once the operand's type is known.
  const transpose = ce.lookupDefinition('Transpose');
  if (!transpose || !('operator' in transpose)) throw new Error('The Compute Engine has no Transpose to extend.');
  const { type, evaluate } = transpose.operator;
  ce.declare('Transpose', {
    signature: '(value) -> value',
    type,
    evaluate,
    canonical: ([operand]) => {
      const base = operand.canonical;
      // _fn, as ce.function would come back here to make it canonical.
      return isMatrix(base) ? ce._fn('Transpose', [base]) : ce.function('Power', [base, ce.symbol('T')]);
    },
  });

  // τ = 2π.
  ce.assign('tau', ce.box(['Multiply', 2, 'Pi']));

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

  // solve(equation, variable): the roots, as a list, smallest first, in the
  // angle unit the calculator is set to; only the real ones, unless it is set
  // to complex numbers. They come from Giac (lib/giac): until it has answered,
  // the result is the pending error. An equation that can't be written in its
  // syntax is the CE's to solve. Where no roots are found, that's an error
  // rather than a claim that there are none.
  ce.declare('solve', {
    signature: '(any, any) -> any',
    lazy: true,
    evaluate: ([equation, variable]: readonly Expression[]) => {
      if (!isSymbol(variable)) return ce.error('expected-symbol');
      const system = numbers();
      const solution = solveWithGiac(ce, equation.canonical.json, variable.symbol, system) ?? solveWithEngine(equation, variable.symbol);
      if (solution === 'pending') return ce.error(PENDING);
      if ('failed' in solution) return failedSolve(ce, solution.failed);
      const roots = system === 'COMPLEX' ? solution.roots : solution.roots.filter((root) => root.im === 0);
      // A root found exactly is given exactly (−√2), so exact mode can show it;
      // unless the equation has a decimal in it, which makes its roots
      // decimals, as it would any other result.
      const decimal = hasDecimal(equation.json);
      return ce.box(['List', ...roots.map((root) => rootExpression(ce, decimal ? { ...root, latex: null } : root))]);
    },
  });
}

/** Giac's solution; 'pending' until it answers; null for an equation that can't be written in its syntax. */
function solveWithGiac(
  ce: ComputeEngine,
  equation: MathJsonExpression,
  variable: string,
  numbers: NumberSystem,
): Solution | 'pending' | null {
  const angle = ce.angularUnit === 'deg' ? 'deg' : 'rad';
  let solution: Solution | null = null;
  for (const command of solveCommands(equation, variable, numbers)) {
    const reply = askGiac({ command, angle });
    if (reply === null) return 'pending';
    solution = readSolution(reply);
    if (!('failed' in solution && solution.failed === 'unsolved')) break;
  }
  return solution;
}

/** The CE's own solution, for what Giac can't be asked. */
function solveWithEngine(equation: Expression, variable: string): Solution {
  const solved = equation.canonical.solve(variable);
  // For one variable, solve gives its roots as expressions.
  const roots = (Array.isArray(solved) ? solved : []).filter((root) => isExpression(root)).map((root) => root.evaluate());
  // A root in other letters (1/a for ax = 1) is no number to list.
  if (!roots.length || roots.some((root) => root.unknowns.length)) return { failed: 'unsolved' };
  return {
    roots: roots
      .map((root) => ({ root, value: root.N() }))
      .filter(({ value }) => Number.isFinite(value.re) && Number.isFinite(value.im))
      .map(({ root, value }) => ({ re: value.re, im: value.im, latex: root.latex }))
      .sort(byValue),
  };
}
