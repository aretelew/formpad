import { describe, expect, it, vi } from 'vitest';
import { pasteRoots, pastedRootsToLatex } from './pasteRoots';

describe('pastedRootsToLatex', () => {
  it.each([
    ['√9', '\\sqrt{9}'],
    ['√2.25+1', '\\sqrt{2.25}+1'],
    ['2√x', '2\\sqrt{x}'],
    ['√π', '\\sqrt{π}'],
    ['√∞', '\\sqrt{∞}'],
    ['√(9+7)', '\\sqrt{9+7}'],
    ['√(1+√(4))', '\\sqrt{1+\\sqrt{4}}'],
    ['√√16', '\\sqrt{\\sqrt{16}}'],
    ['√+1', '\\sqrt{}+1'],
    ['√(2', '\\sqrt{}(2'],
  ])('%s → %s', (text, latex) => {
    expect(pastedRootsToLatex(text)?.latex).toBe(latex);
  });

  it('puts the cursor in an empty root at the end, however deep', () => {
    expect(pastedRootsToLatex('√')).toEqual({ latex: '\\sqrt{}', leftsIntoEmptyRoot: 1 });
    expect(pastedRootsToLatex('2√√')).toEqual({ latex: '2\\sqrt{\\sqrt{}}', leftsIntoEmptyRoot: 2 });
    expect(pastedRootsToLatex('√9')?.leftsIntoEmptyRoot).toBe(0);
    expect(pastedRootsToLatex('√+1')?.leftsIntoEmptyRoot).toBe(0);
  });

  it('leaves text without a √, and LaTeX, to MathQuill', () => {
    expect(pastedRootsToLatex('2+∞')).toBeNull();
    expect(pastedRootsToLatex('\\sqrt{9}√')).toBeNull();
  });
});

describe('pasteRoots', () => {
  const pasteEvent = (text: string) =>
    ({ clipboardData: { getData: () => text }, preventDefault: vi.fn() }) as unknown as ClipboardEvent;
  const field = () => ({ write: vi.fn(), keystroke: vi.fn() });

  it('writes a pasted root and steps into it', () => {
    const f = field();
    const event = pasteEvent('√');
    expect(pasteRoots(f, event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(f.write).toHaveBeenCalledWith('\\sqrt{}');
    expect(f.keystroke).toHaveBeenCalledWith('Left');
  });

  it('leaves any other paste alone', () => {
    const f = field();
    const event = pasteEvent('1+2');
    expect(pasteRoots(f, event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(f.write).not.toHaveBeenCalled();
  });
});
