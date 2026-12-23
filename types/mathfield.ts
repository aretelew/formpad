import type { MathQuillCursorContext } from '@/lib/loadMathQuill';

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
  /** Adds (1) or removes (-1) a row or column where the cursor is, if in a matrix (our fork's API). */
  resizeMatrix: (dimension: 'row' | 'column', by: 1 | -1) => void;
  /** The field's element (it contains MathQuill's focusable textarea). */
  el: () => HTMLElement;
  /** What surrounds the cursor, from MathQuill's tree (our fork's API). */
  cursorContext: () => MathQuillCursorContext;
};
