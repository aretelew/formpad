// The Compute Engine's MathJSON, written in Giac's syntax.
//
// Only what is listed here is translated: anything else (an operator with no
// entry, a symbol that isn't the variable or a known constant) throws
// Untranslatable, and solve() then uses the Compute Engine's own solver. A
// missing entry costs a weaker answer; a wrong one would cost a wrong answer,
// so each entry is one whose meaning is the same in both.

import type { MathJsonExpression } from '@cortex-js/compute-engine';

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

// The CE's constants, and τ, which the calculator defines as 2π.
const CONSTANTS: Record<string, string> = {
  Pi: 'pi',
  ExponentialE: 'e',
  tau: '2*pi',
};

/**
 * `json` in Giac's syntax, with `variable` its one unknown, and the name
 * Giac knows the variable by: prefixed, so `e` or `D` can't mean Giac's own.
 * Throws Untranslatable for anything not listed above.
 */
export function toGiac(json: MathJsonExpression, variable: string): { giac: string; name: string } {
  // The CE names its own constants in this style (ImaginaryUnit): none is a variable.
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(variable) || /^[A-Z][a-z]/.test(variable)) {
    throw new Untranslatable(`variable ${variable}`);
  }
  const name = `v_${variable}`;

  const write = (json: MathJsonExpression): string => {
    if (typeof json === 'number') return number(String(json));
    if (typeof json === 'string') {
      if (json === variable) return name;
      // Any other symbol is a value the CE knows and Giac doesn't, or no value at all.
      if (json in CONSTANTS) return CONSTANTS[json];
      throw new Untranslatable(`symbol ${json}`);
    }
    if (!Array.isArray(json)) {
      if ('num' in json && typeof json.num === 'string') return number(json.num);
      throw new Untranslatable(JSON.stringify(json));
    }
    const [op, ...args] = json;
    const a = args.map((arg) => `(${write(arg)})`);
    const arity = (n: number) => {
      if (a.length !== n) throw new Untranslatable(`${op} with ${a.length} arguments`);
    };

    switch (op) {
      case 'Equal': arity(2); return `${a[0]}=${a[1]}`;
      case 'Add': return a.length ? a.join('+') : '0';
      case 'Multiply': return a.length ? a.join('*') : '1';
      case 'Subtract': arity(2); return `${a[0]}-${a[1]}`;
      case 'Negate': arity(1); return `-${a[0]}`;
      case 'Complex': arity(2); return `${a[0]}+${a[1]}*i`;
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
    const fn = FUNCTIONS[op];
    if (!fn) throw new Untranslatable(op);
    arity(1);
    return `${fn}${a[0]}`;
  };

  return { giac: write(json), name };
}

// A decimal is written as the exact fraction it is (0.1 as 1/10, 1e-7 as
// 1/10000000), so Giac solves exactly rather than in floating point. Bare:
// toGiac brackets every argument.
function number(text: string): string {
  const match = /^(-?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
  if (!match) throw new Untranslatable(`number ${text}`);
  const [, sign, whole, fraction = '', exponent = '0'] = match;
  const digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  // The value is digits × 10^shift.
  const shift = Number(exponent) - fraction.length;
  return shift >= 0 ? `${sign}${digits}${'0'.repeat(shift)}` : `${sign}${digits}/1${'0'.repeat(-shift)}`;
}
