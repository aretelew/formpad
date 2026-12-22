import { useState } from 'react';
import { BAD_EMAIL } from './requests';

/** How a flagged control looks, over whatever its focus would draw. */
export const FLAGGED = 'border-destructive ring-3 ring-destructive/40';

/** What is wrong with a form's fields, by their names: the words to show, or
 *  null where the red says enough. Those fields are red, and shake each time
 *  they are flagged. A field stays flagged until it is typed in. */
export function useFieldProblems() {
  const [problems, setProblems] = useState<ReadonlyMap<string, string | null>>(new Map());
  const [count, setCount] = useState(0);

  function flag(next: ReadonlyMap<string, string | null>) {
    setProblems(next);
    setCount((n) => n + 1);
  }

  /** Flags the fields that are empty or malformed, by the inputs' own rules
   *  (required, type, minLength), and focuses the first. True if there are none.
   *  `also` has what else is wrong, by field: said if the field passes its own rules.
   *  The form needs noValidate, or the browser's own bubbles come first. */
  function check(form: HTMLFormElement, also: Record<string, string | null> = {}): boolean {
    const bad = [...form.querySelectorAll('input')].filter((input) => !input.validity.valid || also[input.name]);
    if (bad.length === 0) {
      setProblems(new Map());
      return true;
    }
    flag(new Map(bad.map(({ name, validity }) =>
      [name, validity.typeMismatch ? BAD_EMAIL : validity.valid ? also[name] : null])));
    bad[0].focus({ preventScroll: true });
    return false;
  }

  return {
    check,
    flag: (name: string, message: string) => flag(new Map([[name, message]])),
    clear: (name: string) => setProblems((was) => (was.has(name) ? new Map([...was].filter(([n]) => n !== name)) : was)),
    has: (name: string) => problems.has(name),
    message: (name: string) => problems.get(name) ?? null,
    /** The class that shakes a flagged field (app/globals.css). */
    shake: (name: string) => (problems.has(name) ? (count % 2 ? 'shake-odd' : 'shake-even') : undefined),
  };
}

export type FieldProblems = ReturnType<typeof useFieldProblems>;
