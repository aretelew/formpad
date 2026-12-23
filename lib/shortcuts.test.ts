import { describe, expect, it } from 'vitest';
import { evaluateLatex } from './computeEngine';
import { AUTO_COMMANDS, AUTO_OPERATOR_NAMES, TYPED_FUNCTIONS } from './shortcuts';

// The operator names MathQuill writes as a command of their own (`\sinh`);
// it writes every other name as `\operatorname{name}`. A copy of the lists in
// defaultAutoOpNames in lib/mathquill/mathquill.js, which needs a DOM to load:
// keep it in step if the vendored MathQuill changes.
const MATHQUILL_COMMANDS = new Set(
  'arg deg det dim exp gcd hom inf ker lg lim ln log max min sup sin cos tan arcsin arccos arctan sinh cosh tanh sec csc cot coth'.split(' '),
);
const asMathQuillWrites = (name: string) =>
  MATHQUILL_COMMANDS.has(name) ? `\\${name}` : `\\operatorname{${name}}`;

describe('typed functions', () => {
  // Each function has a value at one of these, whatever its domain or arity.
  const ARGUMENTS = ['0.5', '2', '6,4'];

  it.each(TYPED_FUNCTIONS)('%s computes a number', (name) => {
    const values = ARGUMENTS.map((args) => evaluateLatex(`${asMathQuillWrites(name)}\\left(${args}\\right)`, { angle: 'RAD', numbers: 'REAL' }));
    expect(values.some((v) => v !== null && typeof v !== 'string' && 'value' in v && v.value !== null)).toBe(true);
  });

  it('are all auto operator names', () => {
    const names = AUTO_OPERATOR_NAMES.split(' ');
    expect(TYPED_FUNCTIONS.every((f) => names.includes(f))).toBe(true);
    expect(names).toContain('ans');
    expect(names).toContain('lim');
    expect(names).toContain('nCr');
  });
});

describe('AUTO_COMMANDS', () => {
  it('turns roots and constants into symbols, as MathQuill requires', () => {
    const commands = AUTO_COMMANDS.split(' ');
    expect(commands).toEqual(expect.arrayContaining(['sqrt', 'cbrt', 'nthroot', 'pi', 'tau']));
    expect(commands.every((c) => /^[a-z]{2,}$/.test(c))).toBe(true);
  });
});
