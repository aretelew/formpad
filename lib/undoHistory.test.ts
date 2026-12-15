import { describe, expect, it } from 'vitest';
import { UndoHistory } from './undoHistory';

const typing = (row: number) => ({ kind: 'typing', row }) as const;
const step = { kind: 'step' } as const;

describe('UndoHistory', () => {
  it('undoes a burst of typing in one step', () => {
    const history = new UndoHistory<string>();
    history.record('', typing(1), 0);
    history.record('1', typing(1), 300);
    history.record('12', typing(1), 600);
    expect(history.undo('123')).toBe('');
    expect(history.canUndo).toBe(false);
  });

  it('starts a new step after a pause, or in another row', () => {
    const history = new UndoHistory<string>();
    history.record('', typing(1), 0);
    history.record('1', typing(1), 2000);
    history.record('12', typing(2), 2100);
    expect(history.undo('123')).toBe('12');
    expect(history.undo('12')).toBe('1');
    expect(history.undo('1')).toBe('');
  });

  it('makes every other change a step of its own', () => {
    const history = new UndoHistory<string>();
    history.record('', typing(1), 0);
    history.record('123', step, 100);
    history.record('12', step, 200);
    expect(history.undo('1')).toBe('12');
    expect(history.undo('12')).toBe('123');
    expect(history.undo('123')).toBe('');
  });

  it('redoes what was undone, until something new is recorded', () => {
    const history = new UndoHistory<string>();
    history.record('a', step);
    expect(history.undo('b')).toBe('a');
    expect(history.redo('a')).toBe('b');
    expect(history.undo('b')).toBe('a');
    history.record('a', step);
    expect(history.canRedo).toBe(false);
    expect(history.redo('c')).toBeNull();
  });

  it('does not join typing across an undo', () => {
    const history = new UndoHistory<string>();
    history.record('', typing(1), 0);
    expect(history.undo('1')).toBe('');
    history.record('', typing(1), 100);
    expect(history.undo('2')).toBe('');
    expect(history.redo('')).toBe('2');
  });
});
