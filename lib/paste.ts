// Pasting into a math field. MathQuill writes pasted text as LaTeX, and if it
// can't read some of it, deletes the selection and writes nothing.

import { documentLatex } from './documentLatex';
import type { MathQuillField } from './loadMathQuill';
import { rootsToLatex } from './rootsToLatex';

/**
 * Writes the text pasted in `event`, in place of MathQuill's own paste. The
 * field and its selection stay as they are if it can't be read.
 */
export function paste(
  field: Pick<MathQuillField, 'canRead' | 'write' | 'cmd'>,
  event?: ClipboardEvent,
): 'pasted' | 'unreadable' {
  event?.preventDefault();
  const text = event?.clipboardData?.getData('text/plain') ?? '';
  const isLatex = /[\\{}$]/.test(text);
  // Roots that plain text ends with are left empty with the cursor inside, as
  // after typing √: \sqrt as a command puts it there, nesting each in the last.
  const openRoots = isLatex ? 0 : /√*$/.exec(text)![0].length;
  const latex = isLatex ? documentLatex(text) : rootsToLatex(text.slice(0, text.length - openRoots));

  if (latex === null || !field.canRead(latex)) return 'unreadable';
  if (latex) field.write(latex);
  for (let n = 0; n < openRoots; n++) field.cmd('\\sqrt');
  return 'pasted';
}
