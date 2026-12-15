import { describe, expect, it, vi } from 'vitest';
import { createSignatureHelpStore } from './signatureHelpStore';
import type { MathQuillCursorContext } from './loadMathQuill';

// Letters as the field's cursorContext() gives them, each with a stand-in element.
const letters = (word: string) => [...word].map((ch) => ({ ch, el: { ch } as unknown as HTMLElement }));

const typedName = (word: string): MathQuillCursorContext => ({ calls: [], lettersBefore: letters(word), letterAfter: false });
const insideCall = (name: string, argIndex = 0): MathQuillCursorContext => ({
  calls: [{ name: letters(name), argIndex }],
  lettersBefore: [],
  letterAfter: false,
});

// A store showing the suggestions for `word` (stdev and stdevp for "st"), as
// after typing its last letter.
function suggesting(word: string) {
  const store = createSignatureHelpStore();
  store.cursorMoved(word.slice(0, -1), null);
  store.cursorMoved(word, typedName(word));
  return store;
}

const selectedName = (store: ReturnType<typeof suggesting>) => {
  const { help, selected } = store.getSnapshot();
  return help?.kind === 'name' ? help.matches[selected].name : undefined;
};

describe('signature help store', () => {
  it('suggests names after an edit, not after a plain cursor move', () => {
    const store = createSignatureHelpStore();
    store.cursorMoved('st', typedName('st'));
    expect(store.getSnapshot().help).toMatchObject({ kind: 'name', typed: 'st' });
    store.cursorMoved('st', typedName('st'));
    expect(store.getSnapshot().help).toBeNull();
  });

  it('shows nothing for a field without focus', () => {
    const store = createSignatureHelpStore();
    store.cursorMoved('st', null);
    expect(store.getSnapshot().help).toBeNull();
  });

  it('shows the call around the cursor on focus, but no suggestions', () => {
    const store = createSignatureHelpStore();
    store.focused('st', typedName('st'));
    expect(store.getSnapshot().help).toBeNull();
    store.focused('round(', insideCall('round', 1));
    expect(store.getSnapshot().help).toMatchObject({ kind: 'call', activeParam: 1 });
  });

  it('moves the selection with Up and Down, wrapping, and starts over on each move', () => {
    const store = suggesting('st');
    expect(selectedName(store)).toBe('stdev');
    expect(store.key('ArrowDown', false)).toBe('handled');
    expect(selectedName(store)).toBe('stdevp');
    store.key('ArrowDown', false);
    expect(selectedName(store)).toBe('stdev');
    store.key('ArrowUp', false);
    expect(selectedName(store)).toBe('stdevp');
    store.cursorMoved('std', typedName('std'));
    expect(selectedName(store)).toBe('stdev');
  });

  it('keeps Up and Down in the list with a single match', () => {
    const store = suggesting('fl');
    expect(store.key('ArrowUp', false)).toBe('handled');
    expect(selectedName(store)).toBe('floor');
  });

  it('completes the selected suggestion with Tab, but not Shift+Tab or Enter', () => {
    const store = suggesting('st');
    store.key('ArrowDown', false);
    expect(store.key('Tab', false)).toMatchObject({ typed: 'st', signature: { name: 'stdevp' } });
    expect(store.key('Tab', true)).toBeNull();
    expect(store.key('Enter', false)).toBeNull();
  });

  it('acts on the latest edit at once, so a fast Tab never completes a stale list', () => {
    const store = suggesting('fl');
    store.cursorMoved('flx', typedName('flx'));
    expect(store.getSnapshot().help).toBeNull();
    expect(store.key('Tab', false)).toBeNull();
  });

  it('leaves the arrows and Tab to the field inside a call', () => {
    const store = createSignatureHelpStore();
    store.cursorMoved('round(', insideCall('round'));
    expect(store.key('ArrowDown', false)).toBeNull();
    expect(store.key('Tab', false)).toBeNull();
  });

  it('closes on Escape until the next cursor move', () => {
    const store = createSignatureHelpStore();
    store.cursorMoved('round(', insideCall('round'));
    expect(store.key('Escape', false)).toBe('handled');
    expect(store.getSnapshot().help).toBeNull();
    expect(store.key('Escape', false)).toBeNull();
    store.cursorMoved('round(', insideCall('round'));
    expect(store.getSnapshot().help).toMatchObject({ kind: 'call' });
  });

  it('closes on blur, and pointer selection notifies only on change', () => {
    const store = suggesting('st');
    const listener = vi.fn();
    store.subscribe(listener);
    store.select(0);
    expect(listener).not.toHaveBeenCalled();
    store.select(1);
    expect(selectedName(store)).toBe('stdevp');
    store.blurred();
    expect(store.getSnapshot().help).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
