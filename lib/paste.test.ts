import { describe, expect, it, vi } from 'vitest';
import { paste } from './paste';

const pasteEvent = (text: string) =>
  ({ clipboardData: { getData: () => text }, preventDefault: vi.fn() }) as unknown as ClipboardEvent;
const field = (canRead = true) => ({ canRead: vi.fn(() => canRead), write: vi.fn(), cmd: vi.fn() });

describe('paste', () => {
  it.each([
    ['1+2', '1+2'],
    ['50%', '50%'],
    ['√9+1', '\\sqrt{9}+1'],
    ['$x^2$', 'x^2'],
    ['\\sqrt{9}', '\\sqrt{9}'],
  ])('writes %s as %s, in place of MathQuill', (text, latex) => {
    const f = field();
    const event = pasteEvent(text);
    expect(paste(f, event)).toBe('pasted');
    expect(event.preventDefault).toHaveBeenCalled();
    expect(f.write.mock.calls).toEqual([[latex]]);
    expect(f.cmd).not.toHaveBeenCalled();
  });

  it('leaves the cursor in the empty roots the text ends with, however deep', () => {
    const one = field();
    paste(one, pasteEvent('√'));
    expect(one.write).not.toHaveBeenCalled();
    expect(one.cmd.mock.calls).toEqual([['\\sqrt']]);

    const two = field();
    paste(two, pasteEvent('2√√'));
    expect(two.write).toHaveBeenCalledWith('2');
    expect(two.cmd.mock.calls).toEqual([['\\sqrt'], ['\\sqrt']]);
  });

  it('writes nothing if some of it can’t be read, which would delete the selection', () => {
    const unknown = field(false);
    expect(paste(unknown, pasteEvent('\\foo{3}'))).toBe('unreadable');
    expect(unknown.write).not.toHaveBeenCalled();

    const two = field();
    expect(paste(two, pasteEvent('x=2 \\quad y=3'))).toBe('unreadable');
    expect(two.write).not.toHaveBeenCalled();
  });

  it('does nothing without text, such as for a picture', () => {
    const f = field();
    expect(paste(f, pasteEvent(''))).toBe('pasted');
    expect(f.write).not.toHaveBeenCalled();
  });
});
