import { isFunction, isString, type Expression } from '@cortex-js/compute-engine';

/** What the errors in an expression say: the Compute Engine's codes, or the calculator's own. */
export const errorCodes = ({ errors }: Expression): string[] =>
  errors.flatMap((error) => (isFunction(error) && isString(error.op1) ? [error.op1.string] : []));
