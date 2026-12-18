// The calculator's settings that change how rows are evaluated and shown.

/** The unit angles are read and given in. */
export type AngleMode = 'RAD' | 'DEG';

/** Whether results with a simple exact form (5/6, 2√2, π/4) show it, or decimals. */
export type NumberFormat = 'EXACT' | 'DEC';

export type Modes = { angle: AngleMode; numberFormat: NumberFormat };

export const DEFAULT_MODES: Modes = { angle: 'DEG', numberFormat: 'DEC' };

/** Saved modes, read back: anything but a whole, valid Modes is null. */
export function parseModes(v: unknown): Modes | null {
  if (typeof v !== 'object' || v === null) return null;
  const { angle, numberFormat } = v as Record<string, unknown>;
  return (angle === 'RAD' || angle === 'DEG') && (numberFormat === 'EXACT' || numberFormat === 'DEC')
    ? { angle, numberFormat }
    : null;
}
