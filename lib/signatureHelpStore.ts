import type { FunctionSignature } from './functionHints';
import type { MathQuillCursorContext } from './loadMathQuill';
import { readSignatureHelp, type SignatureContext } from './signatureHelp';

// What a field's signature-help popup shows, and how keys change it: the one
// place this state lives. The popup renders a snapshot (useSyncExternalStore)
// and the field's key handler asks `key()`, so both always see the same help.
//
// - Each cursor move rereads the help from the field (`context` is null when
//   the field isn't focused). Suggestions for a name being typed show only
//   after an edit (the LaTeX changed), not after a plain cursor move.
// - The selected suggestion starts at the first on every move. Up and Down
//   move it, wrapping, even with one match: the keys stay in the list.
// - Tab completes the selected suggestion; Escape closes the popup until the
//   next move. Every other key (Enter included) is the field's.

export type SignatureHelpSnapshot = { help: SignatureContext | null; selected: number };

/** A suggestion to complete: replace the `typed` letters with `signature`'s call. */
export type Completion = { typed: string; signature: FunctionSignature };

/** What a key does to the popup: nothing (the field handles it), handled
 *  here, or a suggestion to complete. */
export type KeyResult = null | 'handled' | Completion;

export function createSignatureHelpStore() {
  let snapshot: SignatureHelpSnapshot = { help: null, selected: 0 };
  let latex: string | undefined;
  const listeners = new Set<() => void>();

  const set = (next: SignatureHelpSnapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,

    /** After anything that may have moved the cursor or edited the field. */
    cursorMoved(nextLatex: string, context: MathQuillCursorContext | null) {
      const typing = nextLatex !== latex;
      latex = nextLatex;
      set({ help: context && readSignatureHelp(context, { suggestNames: typing }), selected: 0 });
    },

    /** The field gained focus: clicking into it is not typing. */
    focused(nextLatex: string, context: MathQuillCursorContext) {
      latex = nextLatex;
      set({ help: readSignatureHelp(context, { suggestNames: false }), selected: 0 });
    },

    blurred() {
      if (snapshot.help) set({ help: null, selected: 0 });
    },

    select(index: number) {
      if (index !== snapshot.selected) set({ ...snapshot, selected: index });
    },

    key(key: string, shiftKey: boolean): KeyResult {
      const { help, selected } = snapshot;
      if (!help) return null;
      if (key === 'Escape') {
        set({ help: null, selected: 0 });
        return 'handled';
      }
      if (help.kind !== 'name') return null;
      if (key === 'ArrowDown' || key === 'ArrowUp') {
        const step = key === 'ArrowDown' ? 1 : -1;
        set({ help, selected: (selected + step + help.matches.length) % help.matches.length });
        return 'handled';
      }
      if (key === 'Tab' && !shiftKey) return { typed: help.typed, signature: help.matches[selected] };
      return null;
    },
  };
}

export type SignatureHelpStore = ReturnType<typeof createSignatureHelpStore>;
