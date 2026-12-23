// The calculator's settings that change how rows are evaluated and shown.

/** The unit angles are read and given in. */
export type AngleMode = 'RAD' | 'DEG';

/** Whether results with a simple exact form (5/6, 2√2, π/4) show it, or decimals. */
export type NumberFormat = 'EXACT' | 'DEC';

/** Whether results and solve()'s roots can be complex (2i), or only real, as in Desmos by default. */
export type NumberSystem = 'REAL' | 'COMPLEX';

export type Modes = { angle: AngleMode; numberFormat: NumberFormat; numbers: NumberSystem };

/** The modes an answer depends on. The number format only picks which of its forms is shown. */
export type AnswerModes = Pick<Modes, 'angle' | 'numbers'>;

export const DEFAULT_MODES: Modes = { angle: 'DEG', numberFormat: 'DEC', numbers: 'REAL' };

/**
 * Saved modes, read back: anything but a whole, valid Modes is null, except
 * that those saved before there was a choice of `numbers` are real.
 */
export function parseModes(v: unknown): Modes | null {
  if (typeof v !== 'object' || v === null) return null;
  const { angle, numberFormat, numbers = 'REAL' } = v as Record<string, unknown>;
  return (angle === 'RAD' || angle === 'DEG') &&
    (numberFormat === 'EXACT' || numberFormat === 'DEC') &&
    (numbers === 'REAL' || numbers === 'COMPLEX')
    ? { angle, numberFormat, numbers }
    : null;
}
