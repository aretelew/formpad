import type { MathQuillCursorContext } from '@/lib/loadMathQuill';

export type MatrixSize = { rows: number; columns: number };

/** Stable handle wrapping a MathQuill instance exposed to parent components. */
export type FieldHandle = {
  focus: () => void;
  blur: () => void;
  getLatex: () => string;
  /** Programmatic set — does NOT fire the onLiveChange callback. */
  setLatex: (v: string) => void;
  keystroke: (key: string) => void;
  write: (latex: string) => void;
  cmd: (latex: string) => void;
  typedText: (text: string) => void;
  /** The size of the matrix the cursor is in; null outside one (our fork's API, as the next). */
  matrixSize: () => MatrixSize | null;
  /** Changes the size of that matrix, or outside one, puts in an empty matrix that size. */
  setMatrixSize: (size: MatrixSize) => void;
  /** The field's element (it contains MathQuill's focusable textarea). */
  el: () => HTMLElement;
  /** What surrounds the cursor, from MathQuill's tree (our fork's API). */
  cursorContext: () => MathQuillCursorContext;
};
