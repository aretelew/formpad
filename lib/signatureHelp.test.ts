import { describe, expect, it } from 'vitest';
import { readSignatureHelp } from './signatureHelp';
import type { MathQuillCursorContext } from './loadMathQuill';

// Letters as the field's cursorContext() gives them, each with a stand-in element.
const letters = (word: string) => [...word].map((ch) => ({ ch, el: { ch } as unknown as HTMLElement }));

const context = (over: Partial<MathQuillCursorContext>): MathQuillCursorContext => ({
  calls: [],
  lettersBefore: [],
  letterAfter: false,
  ...over,
});

describe('readSignatureHelp', () => {
  it('shows the innermost known call, with the argument the cursor is in', () => {
    const round = letters('round');
    const help = readSignatureHelp(
      context({ calls: [{ name: letters('x'), argIndex: 0 }, { name: round, argIndex: 1 }] }),
      { suggestNames: false },
    );
    expect(help).toMatchObject({ kind: 'call', signature: { name: 'round' }, activeParam: 1 });
    expect(help?.anchor).toBe(round[0].el);
  });

  it('skips parentheses without a name', () => {
    const help = readSignatureHelp(
      context({ calls: [{ name: [], argIndex: 0 }, { name: letters('floor'), argIndex: 0 }] }),
      { suggestNames: false },
    );
    expect(help).toMatchObject({ kind: 'call', signature: { name: 'floor' } });
  });

  it('suggests names only while typing', () => {
    const ctx = context({ lettersBefore: letters('ro') });
    expect(readSignatureHelp(ctx, { suggestNames: false })).toBeNull();
    expect(readSignatureHelp(ctx, { suggestNames: true })).toMatchObject({ kind: 'name', typed: 'ro' });
  });

  it('tries the longest run of letters first, then shorter ones', () => {
    const before = letters('xro');
    const help = readSignatureHelp(context({ lettersBefore: before }), { suggestNames: true });
    expect(help).toMatchObject({ kind: 'name', typed: 'ro' });
    expect(help?.anchor).toBe(before[1].el);
  });

  it('does not suggest inside a word or for a single letter', () => {
    expect(readSignatureHelp(context({ lettersBefore: letters('ro'), letterAfter: true }), { suggestNames: true })).toBeNull();
    expect(readSignatureHelp(context({ lettersBefore: letters('r') }), { suggestNames: true })).toBeNull();
  });
});
