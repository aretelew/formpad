// What the calculator adds to the Compute Engine.

import { isExpression, isFunction, isSymbol, type ComputeEngine, type Expression, type MathJsonExpression } from '@cortex-js/compute-engine';
import { askGiac } from './giac/client';
import { errorCodes } from './engineErrors';
import { hasDecimal } from './exactForm';
import { FUNCTION_ENTRIES } from './functionArguments';
import { isMatrix } from './matrices';
import type { NumberSystem } from './modes';
import { isFiniteNumber, partsOf, roundTo, toMathJson, type Complex } from './numbers';
import { byValue, readSolution, rootExpression, solveCommands, SOLVE_FAILURES, type SolveFailure, type Solution } from './giac/solve';

// A solve() with no roots to give evaluates to an error the CE carries
// through whatever contains it (solve(…)+1) to the result's errors: PENDING
// while it waits for Giac, or the reason it failed. solveStatus reads them.
const PENDING = 'formpad-giac-pending';
const FAILED = 'formpad-solve-failed:';
const failedSolve = (ce: ComputeEngine, reason: SolveFailure) => ce.error(`${FAILED}${reason}`);

/**
 * Whether a solve in a `result` is still waiting for Giac
 * ('pending'), and if not, why the first that failed did; null for neither.
 */
export function solveStatus(result: Expression): 'pending' | SolveFailure | null {
  const messages = errorCodes(result);
  if (messages.includes(PENDING)) return 'pending';
  for (const message of messages) {
    const reason = SOLVE_FAILURES.find((failure) => message === `${FAILED}${failure}`);
    if (reason) return reason;
  }
  return null;
}

// These take their values one by one or as lists: stdev(1,2,3) or stdev([1,2,3]).
const LIST_PARAMS = '(number | list<number>)+';

// Desmos's names for the CE's standard deviations, of a sample and of a population.
const DEVIATIONS = { stdev: 'StandardDeviation', stdevp: 'PopulationStandardDeviation' };

// A list argument stands for its items: stdev([1,2,3]) is stdev(1,2,3).
function spreadLists(args: readonly Expression[]): Expression[] {
  return args.flatMap((arg) => (isFunction(arg) && arg.operator === 'List' ? [...arg.ops] : [arg]));
}

/** `arg` in decimals; null if it isn't a real number. */
function realNumber(arg: Expression): Expression | null {
  // A whole number stays as it is: in decimals it has 21 digits.
  const value = arg.isInteger ? arg : arg.N();
  const parts = partsOf(value);
  return isFiniteNumber(parts) && parts.im.isZero() ? value : null;
}

/**
 * Adds what the calculator offers beyond the Compute Engine's own library:
 * Desmos's functions, τ, the symbolic helpers and solve, whose roots are in
 * the number system `numbers` gives at the time.
 */
export function extendEngine(ce: ComputeEngine, numbers: () => NumberSystem): void {
  const { latexSyntax } = ce;
  if (!latexSyntax?.addEntries) throw new Error('The Compute Engine has no LaTeX dictionary to extend.');
  latexSyntax.addEntries([
    ...FUNCTION_ENTRIES,
    // The CE reads \operatorname{total} as Σ.
    { name: 'total', latexTrigger: '\\operatorname{total}', kind: 'function' },
    { name: 'RowReduce', latexTrigger: '\\operatorname{rref}', kind: 'function' },
    // x% is x/100, exactly: the CE's own percent gives the decimal 0.5 for 50%.
    // A number right before % only reaches this in braces (lib/inputLatex.ts).
    {
      kind: 'postfix',
      latexTrigger: '\\%',
      precedence: 740,
      parse: (_parser: unknown, operand: MathJsonExpression): MathJsonExpression => ['Divide', operand, 100],
    },
  ]);

  // The CE's own Round has no decimal places.
  ce.declare('Round', {
    signature: '(number, integer?) -> number',
    // undefined leaves the call symbolic: round(x) stays round(x).
    evaluate: ([number, places]: readonly Expression[]) => {
      const value = realNumber(number);
      const digits = places ? realNumber(places) : ce.Zero;
      if (!value || !digits) return undefined;
      const { re } = partsOf(value);
      const rounded = roundTo(re, digits.re);
      // Already whole, it stays exact, however long.
      return value.isInteger && rounded.eq(re) ? value : ce.number(rounded);
    },
  });

  for (const [name, builtIn] of Object.entries(DEVIATIONS)) {
    ce.declare(name, {
      signature: `(${LIST_PARAMS}) -> number`,
      evaluate: (args: readonly Expression[]) => {
        const values = spreadLists(args).map(realNumber);
        if (!values.every((value) => value !== null)) return undefined;
        return ce.box(toMathJson(partsOf(ce.function(builtIn, [ce.function('List', values)]).N())));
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
      const roots = system === 'COMPLEX' ? solution.roots : solution.roots.filter((root) => root.im.isZero());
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
      .map((root) => ({ root, value: partsOf(root.N()) }))
      .filter(({ value }) => isFiniteNumber(value))
      .map(({ root, value }) => ({ ...value, latex: root.latex }))
      .sort(byValue),
  };
}
