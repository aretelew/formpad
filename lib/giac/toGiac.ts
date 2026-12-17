// The Compute Engine's MathJSON, written in Giac's syntax.
//
// Only what is listed here is translated: anything else (an operator with no
// entry, a name Giac can't take) throws Untranslatable, and solve() then uses
// the Compute Engine's own solver. A missing entry costs a weaker answer; a
// wrong one would cost a wrong answer, so each entry is one whose meaning is
// the same in both.

export class Untranslatable extends Error {}

// Operators that are the same function under another name. Giac's log is the
// natural logarithm, so the CE's Log (base 10) is log10, not log.
const FUNCTIONS: Record<string, string> = {
  Sqrt: 'sqrt',
  Abs: 'abs',
  Exp: 'exp',
  Ln: 'ln',
  Sin: 'sin',
  Cos: 'cos',
  Tan: 'tan',
  Sec: 'sec',
  Csc: 'csc',
  Cot: 'cot',
  Arcsin: 'asin',
  Arccos: 'acos',
  Arctan: 'atan',
  Arcsec: 'asec',
  Arccsc: 'acsc',
  Arccot: 'acot',
  Sinh: 'sinh',
  Cosh: 'cosh',
  Tanh: 'tanh',
  Arsinh: 'asinh',
  Arcosh: 'acosh',
  Artanh: 'atanh',
  Floor: 'floor',
  Ceil: 'ceil',
  Factorial: 'factorial',
};

const CONSTANTS: Record<string, string> = {
  Pi: 'pi',
  ExponentialE: 'e',
};

/**
 * The Giac command that solves `equation` (the CE's MathJSON) for `variable`,
 * giving its roots as decimals; or null if it can't be written in Giac's syntax.
 */
export function solveCommand(equation: unknown, variable: string): string | null {
  try {
    return `evalf(solve(${toGiac(equation)},${giacName(variable)}))`;
  } catch (error) {
    if (error instanceof Untranslatable) return null;
    throw error;
  }
}

/** Giac's name for the user's variable `name`: prefixed, so `e` or `D` can't mean Giac's own. */
function giacName(name: string): string {
  // The CE names its own constants in this style (ImaginaryUnit, GoldenRatio):
  // those not in CONSTANTS are no variable of the user's.
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name) || /^[A-Z][a-z]/.test(name)) throw new Untranslatable(`name ${name}`);
  return `v_${name}`;
}

/** `json`, the CE's MathJSON, in Giac's syntax. Throws Untranslatable for anything not listed above. */
export function toGiac(json: unknown): string {
  if (typeof json === 'number') return number(String(json));
  if (typeof json === 'string') return CONSTANTS[json] ?? giacName(json);
  if (!Array.isArray(json)) {
    if (json && typeof json === 'object' && 'num' in json && typeof json.num === 'string') return number(json.num);
    throw new Untranslatable(JSON.stringify(json));
  }
  const [op, ...args] = json as unknown[];
  if (typeof op !== 'string') throw new Untranslatable(JSON.stringify(json));
  const a = args.map((arg) => `(${toGiac(arg)})`);
  const arity = (n: number) => {
    if (a.length !== n) throw new Untranslatable(`${op} with ${a.length} arguments`);
  };

  switch (op) {
    case 'Equal': arity(2); return `${a[0]}=${a[1]}`;
    case 'Add': return a.length ? a.join('+') : '0';
    case 'Multiply': return a.length ? a.join('*') : '1';
    case 'Subtract': arity(2); return `${a[0]}-${a[1]}`;
    case 'Negate': arity(1); return `-${a[0]}`;
    case 'Divide':
    case 'Rational': arity(2); return `${a[0]}/${a[1]}`;
    case 'Power':
      arity(2);
      return args[0] === 'ExponentialE' ? `exp${a[1]}` : `${a[0]}^${a[1]}`;
    // The real nth root, so ∛(−8) is −2, as the CE reads it.
    case 'Root': arity(2); return `surd(${a[0]},${a[1]})`;
    case 'Log':
      if (a.length === 1) return `log10${a[0]}`;
      arity(2);
      return `logb(${a[0]},${a[1]})`;
  }
  const name = FUNCTIONS[op];
  if (!name) throw new Untranslatable(op);
  arity(1);
  return `${name}${a[0]}`;
}

// A decimal is written as the exact fraction it is (0.1 as 1/10), so Giac
// solves exactly rather than in floating point. Bare: toGiac brackets every
// argument.
function number(text: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new Untranslatable(`number ${text}`);
  const [, sign, whole, fraction = ''] = match;
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  return fraction ? `${sign}${digits}/1${'0'.repeat(fraction.length)}` : `${sign}${digits}`;
}
