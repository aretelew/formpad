import { functionOperatorNames } from './functionHints';

// What typing a word turns into, as on Desmos: "sqrt" becomes √, "sinh"
// becomes the function sinh rather than sin·h. MathQuill matches the longest
// word, so "arcsinh" wins over "sin".

/** Words that become a symbol or a structure (√, ∛, π, ∞). */
export const AUTO_COMMANDS = 'sqrt cbrt nthroot pi tau theta alpha phi infinity infty';

const TRIG = ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'];

/**
 * Functions of numbers that have no signature help: every trig function (sin,
 * arcsin, sinh and arcsinh for each of the six) and the rest Desmos offers.
 */
export const TYPED_FUNCTIONS = [
  ...TRIG.flatMap((f) => [f, `arc${f}`, `${f}h`, `arc${f}h`]),
  ...['ln', 'log', 'exp', 'abs', 'sign', 'mod', 'gcd', 'lcm', 'max', 'min', 'median', 'total', 'var'],
];

/** Words that become a function name, for MathQuill's autoOperatorNames. */
export const AUTO_OPERATOR_NAMES = [...TYPED_FUNCTIONS, 'ans', functionOperatorNames].join(' ');
