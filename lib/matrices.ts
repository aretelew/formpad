// Matrices, on top of the Compute Engine's: what may be done with one, and
// how one is written. To the CE a matrix is a list of rows, and it takes most
// operations on lists entry by entry (1/A, A+1, sin A), which for a matrix
// would be a wrong answer: matrixMisuse turns those down, as Desmos does.

import { isFunction, type Expression } from '@cortex-js/compute-engine';
import { errorCodes } from './engineErrors';

/**
 * Why a row with a matrix has no result:
 * - 'sizes': the matrices' sizes don't fit the operation;
 * - 'not-square': it takes a square matrix (a determinant, a power);
 * - 'no-inverse': the matrix is singular;
 * - 'not-for-matrices': no such operation on a matrix (1/A, A+1).
 */
export const MATRIX_FAILURES = ['sizes', 'not-square', 'no-inverse', 'not-for-matrices'] as const;
export type MatrixFailure = (typeof MATRIX_FAILURES)[number];

/** Whether an expression is a matrix, as far as its type is known. */
export const isMatrix = (expr: Expression) => expr.type.matches('matrix');
const always = () => true;

// The operations that take a matrix, and for which operands.
const OPERATIONS: Record<string, (operands: readonly Expression[]) => boolean> = {
  Add: (terms) => terms.every(isMatrix),
  Negate: always,
  Multiply: always,
  Divide: ([, denominator]) => !isMatrix(denominator),
  // A whole power, that is: the CE reads any other, and 2.0, as entry by entry.
  MatrixPower: always,
  Inverse: always,
  Transpose: always,
  Determinant: always,
  Trace: always,
  RowReduce: always,
  // A matrix as it is typed: its one matrix operand is the list of its rows.
  Matrix: always,
};

function hasMisuse(expr: Expression): boolean {
  if (!isFunction(expr)) return false;
  if (expr.ops.some(isMatrix) && !OPERATIONS[expr.operator]?.(expr.ops)) return true;
  return expr.ops.some(hasMisuse);
}

// The CE finds that sizes don't fit as it reads an expression, or as it evaluates it.
function sizeFailure(expr: Expression): MatrixFailure | null {
  const codes = errorCodes(expr);
  if (codes.includes('incompatible-dimensions')) return 'sizes';
  return codes.includes('expected-square-matrix') ? 'not-square' : null;
}

/** Why `expr`, not evaluated yet, can't be done with its matrices; null if it can, as far as it shows. */
export function matrixMisuse(expr: Expression): MatrixFailure | null {
  return hasMisuse(expr) ? 'not-for-matrices' : sizeFailure(expr);
}

/** Why evaluating an expression with matrices failed, from its `result`; null if it didn't. */
export function matrixFailure(result: Expression): MatrixFailure | 'too-large' | null {
  const size = sizeFailure(result);
  if (size || result.unknowns.length) return size;
  // The CE leaves the inverse of a singular matrix as it is, and a power past the millionth.
  if (result.has('Inverse')) return 'no-inverse';
  return result.has('MatrixPower') ? 'too-large' : null;
}

const operands = (expr: Expression) => (isFunction(expr) ? expr.ops : []);

/** The rows of a value that is a matrix; null for any other value. */
export function matrixRows(value: Expression): (readonly Expression[])[] | null {
  return isMatrix(value) ? operands(value).map(operands) : null;
}

const BEGIN = '\\begin{bmatrix}';

/** The LaTeX of a matrix from that of its entries, as MathQuill writes it (vendor/mathquill, matrix.ts). */
export function matrixLatex(rows: string[][]): string {
  return `${BEGIN}${rows.map((row) => row.join('&')).join('\\\\ ')}\\end{bmatrix}`;
}

/** Whether a result is a matrix. */
export const isMatrixResult = (latex: string) => latex.startsWith(BEGIN);
