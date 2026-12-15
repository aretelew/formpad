import { describe, expect, it, vi } from 'vitest';
import { pasteRoots, rootsToLatex } from './pasteRoots';

describe('rootsToLatex', () => {
  it.each([
    ['√9', '\\sqrt{9}'],
    ['√2.25+1', '\\sqrt{2.25}+1'],
    ['2√x', '2\\sqrt{x}'],
    ['√π', '\\sqrt{π}'],
    ['√∞', '\\sqrt{∞}'],
    ['√(9+7)', '\\sqrt{9+7}'],
    ['√(1+√(4))', '\\sqrt{1+\\sqrt{4}}'],
    ['(√4)+1', '(\\sqrt{4})+1'],
    ['√√16', '\\sqrt{\\sqrt{16}}'],
    ['√+1', '\\sqrt{}+1'],
    ['√(2', '\\sqrt{}(2'],
  ])('%s → %s', (text, latex) => {
    expect(rootsToLatex(text)).toBe(latex);
  });
});

describe('pasteRoots', () => {
  const pasteEvent = (text: string) =>
    ({ clipboardData: { getData: () => text }, preventDefault: vi.fn() }) as unknown as ClipboardEvent;
  const field = () => ({ write: vi.fn(), cmd: vi.fn() });

  it('writes pasted roots', () => {
    const f = field();
    const event = pasteEvent('√9+1');
    expect(pasteRoots(f, event)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(f.write).toHaveBeenCalledWith('\\sqrt{9}+1');
    expect(f.cmd).not.toHaveBeenCalled();
  });

  it('leaves the cursor in the empty roots the text ends with, however deep', () => {
    const one = field();
    pasteRoots(one, pasteEvent('√'));
    expect(one.write).not.toHaveBeenCalled();
    expect(one.cmd.mock.calls).toEqual([['\\sqrt']]);

    const two = field();
    pasteRoots(two, pasteEvent('2√√'));
    expect(two.write).toHaveBeenCalledWith('2');
    expect(two.cmd.mock.calls).toEqual([['\\sqrt'], ['\\sqrt']]);
  });

  it.each(['1+2', '2+∞', '\\sqrt{9}√'])('leaves %s to MathQuill', (text) => {
    const f = field();
    const event = pasteEvent(text);
    expect(pasteRoots(f, event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(f.write).not.toHaveBeenCalled();
  });
});
