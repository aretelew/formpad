// What the calculator adds to the Compute Engine.

import { isExpression, isSymbol, type ComputeEngine, type Expression } from '@cortex-js/compute-engine';
import { DESMOS_FUNCTIONS } from './desmosFunctions';

function numVal(arg: Expression): number | null {
  const v = arg.N().valueOf();
  return typeof v === 'number' && isFinite(v) ? v : null;
}

/**
 * Adds what the calculator offers beyond the Compute Engine's own library:
 * Desmos's functions, τ, the symbolic helpers and solve.
 */
export function extendEngine(ce: ComputeEngine): void {
  // Desmos's functions, with LaTeX for those the CE would read as another.
  const entries = Object.entries(DESMOS_FUNCTIONS).flatMap(([name, fn]) =>
    fn.latex ? [{ name, latexTrigger: fn.latex, kind: 'function' as const }] : []
  );
  const { latexSyntax } = ce;
  if (!latexSyntax?.addEntries) throw new Error('The Compute Engine has no LaTeX dictionary to extend.');
  latexSyntax.addEntries(entries);

  for (const [name, fn] of Object.entries(DESMOS_FUNCTIONS)) {
    ce.declare(name, {
      signature: `(${fn.params}) -> number`,
      evaluate: (args: readonly Expression[]) => {
        const values = args.map(numVal);
        // undefined leaves the call symbolic: round(x) stays round(x).
        if (!values.every((v): v is number => v !== null)) return undefined;
        return ce.number(fn.evaluate(...values));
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

  // solve(equation, variable): the real roots, as a list of numbers. Where the
  // CE finds no roots (cos(x) = x has no closed form), that's an error rather
  // than a claim that there are none.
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
